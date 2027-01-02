import type { Collection } from "./domain/collection";
import type { LatLon } from "./domain/privacy";
import type { Sighting } from "./domain/sightings";
import type { Kind } from "./domain/types";

const KEY = "bird-finder:collection:v1";

/** 端末へ保存できるか（プライベートブラウズ等では書き込みに失敗する）。書き込みを1回試す */
export function canSaveToStorage(): boolean {
  try {
    const k = "bird-finder:probe";
    localStorage.setItem(k, "1");
    localStorage.removeItem(k);
    return true;
  } catch {
    return false;
  }
}

/** localStorageが使えない（プライベートモード等）場合も例外にしない */
export function loadCollection(): Collection {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    // 形の違う項目（古い形式・壊れた保存値）が混ざると、捕獲回数の表示や
    // 加算がNaNになるため、使える項目だけに絞る
    const collection: Collection = {};
    for (const [speciesId, entry] of Object.entries(parsed)) {
      if (
        entry &&
        typeof entry === "object" &&
        typeof (entry as { firstAt?: unknown }).firstAt === "string" &&
        typeof (entry as { count?: unknown }).count === "number" &&
        Number.isFinite((entry as { count: number }).count)
      ) {
        collection[speciesId] = entry as Collection[string];
      }
    }
    return collection;
  } catch {
    return {};
  }
}

export function saveCollection(c: Collection): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(c));
  } catch {
    /* 保存できなくても演出は動作させる */
  }
}

// ---- プライバシー（位置のぼかし・自宅の登録）。どちらも端末の中にだけ保存し、送信しない ----

const SECRET_KEY = "bird-finder:privacy-secret:v1";
const HOME_KEY = "bird-finder:home:v1";
let memorySecret: string | null = null;

function randomSecret(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && "getRandomValues" in crypto) crypto.getRandomValues(bytes);
  // crypto.getRandomValuesが無い古い環境だけの代替（通常は上の分岐を通る）
  // eslint-disable-next-line sonarjs/pseudo-random -- 代替の経路のみ。使える環境では、暗号用の乱数を使う
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** 位置のずらしに使う、この端末だけの秘密の値。保存できない環境では、起動中だけ有効な値を使う */
export function getPrivacySecret(): string {
  try {
    const saved = localStorage.getItem(SECRET_KEY);
    if (saved) return saved;
    const made = randomSecret();
    localStorage.setItem(SECRET_KEY, made);
    return made;
  } catch {
    memorySecret ??= randomSecret();
    return memorySecret;
  }
}

export function loadHome(): LatLon | null {
  try {
    const h = JSON.parse(localStorage.getItem(HOME_KEY) ?? "null");
    return h && typeof h.lat === "number" && typeof h.lon === "number" ? { lat: h.lat, lon: h.lon } : null;
  } catch {
    return null;
  }
}

export function saveHome(p: LatLon): boolean {
  try {
    localStorage.setItem(HOME_KEY, JSON.stringify({ lat: p.lat, lon: p.lon }));
    return true;
  } catch {
    return false;
  }
}

export function clearHome(): void {
  try {
    localStorage.removeItem(HOME_KEY);
  } catch {
    /* 消せなくても動作に影響しない */
  }
}

// ---- 捕まえた記録（見つけた場所つき）。正確な位置は端末内にだけ残す ----

const SIGHTINGS_KEY = "bird-finder:sightings:v1";

function isSighting(value: unknown): value is Sighting {
  if (!value || typeof value !== "object") return false;
  const s = value as Partial<Sighting>;
  if (typeof s.id !== "string" || typeof s.speciesId !== "string" || typeof s.date !== "string") return false;
  // 位置は任意。ある場合は有限な緯度・経度の両方がそろっていること
  // （片方だけ・文字列・範囲外だと、地図表示のぼかし処理で全件止まる）
  if (s.lat === undefined && s.lon === undefined) return true;
  return (
    typeof s.lat === "number" &&
    typeof s.lon === "number" &&
    Number.isFinite(s.lat) &&
    Number.isFinite(s.lon) &&
    Math.abs(s.lat) <= 90 &&
    Math.abs(s.lon) <= 180
  );
}

