import type { QuizStats } from "../storage";
import type { QuizKind, QuizQuestion } from "./quiz";

type BestKey = "best" | "bestCall" | "bestSituation" | "bestPhotoCall";

/** クイズの種類ごとに、最高の正答数を持つ項目 */
const BEST_KEY: Record<QuizKind, BestKey> = {
  name: "best",
  call: "bestCall",
  situation: "bestSituation",
  photoCall: "bestPhotoCall",
};

/** その種類の、最高の正答数 */
export function bestOf(stats: QuizStats, kind: QuizKind): number {
  return stats[BEST_KEY[kind]];
}

/** どれか1つでも、最高の正答数が記録されているか（初回は、最高の表示を出さない） */
export function hasAnyBest(stats: QuizStats): boolean {
  return Object.values(BEST_KEY).some((key) => stats[key] > 0);
}

/**
 * 1ラウンドの結果を、成績に反映した新しい成績を返す。
 * 出題した鳥は、復習の対象から外し、そのうち間違えた鳥は、間違えた回数を足す。最高の正答数は、その種類の分だけ更新する
 */
export function recordRound(stats: QuizStats, kind: QuizKind, finalScore: number, finalMissed: string[], asked: QuizQuestion[]): QuizStats {
  const wrong = { ...stats.wrong };
  for (const q of asked) delete wrong[q.answerId];
  for (const id of finalMissed) wrong[id] = (wrong[id] ?? 0) + 1;
  const key = BEST_KEY[kind];
  return { ...stats, [key]: Math.max(stats[key], finalScore), wrong };
}
