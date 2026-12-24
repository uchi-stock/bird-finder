import { useEffect, useRef, useState } from "react";
import { fetchSightings } from "../api";
import type { DummyPoint } from "../domain/dummySpots";
import { pickNearby, pickOne, type BattleOpponent } from "../domain/nearbyBattle";
import { isInJapan } from "../domain/privacy";
import { seededRng, type Rng } from "../domain/quiz";
import { tilesAround, type SharedItem } from "../domain/shared";
import { getCoords } from "../location";
import { SPECIES } from "../options";

/** 取得を待つ上限。電波の弱い野外で、待ち続けないようにする */
export const FETCH_TIMEOUT_MS = 10_000;
const NO_RECORD = "この近くには、まだ記録がありません";
const FAILED = "近くの記録を取得できませんでした";

const isKnown = (id: string) => SPECIES.some((s) => s.species_id === id);

async function fetchWithTimeout(tiles: string[]): Promise<SharedItem[]> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(FAILED)), FETCH_TIMEOUT_MS);
  });
  try {
    return await Promise.race([fetchSightings(tiles), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** 近くの記録から相手を探す。見つからない理由があれば、文言で返す（例外は出さない）。現在地は、保存しない */
async function findNearby(own: readonly SharedItem[], rng: Rng): Promise<SharedItem | string> {
  try {
    const here = await getCoords();
    if (!isInJapan(here)) return NO_RECORD; // 記録は日本国内だけ。国外の区画は、サーバーが受け付けない
    const items = await fetchWithTimeout(tilesAround(here.lat, here.lon));
    return pickNearby(items, { here, own, isKnown, rng }) ?? NO_RECORD;
  } catch (e) {
    return e instanceof Error ? e.message : FAILED;
  }
}

interface Options {
  /** 自分の記録（共有と同じぼかし方で変換した位置）。相手から除く */
  own: readonly SharedItem[];
  /** 近くに記録が無いときの相手 */
  dummies: readonly DummyPoint[];
  onBattle: (opponent: BattleOpponent) => void;
}

/** 「近くの鳥とバトル」（#366）。近くの本物の記録を相手にする。無い・取得できないときは、理由を添えて、ダミーを相手にする */
export function useNearbyBattle({ own, dummies, onBattle }: Options) {
  const [busy, setBusy] = useState(false);
  // 探している間に、ほかの画面へ移ったときは、バトルを始めない
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const start = async () => {
    setBusy(true);
    const rng = seededRng(Date.now());
    const found = await findNearby(own, rng);
    if (!mounted.current) return;
    setBusy(false);
    if (typeof found !== "string") {
      onBattle({ speciesId: found.speciesId, source: "shared", date: found.date });
      return;
    }
    const dummy = pickOne(dummies, rng);
    if (dummy) onBattle({ speciesId: dummy.speciesId, source: "dummy", notice: `${found}。ダミーの鳥が、相手になります。` });
  };

  return { busy, start };
}