export function loadSightings(): Sighting[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(SIGHTINGS_KEY) ?? "[]");
    // 形の違う記録が1件でも混ざると地図表示が例外で全件止まり、保存値が
    // 残るため起動のたびに再発する。使える記録だけに絞る
    return Array.isArray(parsed) ? parsed.filter(isSighting) : [];
  } catch {
    return [];
  }
}

export function saveSightings(list: Sighting[]): void {
  try {
    localStorage.setItem(SIGHTINGS_KEY, JSON.stringify(list));
  } catch {
    /* 保存できなくても動作に影響しない */
  }
}

// ---- 選んでいる生きものの種別（#378） ----

const KIND_KEY = "bird-finder:kind:v1";

export function loadKind(): Kind {
  try {
    return localStorage.getItem(KIND_KEY) === "insect" ? "insect" : "bird";
  } catch {
    return "bird";
  }
}

export function saveKind(kind: Kind): void {
  try {
    localStorage.setItem(KIND_KEY, kind);
  } catch {
    /* 保存できなくても、起動中は切り替えた種別で動く */
  }
}

// ---- クイズの成績。端末の中にだけ保存し、送信しない ----

// 成績は、種別ごとに分ける。鳥のキーは、これまでのまま
const QUIZ_KEYS: Record<Kind, string> = { bird: "bird-finder:quiz:v1", insect: "bird-finder:quiz:insect:v1" };

export interface QuizStats {
  /** 最高の正答数（名前を見て写真から選ぶ） */
  best: number;
  /** 最高の正答数（鳴き声を聞いて写真から選ぶ） */
  bestCall: number;
  /** 最高の正答数（状況を読んで写真から選ぶ） */
  bestSituation: number;
  /** 最高の正答数（写真を見て鳴き声から選ぶ） */
  bestPhotoCall: number;
  /** 鳥ごとの、間違えた回数（復習で優先して出題する）。正解すると消える */
  wrong: Record<string, number>;
}

/** 保存できない環境（プライベートブラウズ等）や壊れた値でも、例外にせず初期値を返す */
export function loadQuizStats(kind: Kind = "bird"): QuizStats {
  try {
    const parsed = JSON.parse(localStorage.getItem(QUIZ_KEYS[kind]) ?? "null");
    if (parsed && typeof parsed === "object" && typeof parsed.best === "number" && parsed.wrong && typeof parsed.wrong === "object") {
      return {
        best: parsed.best,
        bestCall: typeof parsed.bestCall === "number" ? parsed.bestCall : 0,
        bestSituation: typeof parsed.bestSituation === "number" ? parsed.bestSituation : 0,
        bestPhotoCall: typeof parsed.bestPhotoCall === "number" ? parsed.bestPhotoCall : 0,
        wrong: parsed.wrong as Record<string, number>,
      };
    }
  } catch {
    /* 初期値を返す */
  }
  return { best: 0, bestCall: 0, bestSituation: 0, bestPhotoCall: 0, wrong: {} };
}

export function saveQuizStats(stats: QuizStats, kind: Kind = "bird"): void {
  try {
    localStorage.setItem(QUIZ_KEYS[kind], JSON.stringify(stats));
  } catch {
    /* 保存できなくても、クイズは動作させる */
  }
}

// ---- ログインしているという印だけを保存する。IDトークン・名前・メールは、保存しない ----

const SIGNED_IN_KEY = "bird-finder:signed-in:v1";

export function loadSignedIn(): boolean {
  try {
    return localStorage.getItem(SIGNED_IN_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveSignedIn(signedIn: boolean): void {
  try {
    if (signedIn) localStorage.setItem(SIGNED_IN_KEY, "1");
    else localStorage.removeItem(SIGNED_IN_KEY);
  } catch {
    /* 保存できなくても、開いているあいだは、画面の状態で扱える */
  }
}
