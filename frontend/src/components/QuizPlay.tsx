import type { ReactNode } from "react";
import type { CallAudio } from "../callAudio";
import { audioSourceName } from "../domain/audioSource";
import type { QuizKind, QuizQuestion } from "../domain/quiz";
import type { Species } from "../domain/types";
import type { QuizAudio } from "../hooks/useQuizAudio";
import { useKindDef } from "../kinds";
import type { BirdPhoto } from "../photo";
import { Photo } from "./Photo";
import { ThumbImg } from "./ThumbImg";

type ChoiceState = "" | "correct" | "wrong";

/** 選択肢の正誤。回答前は何も示さない */
function choiceState(picked: string | null, id: string, answerId: string): ChoiceState {
  if (picked === null) return "";
  if (id === answerId) return "correct";
  return id === picked ? "wrong" : "";
}

/** 録音の出典（音源のリンクに出す文言） */
const creditText = (a: CallAudio): string => `${audioSourceName(a.pageUrl)}（録音: ${a.credit ?? "不明"} ／ ${a.license ?? "ライセンスはリンク先を参照"}）`;

/** 鳴き声のボタンの文言（再生中・自動再生のあと・まだ聞いていない） */
function listenLabel(playing: boolean, autoplayed: boolean): string {
  if (playing) return "⏹ 止める";
  return autoplayed ? "🔊 もう一度聞く" : "🔊 鳴き声を聞く";
}

/** 何問目かと、正解数 */
function Progress({ shown, limit, score }: { shown: number; limit: number; score: number }) {
  return (
    <p className="hint quiz-progress">
      {shown} / {limit} 問 ・ {score}問正解
    </p>
  );
}

interface FeedbackProps {
  answer: Species;
  /** 大きさの表記（例「約14cm」） */
  sizeLabel?: string;
  correct: boolean;
  /** 回答後に開ける詳細（拡大表示）に添える内容 */
  caption: ReactNode;
  /** 結果の文章の末尾に足す内容 */
  extra?: ReactNode;
}

/** 回答後の、正誤と正解の鳥（写真をタップすると詳細を開ける） */
function Feedback({ answer, sizeLabel, correct, caption, extra }: FeedbackProps) {
  const { words } = useKindDef();
  return (
    <div className="quiz-feedback" role="status">
      <div className="quiz-detail">
        <Photo name={answer.name_ja} scientificName={answer.scientific_name} caption={caption} />
      </div>
      <div className="quiz-result-text">
        <strong>{correct ? "⭕ 正解！" : "❌ ざんねん"}</strong>
        <span>
          {answer.name_ja}（{answer.scientific_name}）{sizeLabel ? ` ・ ${sizeLabel}` : ""}
        </span>
        {correct && <span className="hint">{words.quizHint}</span>}
        {extra}
      </div>
    </div>
  );
}

/** 「次へ」「結果を見る」 */
function NextButton({ hasNext, onNext }: { hasNext: boolean; onNext: () => void }) {
  return (
    <button type="button" className="primary quiz-next" onClick={onNext}>
      {hasNext ? "次へ" : "結果を見る"}
    </button>
  );
}

/** 1つの問題の画面に、共通で渡すもの */
export interface PlayProps {
  kind: QuizKind;
  question: QuizQuestion;
  answer: Species;
  photos: Map<string, BirdPhoto>;
  picked: string | null;
  /** 画面に出す「何問目」 */
  shown: number;
  limit: number;
  score: number;
  note: string;
  sizeLabel?: string;
  caption: ReactNode;
  hasNext: boolean;
  audio: QuizAudio;
  onChoose: (id: string) => void;
  onNext: () => void;
}

