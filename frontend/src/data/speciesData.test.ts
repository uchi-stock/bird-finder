import { describe, expect, it } from "vitest";
import speciesJson from "./species.json";

// 鳥種データの出典・確度を段階的に確認していくための整合性チェック（issue #68）。
// partial/verifiedへ上げる際は、出典（URL付き）を必ず記録すること。
describe("species.json", () => {
  const species = speciesJson as Array<Record<string, unknown>>;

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

  it("seasons・habitats・colorsが空でない", () => {
    for (const s of species) {
      expect((s.seasons as string[]).length).toBeGreaterThan(0);
      expect((s.habitats as string[]).length).toBeGreaterThan(0);
      expect((s.colors as string[]).length).toBeGreaterThan(0);
    }
  });
});
