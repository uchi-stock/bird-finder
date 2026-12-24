import { distanceM, type LatLon } from "./privacy";
import type { Rng } from "./quiz";
import type { SharedItem } from "./shared";

// 「近くの鳥とバトル」（#366）の相手選び。みんなの観察の記録から、現在地の近くの1件を、ランダムに選ぶ。
// 記録の位置は、共有のときに約1kmにぼかされている。そのため、距離も、おおよその値である

/** バトルの相手。本物の記録（shared）か、ダミー（dummy）か */
export interface BattleOpponent {
  speciesId: string;
  source: "shared" | "dummy";
  /** 記録の日付（本物の記録のときだけ） */
  date?: string;
  /** ダミーが相手になった理由の案内 */
  notice?: string;
}

/** 探す範囲（メートル）。狭いほうから順に探し、見つかった範囲の中で選ぶ */
export const NEARBY_RADII_M = [1000, 5000];

// サーバーは、位置を小数4桁に丸めて保存する（backend/src/validate.jsのround4と同じ）。照合の前に、同じ丸めをそろえる
const round4 = (n: number) => Math.round(n * 10000);
const recordKey = (i: SharedItem) => `${i.speciesId}|${i.date}|${round4(i.lat)}|${round4(i.lon)}`;

/** 配列から、ランダムに1件を選ぶ（重みは付けない）。空ならundefined */
export function pickOne<T>(list: readonly T[], rng: Rng): T | undefined {
  return list[Math.floor(rng() * list.length)];
}

interface NearbyOptions {
  here: LatLon;
  /** 自分の記録。共有と同じぼかし方で変換した位置（toMapPointsの結果）を渡す */
  own: readonly SharedItem[];
  /** 鳥のデータにある種か。無い種は、物語を作れないため、相手にしない */
  isKnown: (speciesId: string) => boolean;
  rng: Rng;
}

/** 現在地の近くの記録から、相手を1件選ぶ。約1km以内に無ければ、約5km以内まで広げる。自分の記録は除く。無ければundefined */
export function pickNearby(items: readonly SharedItem[], { here, own, isKnown, rng }: NearbyOptions): SharedItem | undefined {
  const mine = new Set(own.map(recordKey));
  const others = items.filter((i) => isKnown(i.speciesId) && !mine.has(recordKey(i)));
  for (const radius of NEARBY_RADII_M) {
    const picked = pickOne(
      others.filter((i) => distanceM(here, i) <= radius),
      rng,
    );
    if (picked) return picked;
  }
  return undefined;
}