/** 写真→鳴き声の、選択肢1行（鳴き声を聞くボタンと、選ぶボタン。回答後は、鳥の名前と正誤） */
function CallChoiceRow({ id, index, state, answered, audio, onChoose, speciesName }: { id: string; index: number; state: ChoiceState; answered: boolean; audio: QuizAudio; onChoose: (id: string) => void; speciesName?: string }) {
  const a = audio.choiceAudio?.get(id);
  const isPlaying = audio.playingId === id;
  const playLabel = isPlaying ? `⏹ 鳴き声${index + 1}` : `🔊 鳴き声${index + 1}`;
  const mark = { correct: "✓ ", wrong: "✗ ", "": "" }[state];
  return (
    <li className={`quiz-pc-row ${state}`}>
      <button type="button" className="quiz-play" disabled={!a} aria-pressed={isPlaying} aria-label={`鳴き声${index + 1}を${isPlaying ? "止める" : "聞く"}`} onClick={() => void audio.playChoice(id)}>
        {a ? playLabel : "探しています…"}
      </button>
      {answered ? (
        <span className="quiz-pc-name">
          {mark}
          {speciesName}
        </span>
      ) : (
        <button type="button" disabled={!a} aria-label={`鳴き声${index + 1}を選ぶ`} onClick={() => onChoose(id)}>
          これ
        </button>
      )}
    </li>
  );
}

/** 写真→鳴き声: 正解の鳥の写真を見せ、鳴き声を4つ聞き比べて選ぶ。回答前は、どの鳴き声がどの鳥か分からない（名前を出さない） */
export function PhotoCallPlay({ question, answer, photos, picked, shown, limit, score, note, sizeLabel, caption, hasNext, audio, onChoose, onNext, speciesName }: PlayProps & { speciesName: (id: string) => string | undefined }) {
  const answered = picked !== null;
  const { noun } = useKindDef();
  return (
    <section className="quiz">
      <Progress shown={shown} limit={limit} score={score} />
      <h2 className="quiz-name">この{noun}の鳴き声は？</h2>
      <div className="quiz-pc-photo">
        <ThumbImg src={photos.get(question.answerId)?.thumbnail ?? ""} alt="" />
      </div>
      {!answered && <p className="hint">鳴き声を聞いて、この{noun}だと思うものを選んでください</p>}
      {audio.playFailed && <p className="hint warn">再生できませんでした。音が出ないときは、音量とマナーモードを確認してください。</p>}
      {note && <p className="hint">{note}</p>}
      <ul className="quiz-pc-list" aria-label="鳴き声の選択肢">
        {question.choiceIds.map((id, i) => (
          <CallChoiceRow key={id} id={id} index={i} state={choiceState(picked, id, question.answerId)} answered={answered} audio={audio} onChoose={onChoose} speciesName={speciesName(id)} />
        ))}
      </ul>
      {answered && (
        <>
          <Feedback answer={answer} sizeLabel={sizeLabel} correct={picked === question.answerId} caption={caption} />
          <NextButton hasNext={hasNext} onNext={onNext} />
          {question.choiceIds.map((id) => {
            const a = audio.choiceAudio?.get(id);
            return a ? (
              <a key={id} className="quiz-credit" href={a.pageUrl} target="_blank" rel="noreferrer">
                {speciesName(id)}の音源: {creditText(a)}
              </a>
            ) : null;
          })}
        </>
      )}
    </section>
  );
}

