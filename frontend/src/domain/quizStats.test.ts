import { describe, expect, it } from "vitest";
import type { QuizStats } from "../storage";
import type { QuizQuestion } from "./quiz";
import { bestOf, hasAnyBest, recordRound } from "./quizStats";

const empty: QuizStats = { best: 0, bestCall: 0, bestSituation: 0, bestPhotoCall: 0, wrong: {} };
const q = (answerId: string): QuizQuestion => ({ kind: "name", answerId, choiceIds: [answerId] });

describe("quizStats", () => {
  it("bestOf: 種類ごとの最高の正答数を返す", () => {
    const s: QuizStats = { best: 1, bestCall: 2, bestSituation: 3, bestPhotoCall: 4, wrong: {} };
    expect(bestOf(s, "name")).toBe(1);
    expect(bestOf(s, "call")).toBe(2);
    expect(bestOf(s, "situation")).toBe(3);
    expect(bestOf(s, "photoCall")).toBe(4);
  });

  it("hasAnyBest: どれか1つでも記録があれば true、すべて0なら false", () => {
    expect(hasAnyBest(empty)).toBe(false);
    expect(hasAnyBest({ ...empty, bestSituation: 1 })).toBe(true);
    expect(hasAnyBest({ ...empty, bestPhotoCall: 1 })).toBe(true);
  });

  it("recordRound: その種類の最高だけを更新し、他の種類は変えない（下回るときは据え置く）", () => {
    const base: QuizStats = { ...empty, best: 5, bestCall: 7 };
    expect(recordRound(base, "call", 9, [], [])).toEqual({ ...base, bestCall: 9 });
    expect(recordRound(base, "call", 3, [], [])).toEqual(base);
    expect(recordRound(base, "photoCall", 2, [], [])).toEqual({ ...base, bestPhotoCall: 2 });
    expect(recordRound(base, "situation", 4, [], [])).toEqual({ ...base, bestSituation: 4 });
    expect(recordRound(base, "name", 6, [], [])).toEqual({ ...base, best: 6 });
  });

  it("recordRound: 出題した鳥は復習から外し、間違えた鳥は回数を足す（元の成績は変えない）", () => {
    const base: QuizStats = { ...empty, wrong: { a: 2, b: 1, c: 4 } };
    const out = recordRound(base, "name", 1, ["b", "d"], [q("a"), q("b")]);
    // a は正解して外れる。b は出題されたが、また間違えたので、外してから1回足す。d は新しく1回
    expect(out.wrong).toEqual({ c: 4, b: 1, d: 1 });
    expect(base.wrong).toEqual({ a: 2, b: 1, c: 4 });
  });

  it("recordRound: 同じ鳥を複数回間違えたら、その回数を足す", () => {
    expect(recordRound(empty, "name", 0, ["x", "x"], [q("x")]).wrong).toEqual({ x: 2 });
  });
});
