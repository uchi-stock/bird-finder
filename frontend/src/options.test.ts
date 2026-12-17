import { afterEach, describe, expect, it, vi } from "vitest";
import { BEHAVIORS, COLORS, PLACES, SIZES, TIMES, closeness, speciesLabel, toggle, todayStr } from "./options";
import { BEHAVIOR_LABEL, PLACE_LABEL } from "./domain/labels";
import type { Candidate } from "./domain/types";

// 画面の選択肢と小さな表示関数の回帰防止。表示名は labels.ts と
// ずれないこと、境界値で表示が切り替わることを固定する。
describe("toggle", () => {
  it("含まれていなければ追加し、元の配列は変更しない", () => {
    const list = ["a"];
    expect(toggle(list, "b")).toEqual(["a", "b"]);
    expect(list).toEqual(["a"]);
  });

  it("含まれていれば取り除く", () => {
    expect(toggle(["a", "b"], "a")).toEqual(["b"]);
  });
});

describe("closeness", () => {
  const candidate = (score: number, maxScore: number) => ({ score, maxScore }) as Candidate;

  it("上限スコアが0以下なら空文字を返す", () => {
    expect(closeness(candidate(0, 0))).toBe("");
  });

  it("割合の境界（0.75・0.45）で表示が切り替わる", () => {
    expect(closeness(candidate(75, 100))).toBe("かなり近い");
    expect(closeness(candidate(74, 100))).toBe("近い");
    expect(closeness(candidate(45, 100))).toBe("近い");
    expect(closeness(candidate(44, 100))).toBe("候補のひとつ");
  });
});

describe("speciesLabel", () => {
  it("既知の種は日本語名を返し、コウモリだけ絵文字が変わる", () => {
    expect(speciesLabel("pipistrelle_bat").emoji).toBe("🦇");
    expect(speciesLabel("pipistrelle_bat").name).not.toBe("pipistrelle_bat");
  });

  it("未知のIDはIDそのものを名前として返す", () => {
    expect(speciesLabel("unknown_species")).toEqual({ name: "unknown_species", emoji: "🐦" });
  });
});

describe("todayStr", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("月日を2桁にそろえた日付文字列を返す", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 5));
    expect(todayStr()).toBe("2026-01-05");
  });
});

describe("選択肢の定義", () => {
  it("行動・場所の表示名は labels.ts と一致する", () => {
    for (const behavior of BEHAVIORS) {
      expect(behavior.label).toBe(BEHAVIOR_LABEL[behavior.v]);
    }
    for (const place of PLACES) {
      expect(place.label).toBe(PLACE_LABEL[place.v]);
    }
  });

  it("大きさは level の昇順で、色と時間帯の値は重複しない", () => {
    expect(SIZES.map((s) => s.level)).toEqual([...SIZES.map((s) => s.level)].sort((a, b) => a - b));
    expect(new Set(COLORS.map((c) => c.v)).size).toBe(COLORS.length);
    expect(new Set(TIMES.map((t) => t.v)).size).toBe(TIMES.length);
  });
});