/** 問題の見出し。名前のクイズは鳥の名前、鳴き声のクイズは再生ボタン、状況のクイズは手がかり（名前は出さない） */
function QuestionHeader({ kind, question, answer, audio, note }: Pick<PlayProps, "kind" | "question" | "answer" | "audio" | "note">) {
  const { noun } = useKindDef();
  if (kind === "call") {
    // 名前は出さない。問題が出たら自動で再生し、ボタンで何度でも聞き直せる
    const label = audio.audio === undefined ? "音源を探しています…" : listenLabel(audio.playing, audio.autoplayed);
    return (
      <div className="quiz-call">
        <h2 className="quiz-name">この鳴き声の{noun}は？</h2>
        <button type="button" className="quiz-play" onClick={() => void audio.play()} disabled={!audio.audio} aria-pressed={audio.playing}>
          {label}
        </button>
        {audio.playFailed && <p className="hint warn">自動で再生できませんでした。ボタンを押してください。音が出ないときは、音量とマナーモードを確認してください。</p>}
        {note && <p className="hint">{note}</p>}
      </div>
    );
  }
  if (kind === "situation") {
    // 名前は出さない。状況の手がかりをすべて満たす鳥が、選択肢の中に1つだけある
    return (
      <div className="quiz-situation">
        <h2 className="quiz-name">この状況にあてはまる{noun}は？</h2>
        <ul className="quiz-clues">
          {(question.clues ?? []).map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </div>
    );
  }
  return <h2 className="quiz-name">{answer.name_ja}</h2>;
}

const tapHint = (kind: QuizKind, noun: string): string =>
  ({
    call: `聞こえた${noun}の写真をタップしてください`,
    situation: `すべてにあてはまる${noun}の写真をタップしてください`,
    name: `この${noun}の写真をタップしてください`,
    photoCall: "",
  })[kind];

const MARK: Record<ChoiceState, string> = { correct: "✓", wrong: "✗", "": "" };
const STATE_LABEL: Record<ChoiceState, string> = { correct: "（正解）", wrong: "（不正解）", "": "" };

/** 写真の選択肢。alt・ラベルに鳥の名前を入れない（読み上げで答えが漏れるため）。回答後は、正誤を文字でも示す */
function PhotoChoices({ question, photos, picked, locked, onChoose }: Pick<PlayProps, "question" | "photos" | "picked" | "onChoose"> & { locked: boolean }) {
  return (
    <div className="quiz-choices" role="group" aria-label="写真の選択肢">
      {question.choiceIds.map((id, i) => {
        const state = choiceState(picked, id, question.answerId);
        return (
          <button key={id} type="button" className={`quiz-choice ${state}`} aria-label={`選択肢${i + 1}${STATE_LABEL[state]}`} disabled={locked || (picked !== null && state === "")} onClick={() => onChoose(id)}>
            <ThumbImg src={photos.get(id)?.thumbnail ?? ""} alt="" />
            {MARK[state] && (
              <span className="quiz-mark" aria-hidden="true">
                {MARK[state]}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** 名前・鳴き声・状況のクイズ: 写真の選択肢から選ぶ */
export function PhotoChoicePlay(props: PlayProps) {
  const { kind, question, answer, photos, picked, shown, limit, score, note, sizeLabel, caption, hasNext, audio, onChoose, onNext } = props;
  const isCall = kind === "call";
  const { noun } = useKindDef();
  return (
    <section className="quiz">
      <Progress shown={shown} limit={limit} score={score} />
      <QuestionHeader kind={kind} question={question} answer={answer} audio={audio} note={note} />
      {picked === null && <p className="hint">{tapHint(kind, noun)}</p>}
      <PhotoChoices question={question} photos={photos} picked={picked} locked={isCall && audio.audio === undefined} onChoose={onChoose} />
      {picked !== null && (
        <>
          <Feedback
            answer={answer}
            sizeLabel={sizeLabel}
            correct={picked === question.answerId}
            caption={caption}
            extra={kind === "situation" && <span className="hint">決め手: {(question.clues ?? []).join(" ／ ")}。{answer.name_ja}は、すべてにあてはまります（図鑑データは暫定値です）。</span>}
          />
          <NextButton hasNext={hasNext} onNext={onNext} />
          {!isCall && audio.audio && (
            <button type="button" className="quiz-play" onClick={() => void audio.play()} aria-pressed={audio.playing}>
              {listenLabel(audio.playing, audio.autoplayed)}
            </button>
          )}
          {audio.audio && (
            <a className="quiz-credit" href={audio.audio.pageUrl} target="_blank" rel="noreferrer">
              音源: {creditText(audio.audio)}
            </a>
          )}
        </>
      )}
    </section>
  );
}
