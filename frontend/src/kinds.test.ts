import { beforeEach, describe, expect, it, vi } from "vitest";
import callsJson from "./data/insectSampleCalls.json";
import { BEHAVIOR_LABEL, HABITAT_LABEL, PLACE_LABEL, SEASON_LABEL, TIME_LABEL } from "./domain/labels";
import { buildRound, seededRng } from "./domain/quiz";
import { identify, pickTop } from "./domain/scoring";
import { buildSituationRound } from "./domain/situationQuiz";
import type { Observation } from "./domain/types";
import { collectionOfKind, KINDS, kindOfSpecies, ofKind } from "./kinds";
import { COLORS, INSECTS, SPECIES, speciesLabel } from "./options";
import { fetchSpeciesAudio } from "./speciesAudio";
import { loadCollection, loadKind, loadQuizStats, loadSightings, saveKind, saveQuizStats } from "./storage";

const insectIds = new Set(INSECTS.map((s) => s.species_id));

beforeEach(() => localStorage.clear());

describe("昆虫の見本データ（insectSamples.json）", () => {
  it("種別が昆虫で、鳥とIDが重ならない", () => {
    expect(INSECTS.length).toBeGreaterThanOrEqual(3);
    for (const s of INSECTS) expect(s.kind, s.species_id).toBe("insect");
    for (const s of SPECIES) expect(insectIds.has(s.species_id), s.species_id).toBe(false);
  });

  it("全種に出典と確度があり、値は既知のもの", () => {
    const colors = COLORS.map((c) => c.v as string);
    for (const s of INSECTS) {
      expect(["partial", "verified"]).toContain(s.confidence);
      expect(s.source).toMatch(/https:\/\//);
      expect(s.size_level).toBeGreaterThanOrEqual(1);
      expect(s.size_level).toBeLessThanOrEqual(7);
      for (const c of [...s.colors, ...s.colors_minor]) expect(colors).toContain(c);
      for (const p of s.places) expect(Object.keys(PLACE_LABEL)).toContain(p);
      for (const h of s.habitats) expect(Object.keys(HABITAT_LABEL)).toContain(h);
      for (const v of s.seasons) expect(Object.keys(SEASON_LABEL)).toContain(v);
      for (const v of s.times) expect(Object.keys(TIME_LABEL)).toContain(v);
      for (const b of s.behaviors) expect(Object.keys(BEHAVIOR_LABEL)).toContain(b);
    }
  });

  it("似た種は、見本の中にあり、相互になっている", () => {
    for (const s of INSECTS) {
      for (const id of s.similar) expect(INSECTS.find((o) => o.species_id === id)?.similar, `${s.species_id}→${id}`).toContain(s.species_id);
    }
  });

  it("毒のある種が含まれる", () => {
    expect(INSECTS.some((s) => s.do_not_touch)).toBe(true);
  });

  it("音源は、見本の学名がキーで、使えるライセンスと録音者がある", () => {
    const names = new Set(INSECTS.map((s) => s.scientific_name));
    for (const [key, c] of Object.entries(callsJson)) {
      expect(names.has(key), key).toBe(true);
      expect(c.license).toMatch(/^(CC0|CC BY(-SA)? [\d.]+)/);
      expect(c.credit).toBeTruthy();
    }
  });
});

describe("種別の定義", () => {
  it("昆虫は、行動のカードと餌台が無く、色の見出しが「色」", () => {
    const { steps, places, stepTitles } = KINDS.insect;
    expect(steps).not.toContain(2);
    expect(places).not.toContain("feeder");
    expect(stepTitles[5]).toBe("色");
    expect(KINDS.bird.steps).toContain(2);
    expect(KINDS.bird.stepTitles[5]).toBe("羽の色");
  });

  it("大きさは、種別ごとに7段階", () => {
    for (const def of Object.values(KINDS)) expect(def.sizes.map((s) => s.level)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("地図のピンは、昆虫は虫の絵文字", () => {
    expect(speciesLabel("asian_giant_hornet")).toEqual({ name: "オオスズメバチ", emoji: "🐞" });
    expect(speciesLabel("sparrow").emoji).toBe("🐦");
  });
});

describe("種別ごとに、データを切り替える", () => {
  const obs: Observation = { sizeLevel: 4, colors: ["yellow"], behaviors: [], habitats: [], month: 8, onomatopoeia: "" };

  it("検索は、その種別の種だけを候補にする", () => {
    const found = pickTop(identify(obs, KINDS.insect.species));
    expect(found[0].species.species_id).toBe("asian_giant_hornet");
    for (const c of found) expect(insectIds.has(c.species.species_id)).toBe(true);
    for (const c of pickTop(identify(obs, KINDS.bird.species))) expect(insectIds.has(c.species.species_id)).toBe(false);
  });

  it("クイズは、その種別の種だけで、問題を作れる", () => {
    for (const questions of [
      buildRound(KINDS.insect.species, { rng: seededRng(1) }),
      buildSituationRound(KINDS.insect.species, { rng: seededRng(1) }),
    ]) {
      expect(questions.length).toBeGreaterThan(0);
      for (const q of questions) for (const id of q.choiceIds) expect(insectIds.has(id)).toBe(true);
    }
  });

  it("クイズの成績は、種別ごとに分けて保存する", () => {
    saveQuizStats({ best: 7, bestCall: 0, bestSituation: 0, bestPhotoCall: 0, wrong: {} });
    saveQuizStats({ best: 2, bestCall: 0, bestSituation: 0, bestPhotoCall: 0, wrong: {} }, "insect");
    expect(loadQuizStats().best).toBe(7);
    expect(loadQuizStats("insect").best).toBe(2);
  });

  it("鳴かない昆虫は、音源を探さない", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await expect(fetchSpeciesAudio(INSECTS.find((s) => s.silent))).resolves.toBeNull();
    await expect(fetchSpeciesAudio(undefined)).resolves.toBeNull();
    await expect(fetchSpeciesAudio(INSECTS[0])).resolves.toMatchObject({ license: expect.any(String) });
    expect(fetch).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe("種別が無い、古い保存データ", () => {
  it("図鑑と捕まえた記録は、鳥として読める", () => {
    localStorage.setItem("bird-finder:collection:v1", JSON.stringify({ sparrow: { firstAt: "2026-11-01T00:00:00.000Z", count: 2 }, removed_bird: { firstAt: "2026-11-01T00:00:00.000Z", count: 1 } }));
    localStorage.setItem("bird-finder:sightings:v1", JSON.stringify([{ id: "a", speciesId: "sparrow", date: "2026-11-01", lat: 35.6, lon: 139.5 }]));
    expect(Object.keys(collectionOfKind(loadCollection(), "bird"))).toEqual(["sparrow", "removed_bird"]);
    expect(collectionOfKind(loadCollection(), "insect")).toEqual({});
    expect(ofKind(loadSightings(), "bird")).toHaveLength(1);
    expect(ofKind(loadSightings(), "insect")).toHaveLength(0);
  });

  it("昆虫のIDの記録は、昆虫になる", () => {
    expect(kindOfSpecies("asian_giant_hornet")).toBe("insect");
    expect(kindOfSpecies("sparrow")).toBe("bird");
  });

  it("種別の保存が無い・壊れているときは、鳥", () => {
    expect(loadKind()).toBe("bird");
    localStorage.setItem("bird-finder:kind:v1", "fish");
    expect(loadKind()).toBe("bird");
    saveKind("insect");
    expect(loadKind()).toBe("insect");
  });

  it("保存できない環境でも、例外にしない", () => {
    const get = vi.spyOn(localStorage, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    const set = vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    expect(loadKind()).toBe("bird");
    expect(() => saveKind("insect")).not.toThrow();
    get.mockRestore();
    set.mockRestore();
  });
});
