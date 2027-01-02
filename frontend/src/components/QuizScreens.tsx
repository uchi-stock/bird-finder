import type { Species } from "../domain/types";
import type { QuizKind } from "../domain/quiz";
import { bestOf, hasAnyBest } from "../domain/quizStats";
import { useKindDef } from "../kinds";
import type { QuizStats } from "../storage";
import { Photo } from "./Photo";

export const ROUND_SIZE = 10;

interface IntroProps {
  stats: QuizStats;
  /** 問題を作れなかった（写真が取得できないなど） */
  unavailable: boolean;
  online: boolean;
  /** 復習の対象の鳥の数 */
  wrongCount: number;
  onStart: (kind: QuizKind, review: boolean) => void;
}

/** クイズの種類を選ぶ画面 */
export function QuizIntro({ stats, unavailable, online, wrongCount, onStart }: IntroProps) {
  const { noun } = useKindDef();
  return (
    <section className="quiz">
      <h2>クイズ</h2>
      <p>種類を選んで、はじめます（{ROUND_SIZE}問）。</p>
      {hasAnyBest(stats) && (
        <p className="hint">
          最高: 名前 {stats.best}問正解 ・ 鳴き声 {stats.bestCall}問正解 ・ 状況 {stats.bestSituation}問正解 ・ 写真→鳴き声 {stats.bestPhotoCall}問正解
        </p>
      )}
      {unavailable && <p className="hint warn">問題を作れませんでした。通信を確認して、もう一度お試しください。</p>}
      <div className="quiz-actions">
        <button type="button" className="primary" onClick={() => onStart("name", false)}>
          名前を見て、写真から選ぶ
        </button>
        <button type="button" className="primary" disabled={!online} onClick={() => onStart("call", false)}>
          鳴き声を聞いて、写真から選ぶ
        </button>
        <button type="button" className="primary" onClick={() => onStart("situation", false)}>
          状況を読んで、写真から選ぶ
        </button>
        <button type="button" className="primary" disabled={!online} onClick={() => onStart("photoCall", false)}>
          写真を見て、鳴き声から選ぶ
        </button>
        {!online && <p className="hint">鳴き声のクイズは、オフラインでは使えません（音源を通信で取得するため）。</p>}
        {wrongCount > 0 && (
          <button type="button" onClick={() => onStart("name", true)}>
            間違えた{noun}を復習（{wrongCount}種）
          </button>
        )}
      </div>
    </section>
  );
}

/** 問題を準備している間の画面 */
export function QuizLoading() {
  return (
    <section className="quiz">
      <h2>クイズ</h2>
      <p className="hint" role="status">
        準備中…
      </p>
    </section>
  );
}

interface ResultProps {
  score: number;
  answered: number;
  kind: QuizKind;
  stats: QuizStats;
  /** 間違えた鳥（重複なし） */
  missed: Species[];
  wrongCount: number;
  onStart: (kind: QuizKind, review: boolean) => void;
  onMenu: () => void;
}

/** ラウンドの結果の画面 */
export function QuizResult({ score, answered, kind, stats, missed, wrongCount, onStart, onMenu }: ResultProps) {
  const { noun } = useKindDef();
  return (
    <section className="quiz">
      <h2>結果</h2>
      <p className="quiz-score">
        {score} / {answered} 問正解
      </p>
      <p className="hint">最高: {bestOf(stats, kind)}問正解</p>
      {missed.length > 0 && (
        <>
          <h3>間違えた{noun}</h3>
          <ul className="quiz-missed">
            {missed.map((s) => (
              <li key={s.species_id}>
                <Photo name={s.name_ja} scientificName={s.scientific_name} />
                <span>{s.name_ja}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="quiz-actions">
        <button type="button" className="primary" onClick={() => onStart(kind, false)}>
          もう一度
        </button>
        {wrongCount > 0 && (
          <button type="button" onClick={() => onStart("name", true)}>
            間違えた{noun}を復習（{wrongCount}種）
          </button>
        )}
        <button type="button" onClick={onMenu}>
          クイズの種類を選ぶ
        </button>
      </div>
    </section>
  );
}
