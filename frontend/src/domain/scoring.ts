import type { Abundance, Candidate, Observation, Season, Species } from "./types";

const WEIGHT = { size: 2, color: 2, behavior: 3, place: 3, season: 2, time: 1, habitat: 2, voice: 4 } as const;
const CONFLICT_PENALTY = 2;
/** 部分的な色だけが一致した場合の重み（主な色は1） */
const MINOR_COLOR = 0.3;
/** 地域での出現しやすさによる加点（事前情報）。入力一致の重みより小さくし、少ないことを理由に減点・除外はしない */
const PRIOR: Record<Abundance, number> = { very_common: 1, common: 0.7, uncommon: 0.3, rare: 0 };

export function monthToSeason(month: number): Season {
  if (month >= 3 && month <= 5) return "spring";
  if (month >= 6 && month <= 8) return "summer";
  if (month >= 9 && month <= 11) return "autumn";
  return "winter";
}

/** ひらがな→カタカナ、長音・促音・空白を除去して比較しやすくする */
export function normalizeVoice(s: string): string {
  return s
    .replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60))
    .replace(/[ー〜～ッっ\s、。・,.!！?？]/g, "")
    // 「グェ」と「グエ」のような、小さい仮名の書き方の違いを同じとみなす
    .replace(/[ァィゥェォャュョヮ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 1))
    // 「チュピ」と「チュビ」のような、半濁音と濁音の聞こえ方の違いを同じとみなす
    .replace(/[パピプペポ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 1));
}

function bigrams(s: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2));
  return out;
}

/** 0〜1。bigramのDice係数（1文字同士は一致/不一致） */
function dice(x: string, y: string): number {
  if (!x || !y) return 0;
  if (x.length === 1 || y.length === 1) {
    if (x === y) return 1;
    return x.includes(y) || y.includes(x) ? 0.5 : 0;
  }
  const bx = bigrams(x);
  const by = bigrams(y);
  const pool = [...by];
  let hit = 0;
  for (const g of bx) {
    const i = pool.indexOf(g);
    if (i >= 0) {
      hit++;
      pool.splice(i, 1);
    }
  }
  return (2 * hit) / (bx.length + by.length);
}

/** 「ピリピリ」のような繰り返しなら、繰り返しの単位（2文字以上）を返す。繰り返しでなければそのまま返す */
export function repeatUnit(s: string): string {
  for (let len = 2; len <= s.length / 2; len++) {
    if (s.length % len === 0 && s.slice(0, len).repeat(s.length / len) === s) return s.slice(0, len);
  }
  return s;
}

/** 繰り返しの回数の違い（「ピリッ」と「ピリピリ」）で一致度が下がらないよう、繰り返しの単位でも比べる */
function phraseSimilarity(x: string, y: string): number {
  const ux = repeatUnit(x);
  const uy = repeatUnit(y);
  return Math.max(dice(x, y), ux !== x || uy !== y ? dice(ux, uy) : 0);
}

const PART_MATCH = 0.85;

/**
 * 0〜1。聞こえた声と、鳥の声の表記の近さ。
 * 空白や読点で区切って複数の聞こえ方を書いた場合（「きーきー ぎゃー」）は、全体と、区切りごとの、最も近いものを使う
 */
export function voiceSimilarity(a: string, b: string): number {
  const y = normalizeVoice(b);
  const whole = normalizeVoice(a);
  if (!whole || !y) return 0;
  const parts = a.split(/[\s、。・,.!！?？]+/).map(normalizeVoice).filter((p) => p.length >= 2);
  // 一部だけの一致は、全体の一致より少し弱い手がかりとして扱う
  return Math.max(phraseSimilarity(whole, y), ...parts.map((p) => PART_MATCH * phraseSimilarity(p, y)));
}

/**
 * 1項目の採点結果。deltasは、点数への加減を、起きた順に並べたもの。
 * 1つずつ足していくため、浮動小数点の誤差まで、項目をまとめて計算していたときと同じになる（同点の並び順が変わらない）
 */
interface Factor {
  /** この項目の満点（入力があるときだけ。未入力は0） */
  max: number;
  deltas: number[];
  matching: string[];
  conflicting: string[];
  unknown: string[];
}

const unknownFactor = (label: string): Factor => ({ max: 0, deltas: [], matching: [], conflicting: [], unknown: [label] });
const knownFactor = (max: number): Factor => ({ max, deltas: [], matching: [], conflicting: [], unknown: [] });

