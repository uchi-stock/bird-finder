import { describe, expect, it } from "vitest";
import callsJson from "./insectCalls.json";
import missingJson from "./insectMissingMedia.json";
import photosJson from "./insectPhotos.json";
import insectsJson from "./insects.json";
import speciesJson from "./species.json";

// 昆虫の初期データ（issue #379）の検査。鳥と共通の形は、speciesData.test.tsで検査する
interface Insect {
  species_id: string;
  kind: string;
  name_ja: string;
  scientific_name: string;
  stage: string;
  size_level: number;
  size_mm: { min: number; max: number; measure: string };
  onomatopoeia: string[];
  silent: boolean;
  do_not_touch: boolean;
  source: string;
  confidence: string;
  provisional: string[];
}
interface Media {
  pageUrl: string;
  credit?: string;
  license?: string;
}

const insects = insectsJson as Insect[];
const photos = photosJson as Record<string, Media & { thumbnail: string }>;
const calls = callsJson as Record<string, Media & { src: string }>;
const missing = missingJson as { species_id: string; media: string; reason: string }[];

const LICENSE = /^(CC0|CC BY(-SA)? [\d.]+)/;
const PROVISIONAL = ["size", "colors", "places", "habitats", "seasons", "times", "onomatopoeia", "abundance", "similar"];
// 大きさの段階（体長の中央値、mm）の区切り。チョウは、前翅長の2倍を目安にする（docs/insect-data.md）
const SIZE_BOUNDS = [10, 20, 30, 40, 60, 80];

const levelOf = ({ min, max, measure }: Insect["size_mm"]) => {
  const mid = ((min + max) / 2) * (measure === "forewing" ? 2 : 1);
  return 1 + SIZE_BOUNDS.filter((bound) => mid >= bound).length;
};
const hasMissing = (id: string, media: string) => missing.some((m) => m.species_id === id && m.media === media);

describe("insects.json", () => {
  it("30種前後で、名前と学名が重複せず、鳥のIDとも重ならない", () => {
    expect(insects.length).toBeGreaterThanOrEqual(28);
    expect(insects.length).toBeLessThanOrEqual(35);
    expect(new Set(insects.map((s) => s.name_ja)).size).toBe(insects.length);
    expect(new Set(insects.map((s) => s.scientific_name)).size).toBe(insects.length);
    const birdIds = new Set((speciesJson as { species_id: string }[]).map((s) => s.species_id));
    for (const s of insects) expect(birdIds.has(s.species_id), s.species_id).toBe(false);
  });

  it("大きさの段階は、体長などの数値と合う", () => {
    for (const s of insects) {
      expect(["body", "total", "forewing"], s.species_id).toContain(s.size_mm.measure);
      expect(s.size_mm.min, s.species_id).toBeLessThanOrEqual(s.size_mm.max);
      expect(s.size_level, s.species_id).toBe(levelOf(s.size_mm));
    }
  });

  it("暫定の項目は、種ごとに明記し、全項目が確認できるまで「確認済み」にしない", () => {
    for (const s of insects) {
      for (const field of s.provisional) expect(PROVISIONAL, `${s.species_id}: ${field}`).toContain(field);
      expect(s.confidence, s.species_id).toBe(s.provisional.length > 0 ? "partial" : "verified");
      expect(s.source, s.species_id).toMatch(/確認: .*https:\/\//);
      if (s.provisional.length > 0) expect(s.source, s.species_id).toContain("暫定: ");
    }
  });

  it("種別・成長段階・鳴かない印がそろい、ハチとドクガには「触らない」の印がある", () => {
    for (const s of insects) {
      expect(s.kind, s.species_id).toBe("insect");
      expect(["adult", "larva"], s.species_id).toContain(s.stage);
      expect(s.silent, s.species_id).toBe(s.onomatopoeia.length === 0);
    }
    const danger = insects.filter((s) => s.do_not_touch).map((s) => s.name_ja);
    expect(danger).toEqual(["オオスズメバチ", "セグロアシナガバチ", "チャドクガ（幼虫）"]);
  });

  it("採集地点の位置を持たない", () => {
    const text = JSON.stringify([insects, photos, calls]);
    expect(text).not.toMatch(/"(lat|lng|latitude|longitude|location|place_guess)"/);
  });
});

describe("昆虫の写真と鳴き声", () => {
  const names = new Set(insects.map((s) => s.scientific_name));

  it("キーは、収録している昆虫の学名で、ライセンスと作者がある", () => {
    for (const [key, media] of [...Object.entries(photos), ...Object.entries(calls)]) {
      expect(names.has(key), key).toBe(true);
      expect(media.license ?? "", key).toMatch(LICENSE);
      expect(media.credit, key).toBeTruthy();
    }
  });

  it("URLは、Wikimedia CommonsかiNaturalistの形で、音源はiPhoneで再生できる形式", () => {
    for (const [key, p] of Object.entries(photos)) {
      expect(p.thumbnail, key).toMatch(/^https:\/\/thumb\.wikimedia\.org\//);
      expect(p.pageUrl, key).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
    }
    for (const [key, c] of Object.entries(calls)) {
      expect(c.src, key).toMatch(/^https:\/\/(upload\.wikimedia\.org\/.+\.mp3|static\.inaturalist\.org\/sounds\/\d+\.(mp3|m4a|wav))$/);
      expect(c.pageUrl, key).toMatch(/^https:\/\/(commons\.wikimedia\.org\/wiki\/File:|www\.inaturalist\.org\/observations\/\d+$)/);
    }
  });

  it("写真が無い種と、鳴くのに音源が無い種は、理由つきの一覧にある", () => {
    for (const s of insects) {
      expect(s.scientific_name in photos || hasMissing(s.species_id, "photo"), `${s.species_id}: 写真`).toBe(true);
      if (!s.silent) expect(s.scientific_name in calls || hasMissing(s.species_id, "call"), `${s.species_id}: 鳴き声`).toBe(true);
    }
    const ids = new Set(insects.map((s) => s.species_id));
    for (const m of missing) {
      expect(ids.has(m.species_id), m.species_id).toBe(true);
      expect(["photo", "call"]).toContain(m.media);
      expect(m.reason.length, m.species_id).toBeGreaterThan(0);
    }
  });
});
