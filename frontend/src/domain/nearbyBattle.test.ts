import { describe, expect, it } from "vitest";
import { pickNearby, pickOne } from "./nearbyBattle";
import { seededRng } from "./quiz";
import type { SharedItem } from "./shared";
import { toMapPoints } from "./sightings";

const HERE = { lat: 35.65, lon: 139.54 };
const M_PER_DEG_LAT = 111_195; // distanceMの地球の半径（6371km）に合わせた値
/** 現在地から、北へnorthM（メートル）離れた記録 */
const item = (northM: number, over: Partial<SharedItem> = {}): SharedItem => ({ speciesId: "sparrow", date: "2026-11-15", lat: HERE.lat + northM / M_PER_DEG_LAT, lon: HERE.lon, ...over });
const pick = (items: SharedItem[], over: Partial<Parameters<typeof pickNearby>[1]> = {}) => pickNearby(items, { here: HERE, own: [], isKnown: () => true, rng: () => 0, ...over });

describe("pickOne", () => {
  it("乱数の値に応じて、先頭から末尾までを選ぶ。空ならundefined", () => {
    expect(pickOne(["a", "b", "c"], () => 0)).toBe("a");
    expect(pickOne(["a", "b", "c"], () => 0.5)).toBe("b");
    expect(pickOne(["a", "b", "c"], () => 0.999)).toBe("c");
    expect(pickOne([], () => 0)).toBeUndefined();
  });
});

describe("pickNearby: 近くの記録から、相手を選ぶ（#366）", () => {
  it("約1km以内に記録があれば、そこからだけ選ぶ（遠い記録は選ばない）", () => {
    const items = [item(3000, { speciesId: "far" }), item(900, { speciesId: "near" })];
    for (let seed = 1; seed <= 30; seed++) expect(pick(items, { rng: seededRng(seed) })?.speciesId).toBe("near");
  });
  it("約1km以内に無ければ、約5km以内から選ぶ", () => {
    expect(pick([item(1100, { speciesId: "a" }), item(6000, { speciesId: "b" })])?.speciesId).toBe("a");
    expect(pick([item(4900, { speciesId: "c" })])?.speciesId).toBe("c");
  });
  it("約5km以内にも無ければ、選ばない", () => {
    expect(pick([item(5100)])).toBeUndefined();
    expect(pick([])).toBeUndefined();
  });
  it("範囲の中の、どの記録も、選ばれうる（ランダム）", () => {
    const items = ["a", "b", "c"].map((speciesId, i) => item(i * 200, { speciesId }));
    const picked = new Set(Array.from({ length: 60 }, (_, i) => pick(items, { rng: seededRng(i + 1) })?.speciesId));
    expect(picked).toEqual(new Set(["a", "b", "c"]));
  });
  it("鳥のデータに無い種は、選ばない", () => {
    expect(pick([item(0, { speciesId: "unknown" }), item(3000)], { isKnown: (id) => id === "sparrow" })?.lat).toBe(item(3000).lat);
  });

  describe("自分が共有した記録は、選ばない", () => {
    const secret = "test-secret";
    const own = toMapPoints([{ id: "1", speciesId: "sparrow", date: "2026-11-15", ...HERE }], secret);
    // サーバーは、ぼかした位置を、小数4桁に丸めて返す
    const saved = { speciesId: "sparrow", date: "2026-11-15", lat: Number(own[0].lat.toFixed(4)), lon: Number(own[0].lon.toFixed(4)) };

    it("種・日付・ぼかした位置が一致する記録を除く（同じ記録が複数あっても、すべて除く）", () => {
      expect(pick([saved])).toBe(saved); // 除かなければ、選ばれる位置にある
      expect(pick([saved, { ...saved }], { own })).toBeUndefined();
    });
    it("種・日付・位置のどれかが違えば、ほかの人の記録として選ぶ", () => {
      for (const other of [{ ...saved, speciesId: "mallard" }, { ...saved, date: "2026-11-14" }, { ...saved, lat: saved.lat + 0.001 }]) {
        expect(pick([saved, other], { own })).toBe(other);
      }
    });
  });
});
