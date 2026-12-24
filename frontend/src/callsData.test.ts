import { describe, expect, it } from "vitest";
import callsJson from "./data/calls.json";
import speciesJson from "./data/species.json";
import { audioSourceName } from "./domain/audioSource";

// 選び直した音源。人が聞かなくても壊れたデータ・使えないライセンスが入らないよう、中身を検査する（#230）
const calls = Object.entries(callsJson as Record<string, { src: string; pageUrl: string; title: string; credit?: string; license?: string }>);
const scientific = new Set((speciesJson as { scientific_name: string }[]).map((s) => s.scientific_name));

// 出典ごとの、音源と説明ページのURLの形。iPhoneで再生できる形式（MP3・AAC・WAV）に限る（Oggは、再生できないことがある）
const SOURCES: Record<string, { src: RegExp; pageUrl: RegExp }> = {
  "Wikimedia Commons": { src: /^https:\/\/upload\.wikimedia\.org\/.+\.mp3$/, pageUrl: /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/ },
  iNaturalist: { src: /^https:\/\/static\.inaturalist\.org\/sounds\/\d+\.(mp3|m4a|wav)$/, pageUrl: /^https:\/\/www\.inaturalist\.org\/observations\/\d+$/ },
};

describe("calls.json（選び直した音源）", () => {
  it("キーは、収録している鳥の学名", () => {
    for (const [key] of calls) expect(scientific.has(key), key).toBe(true);
  });
  it("音源と説明ページのURLは、同じ出典の、決まった形", () => {
    for (const [key, c] of calls) {
      const source = SOURCES[audioSourceName(c.pageUrl)];
      expect(c.src, `${key}: 音源`).toMatch(source.src);
      expect(c.pageUrl, `${key}: 説明ページ`).toMatch(source.pageUrl);
    }
  });
  it("ライセンスは、使えるもの（CC0・CC BY・CC BY-SA）で、録音者の名前がある", () => {
    for (const [key, c] of calls) {
      expect(c.license ?? "", `${key}: ライセンス`).toMatch(/^(CC0|CC BY(-SA)? [\d.]+)/);
      expect(c.credit, `${key}: 録音者`).toBeTruthy();
    }
  });
});

describe("audioSourceName", () => {
  it("説明ページのURLから、出典の名前を決める。iNaturalist以外は、Wikimedia Commons", () => {
    expect(audioSourceName("https://www.inaturalist.org/observations/1")).toBe("iNaturalist");
    expect(audioSourceName("https://commons.wikimedia.org/wiki/File:Call.ogg")).toBe("Wikimedia Commons");
    expect(audioSourceName("https://example.com/www.inaturalist.org/")).toBe("Wikimedia Commons");
  });
});
