import { describe, expect, it } from "vitest";
import { SPECIES } from "../options";
import { hasAnyInput, identify, pickTop, scoreSpecies } from "./scoring";
import type { Observation } from "./types";

// 範囲外の値・NaN・極端な文字列を入れても、判定が壊れないこと（#336の診断）。
// 画面からは入らない値でも、保存データ・将来の入力経路・テストの誤りで届く可能性がある
const base: Observation = { colors: [], behaviors: [], habitats: [], onomatopoeia: "" };
const BAD_NUMBERS = [-1, 0, 0.5, 1.5, 8, 100, 1e9, NaN, Infinity, -Infinity];
const BAD_STRINGS = ["", "   ", "\u3000\n\t", "ー".repeat(5000), "ホー".repeat(20000), "😀🐦".repeat(500), "\ud800", ".*+?^${}()|[]\\", "constructor", "__proto__", "ホーホケキョ".repeat(3000)];

function check(obs: Observation) {
  const t0 = performance.now();
  const sorted = identify(obs, SPECIES);
  const shown = pickTop(sorted);
  const ms = performance.now() - t0;
  expect(sorted).toHaveLength(SPECIES.length);
  for (const c of sorted) {
    expect(Number.isFinite(c.score), `score ${String(c.score)} ${c.species.name_ja}`).toBe(true);
    expect(Number.isFinite(c.maxScore)).toBe(true);
    expect(Number.isFinite(c.fit)).toBe(true);
    expect(c.fit).toBeGreaterThanOrEqual(0);
    expect(c.fit).toBeLessThanOrEqual(1);
  }
  expect(shown.length).toBeLessThanOrEqual(4);
  expect(ms, "1回の判定が遅すぎる").toBeLessThan(2000);
  expect(typeof hasAnyInput(obs)).toBe("boolean");
}

describe("scoring: 範囲外・NaN・極端な入力でも壊れない", () => {
  it.each(BAD_NUMBERS)("sizeLevel = %s", (n) => check({ ...base, sizeLevel: n }));
  it.each(BAD_NUMBERS)("month = %s", (n) => check({ ...base, month: n }));
  it.each(BAD_STRINGS.map((s) => [s.slice(0, 12), s]))("onomatopoeia = %s…", (_l, s) => check({ ...base, onomatopoeia: s }));
  it("未知の値・重複・大量の配列", () => {
    const junk = ["__proto__", "constructor", "", "x", "toString"] as never[];
    check({ ...base, colors: junk, behaviors: junk, habitats: junk, place: "zzz" as never, time: "zzz" as never });
    check({ ...base, colors: Array(5000).fill("red") as never[], behaviors: Array(5000).fill("fly") as never[], habitats: Array(5000).fill("urban") as never[] });
  });
  it("すべての項目を同時に極端にしても、壊れない", () => {
    check({ sizeLevel: NaN, month: Infinity, colors: ["x"] as never[], behaviors: ["y"] as never[], place: "z" as never, time: "w" as never, habitats: ["v"] as never[], onomatopoeia: "ホー".repeat(20000), noVoice: true });
  });
  it("scoreSpecies を、鳥のデータの欠けた値で呼んでも、例外を投げない（空の配列）", () => {
    const sp = { ...SPECIES[0], onomatopoeia: [], colors: [], behaviors: [], habitats: [] } as never;
    expect(() => scoreSpecies({ ...base, onomatopoeia: "ホー", sizeLevel: 3 }, sp)).not.toThrow();
  });
});
