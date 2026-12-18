import { describe, expect, it } from "vitest";
import { ALL_BEHAVIORS, ALL_PLACES, ENTRY_MODES, ENTRY_STEPS, HABITAT_PLACES } from "./choices";
import {
  BEHAVIOR_LABEL,
  ENTRY_MODE_EMOJI,
  ENTRY_MODE_LABEL,
  HABITAT_LABEL,
  PLACE_LABEL,
  SEASON_LABEL,
  STEP_TITLES,
  TIME_LABEL,
} from "./labels";

describe("labels（選択肢の表示名）", () => {
  it("場所・行動・入口の全選択肢に、空でない表示名がある", () => {
    for (const place of ALL_PLACES) expect(PLACE_LABEL[place]).toBeTruthy();
    for (const behavior of ALL_BEHAVIORS) expect(BEHAVIOR_LABEL[behavior]).toBeTruthy();
    for (const mode of ENTRY_MODES) {
      expect(ENTRY_MODE_LABEL[mode]).toBeTruthy();
      expect(ENTRY_MODE_EMOJI[mode]).toBeTruthy();
    }
  });

  it("環境・季節・時間帯の表示名が揃い、同じ表の中で重複しない", () => {
    const tables = [HABITAT_LABEL, PLACE_LABEL, BEHAVIOR_LABEL, SEASON_LABEL, TIME_LABEL];
    for (const table of tables) {
      const values = Object.values(table);
      expect(values.every((v) => v.length > 0)).toBe(true);
      expect(new Set(values).size).toBe(values.length);
    }
    // 環境のキーは、場所の絞り込み表（HABITAT_PLACES）と一致する
    expect(Object.keys(HABITAT_LABEL).sort()).toEqual(Object.keys(HABITAT_PLACES).sort());
  });

  it("カードの題名は7件で重複せず、入口ごとのカード番号は全て範囲内", () => {
    expect(STEP_TITLES).toHaveLength(7);
    expect(new Set(STEP_TITLES).size).toBe(STEP_TITLES.length);
    for (const mode of ENTRY_MODES) {
      for (const step of ENTRY_STEPS[mode]) {
        expect(STEP_TITLES[step]).toBeTruthy();
      }
    }
  });
});
