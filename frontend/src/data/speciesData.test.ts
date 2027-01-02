import { describe, expect, it } from "vitest";
import { BEHAVIOR_LABEL, HABITAT_LABEL, PLACE_LABEL, SEASON_LABEL, TIME_LABEL } from "../domain/labels";
import insectsJson from "./insects.json";
import speciesJson from "./species.json";

// 鳥種データの出典・確度を段階的に確認していくための整合性チェック（issue #68）。
// partial/verifiedへ上げる際は、出典（URL付き）を必ず記録すること。
// 昆虫のデータ（issue #379）も、同じ形なので、同じ検査をする
describe.each([
  ["species.json", speciesJson],
  ["insects.json", insectsJson],
])("%s", (_file, json) => {
  const species = json as Array<Record<string, unknown>>;

  it("species_idが重複していない", () => {
    const ids = species.map((s) => s.species_id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("confidenceは既知の値で、partial/verifiedには出典URLがある", () => {
    for (const s of species) {
      expect(["unverified", "partial", "verified"]).toContain(s.confidence);
      expect(typeof s.source).toBe("string");
      expect((s.source as string).length).toBeGreaterThan(0);
      if (s.confidence !== "unverified") {
        expect(s.source as string).toMatch(/https?:\/\//);
      }
    }
  });

  it("similarの参照先が存在し、相互になっている", () => {
    const byId = new Map(species.map((s) => [s.species_id as string, s]));
    for (const s of species) {
      for (const otherId of s.similar as string[]) {
        const other = byId.get(otherId);
        expect(other, `${s.species_id} -> ${otherId}`).toBeDefined();
        expect(other?.similar as string[]).toContain(s.species_id);
      }
    }
  });

  // 出典確認（issue #68）で値を書き換える際の打ち間違いを検知する。
  // 許可値は表示名（labels.ts）のキーと型定義（types.ts）に合わせる
  it("列挙値がすべて既知の値で、配列内に重複が無い", () => {
    const allowed: Record<string, string[]> = {
      seasons: Object.keys(SEASON_LABEL),
      habitats: Object.keys(HABITAT_LABEL),
      behaviors: Object.keys(BEHAVIOR_LABEL),
      places: Object.keys(PLACE_LABEL),
      times: Object.keys(TIME_LABEL),
      colors: ["brown", "black", "white", "gray", "blue", "green", "yellow", "red"],
      colors_minor: ["brown", "black", "white", "gray", "blue", "green", "yellow", "red"],
    };
    for (const s of species) {
      for (const [field, values] of Object.entries(allowed)) {
        const actual = s[field] as string[];
        expect(Array.isArray(actual), `${s.species_id}.${field}`).toBe(true);
        expect(new Set(actual).size, `${s.species_id}.${field}の重複`).toBe(actual.length);
        for (const value of actual) {
          expect(values, `${s.species_id}.${field}: ${value}`).toContain(value);
        }
      }
      expect(["very_common", "common", "uncommon", "rare"]).toContain(s.abundance);
    }
  });

  it("size_levelが1〜7の整数で、名前・学名・科・説明が空でない", () => {
    for (const s of species) {
      expect(Number.isInteger(s.size_level), `${s.species_id}.size_level`).toBe(true);
      expect(s.size_level as number).toBeGreaterThanOrEqual(1);
      expect(s.size_level as number).toBeLessThanOrEqual(7);
      for (const field of ["name_ja", "scientific_name", "family", "note"]) {
        expect(typeof s[field], `${s.species_id}.${field}`).toBe("string");
        expect((s[field] as string).length, `${s.species_id}.${field}`).toBeGreaterThan(0);
      }
      expect(Array.isArray(s.onomatopoeia), `${s.species_id}.onomatopoeia`).toBe(true);
    }
  });

  it("seasons・habitats・colorsが空でない", () => {
    for (const s of species) {
      expect((s.seasons as string[]).length).toBeGreaterThan(0);
      expect((s.habitats as string[]).length).toBeGreaterThan(0);
      expect((s.colors as string[]).length).toBeGreaterThan(0);
    }
  });
});
