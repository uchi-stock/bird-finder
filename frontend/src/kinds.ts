import { createContext, useContext } from "react";
import { ALL_PLACES, ENTRY_STEPS } from "./domain/choices";
import type { Collection } from "./domain/collection";
import { STEP_TITLES } from "./domain/labels";
import type { Kind, Place, Species } from "./domain/types";
import { INSECT_SIZES, INSECTS, SIZES, SPECIES } from "./options";

// 生きものの種別（鳥・昆虫）ごとの定義（#378）。データ・手がかりの選択肢・言い方は、ここで切り替える

export interface KindDef {
  kind: Kind;
  /** 切り替えのボタンなどに出す名前 */
  label: string;
  /** 文章の中で使う呼び方 */
  noun: string;
  emoji: string;
  species: Species[];
  sizes: typeof SIZES;
  /** 手がかりのカード（STEP_TITLESの添字。並びが画面の順序） */
  steps: number[];
  stepTitles: string[];
  places: Place[];
  colorTitle: string;
  voiceExample: string;
  /** バトル（#117）と、そのためのダミーの地図があるか */
  hasBattle: boolean;
  /** 記録の言い方。昆虫は、採集を促さないよう「見つけた」を使う（#122） */
  words: {
    record: string;
    recordAgain: string;
    recorded: string;
    /** ボールを投げて捕まえる演出を出すか */
    ball: boolean;
    /** 記録がある種の目印の読み上げ */
    mark: string;
    dexCount: string;
    dexGot: string;
    quizHint: string;
    mapEmpty: string;
  };
}

export const KINDS: Record<Kind, KindDef> = {
  bird: {
    kind: "bird",
    label: "鳥",
    noun: "鳥",
    emoji: "🐦",
    species: SPECIES,
    sizes: SIZES,
    steps: ENTRY_STEPS.both,
    stepTitles: STEP_TITLES,
    places: ALL_PLACES,
    colorTitle: "羽の色",
    voiceExample: "ホーホケキョ、ピーヒョロロ、チチチ",
    hasBattle: true,
    words: {
      record: "捕まえる",
      recordAgain: "もう一度捕まえる",
      recorded: "ゲット！",
      ball: true,
      mark: "捕獲済み",
      dexCount: "種を捕まえた",
      dexGot: "集めた鳥",
      quizHint: "写真をタップして詳細を開くと、捕まえられます。",
      mapEmpty: "鳥を捕まえると、見つけた場所（約1kmにぼかした位置）がここに出ます。",
    },
  },
  insect: {
    kind: "insect",
    label: "昆虫",
    noun: "虫",
    emoji: "🐞",
    species: INSECTS,
    sizes: INSECT_SIZES,
    // 行動のカードは出さない（手がかりは、大きさ・色・どこで・いつ・鳴き声。#122）
    steps: ENTRY_STEPS.both.filter((step) => step !== 2),
    stepTitles: STEP_TITLES.map((title) => (title === "羽の色" ? "色" : title)),
    places: ALL_PLACES.filter((p) => p !== "feeder"),
    colorTitle: "色",
    voiceExample: "ミーンミン、コロコロリー",
    hasBattle: false,
    words: {
      record: "見つけた",
      recordAgain: "また見つけた",
      recorded: "見つけた！",
      ball: false,
      mark: "見つけた",
      dexCount: "種を見つけた",
      dexGot: "見つけた虫",
      quizHint: "写真をタップして詳細を開くと、「見つけた」を記録できます。",
      mapEmpty: "虫を「見つけた」で記録すると、見つけた場所（約1kmにぼかした位置）がここに出ます。",
    },
  },
};

/** 選んでいる種別。指定が無ければ鳥 */
export const KindContext = createContext<KindDef>(KINDS.bird);
export const useKindDef = (): KindDef => useContext(KindContext);

const INSECT_IDS = new Set(INSECTS.map((s) => s.species_id));

/**
 * 記録（図鑑・捕まえた記録・みんなの観察）の種別。保存する記録には種別を持たせず、種のIDから決める。
 * 昆虫のIDでないものは鳥とする（種別が無い、これまでの記録は、そのまま鳥になる）
 */
export function kindOfSpecies(speciesId: string): Kind {
  return INSECT_IDS.has(speciesId) ? "insect" : "bird";
}

/** 記録の一覧から、その種別のものだけを取り出す */
export function ofKind<T extends { speciesId: string }>(list: T[], kind: Kind): T[] {
  return list.filter((item) => kindOfSpecies(item.speciesId) === kind);
}

/** 図鑑の記録から、その種別のものだけを取り出す */
export function collectionOfKind(collection: Collection, kind: Kind): Collection {
  return Object.fromEntries(Object.entries(collection).filter(([id]) => kindOfSpecies(id) === kind));
}