/** 大きさ（隣接レベルは部分一致、3段階以上離れると矛盾） */
function scoreSize(obs: Observation, sp: Species): Factor {
  if (obs.sizeLevel === undefined) return unknownFactor("大きさ");
  const f = knownFactor(WEIGHT.size);
  const diff = Math.abs(obs.sizeLevel - sp.size_level);
  if (diff === 0) {
    f.deltas.push(WEIGHT.size);
    f.matching.push("大きさ");
  } else if (diff === 1) {
    f.deltas.push(WEIGHT.size / 2);
    f.matching.push("大きさ（近い）");
  } else if (diff >= 3) {
    f.deltas.push(-CONFLICT_PENALTY);
    f.conflicting.push("大きさ");
  }
  return f;
}

/** 選んだ色1つの当てはまり。主な色は1、部分的な色はMINOR_COLOR、それ以外は0 */
function colorWeight(c: Observation["colors"][number], sp: Species): number {
  if (sp.colors.includes(c)) return 1;
  return sp.colors_minor.includes(c) ? MINOR_COLOR : 0;
}

/** 色（選択数に比例させず平均。主な色は1、部分的な色は少しだけ加点する） */
function scoreColor(obs: Observation, sp: Species): Factor {
  if (obs.colors.length === 0) return unknownFactor("羽の色");
  const f = knownFactor(WEIGHT.color);
  const part = obs.colors.map((c) => colorWeight(c, sp));
  const ratio = part.reduce((a, b) => a + b, 0) / obs.colors.length;
  if (ratio > 0) {
    f.deltas.push(WEIGHT.color * ratio);
    f.matching.push(part.some((p) => p === 1) ? "羽の色" : "羽の色（一部）");
  } else {
    f.deltas.push(-CONFLICT_PENALTY);
    f.conflicting.push("羽の色");
  }
  return f;
}

/**
 * 行動。姿が見えない（声だけ）ときの「鳴く」は自動で入る選択で、声が聞こえた以上の手がかりにならないので採点しない
 */
function scoreBehavior(obs: Observation, sp: Species): Factor {
  if (obs.behaviors.length === 0 || obs.place === "unseen") return unknownFactor("行動");
  const f = knownFactor(WEIGHT.behavior);
  const hit = obs.behaviors.filter((b) => sp.behaviors.includes(b)).length;
  if (hit > 0) {
    f.deltas.push(WEIGHT.behavior * (hit / obs.behaviors.length));
    f.matching.push("行動");
  }
  // 泳いでいたのに泳がない鳥は明確な矛盾
  if (obs.behaviors.includes("swimming") && !sp.behaviors.includes("swimming")) {
    f.deltas.push(-CONFLICT_PENALTY);
    f.conflicting.push("行動（泳ぐ）");
  }
  return f;
}

/** 場所。見えない（声だけ）は場所の手がかりがないので、未入力と同じく加点も減点もしない */
function scorePlace(obs: Observation, sp: Species): Factor {
  if (obs.place === undefined || obs.place === "unseen") return unknownFactor("見た場所");
  const f = knownFactor(WEIGHT.place);
  if (sp.places.includes(obs.place)) {
    f.deltas.push(WEIGHT.place);
    f.matching.push("見た場所");
  } else if (obs.place === "water") {
    f.deltas.push(-CONFLICT_PENALTY);
    f.conflicting.push("見た場所（水辺）");
  }
  return f;
}

/** 季節（矛盾しても除外はしない） */
function scoreSeason(obs: Observation, sp: Species): Factor {
  if (obs.month === undefined) return unknownFactor("季節");
  const f = knownFactor(WEIGHT.season);
  if (sp.seasons.includes(monthToSeason(obs.month))) {
    f.deltas.push(WEIGHT.season);
    f.matching.push("季節");
  } else {
    f.deltas.push(-CONFLICT_PENALTY / 2);
    f.conflicting.push("季節");
  }
  return f;
}

/** 周辺環境（一致のみ加点。不一致は減点しない：環境判定は誤差が大きいため） */
function scoreHabitat(obs: Observation, sp: Species): Factor {
  if (obs.habitats.length === 0) return unknownFactor("周辺環境");
  const f = knownFactor(WEIGHT.habitat);
  const hit = obs.habitats.filter((h) => sp.habitats.includes(h)).length;
  if (hit > 0) {
    f.deltas.push(WEIGHT.habitat * (hit / obs.habitats.length));
    f.matching.push("周辺環境");
  }
  return f;
}

/** 時間帯（不一致は軽い減点のみ。除外しない） */
function scoreTime(obs: Observation, sp: Species): Factor {
  if (obs.time === undefined) return unknownFactor("時間帯");
  const f = knownFactor(WEIGHT.time);
  if (sp.times.includes(obs.time)) {
    f.deltas.push(WEIGHT.time);
    f.matching.push("時間帯");
  } else {
    f.deltas.push(-CONFLICT_PENALTY / 4);
    f.conflicting.push("時間帯");
  }
  return f;
}

/**
 * 鳴き声。聞こえなかった場合は、普段聞こえない種だけ加点する（鳴く鳥も静かなことがあるため減点しない）。
 * オノマトペは一致しなくても減点しない（聞き方の個人差が大きいため）
 */
function scoreVoice(obs: Observation, sp: Species): Factor {
  if (obs.noVoice) {
    const f = knownFactor(WEIGHT.voice);
    if (sp.silent) {
      f.deltas.push(WEIGHT.voice);
      f.matching.push("鳴き声（聞こえない）");
    }
    return f;
  }
  if (!normalizeVoice(obs.onomatopoeia)) return unknownFactor("鳴き声");
  const f = knownFactor(WEIGHT.voice);
  // 普段ほとんど声を出さない種は、声が聞こえたときの候補にしない（声の一致で加点しない）
  const best = sp.silent ? 0 : Math.max(0, ...sp.onomatopoeia.map((o) => voiceSimilarity(obs.onomatopoeia, o)));
  if (best >= 0.4) {
    f.deltas.push(WEIGHT.voice * best);
    f.matching.push("鳴き声");
  }
  return f;
}

export function scoreSpecies(obs: Observation, sp: Species): Candidate {
  let score = 0;
  let maxScore = 0;
  const matching: string[] = [];
  const conflicting: string[] = [];
  const unknown: string[] = [];

  for (const f of [scoreSize, scoreColor, scoreBehavior, scorePlace, scoreSeason, scoreHabitat, scoreTime, scoreVoice].map((fn) => fn(obs, sp))) {
    maxScore += f.max;
    for (const d of f.deltas) score += d;
    matching.push(...f.matching);
    conflicting.push(...f.conflicting);
    unknown.push(...f.unknown);
  }

  const inputMax = maxScore;
  const inputScore = score;

  // 地域での出現しやすさ（入力が1つでもあるときだけ加点する）
  if (hasAnyInput(obs)) {
    maxScore += PRIOR.very_common;
    score += PRIOR[sp.abundance];
    if (sp.abundance === "very_common" || sp.abundance === "common") matching.push("地域でよく見られる");
  }

  const fit = inputMax > 0 ? Math.max(0, inputScore / inputMax) : 0;
  return { species: sp, score, fit, maxScore, matching, conflicting, unknown };
}

/** 何か1つでも入力があれば、全種をスコア順に返す（候補から除外はしない） */
export function identify(obs: Observation, all: Species[]): Candidate[] {
  return all
    .map((sp) => scoreSpecies(obs, sp))
    .sort((a, b) => b.score - a.score || a.species.name_ja.localeCompare(b.species.name_ja, "ja"));
}

export function hasAnyInput(obs: Observation): boolean {
  return (
    obs.sizeLevel !== undefined ||
    obs.colors.length > 0 ||
    obs.behaviors.length > 0 ||
    obs.place !== undefined ||
    obs.month !== undefined ||
    obs.time !== undefined ||
    obs.habitats.length > 0 ||
    obs.noVoice === true ||
    normalizeVoice(obs.onomatopoeia) !== ""
  );
}

/** 表示する最大件数と、表示する最低ライン（入力項目の当てはまり具合） */
export const MAX_SHOWN = 4;
export const MIN_FIT = 0.5;

/**
 * 当てはまりが弱い鳥は表示せず、上位MAX_SHOWN件まで返す（0〜4件）。除外は表示上のみで、スコア計算には影響しない。
 * 大きさが3段階以上違う鳥（矛盾）は、ほかの項目（季節・時間帯など、自動で入るもの）が一致しても、表示しない（#189）。
 * 大きさは、見た目で最も確かな手がかりであり、減点だけでは、ほかの一致に打ち消されるため
 */
export function pickTop(sorted: Candidate[]): Candidate[] {
  return sorted
    .filter((c) => c.fit >= MIN_FIT && !c.conflicting.includes("大きさ") && c.matching.some((m) => m !== "地域でよく見られる"))
    .slice(0, MAX_SHOWN);
}
