import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { unlockAudio } from "../callAudio";
import type { Collection } from "../domain/collection";
import { buildRound, seededRng, type QuizKind, type QuizQuestion } from "../domain/quiz";
import { recordRound } from "../domain/quizStats";
import { buildSituationRound } from "../domain/situationQuiz";
import type { Species } from "../domain/types";
import { useOnline } from "../hooks/useOnline";
import { speaksOnCorrect, useQuizAudio } from "../hooks/useQuizAudio";
import { useKindDef, type KindDef } from "../kinds";
import { fetchPhoto, type BirdPhoto } from "../photo";
import { loadQuizStats, saveQuizStats, type QuizStats } from "../storage";
import { CatchButton } from "./CatchButton";
import { DoNotTouch } from "./DoNotTouch";
import { PhotoCallPlay, PhotoChoicePlay, type PlayProps } from "./QuizPlay";
import { QuizIntro, QuizLoading, QuizResult, ROUND_SIZE } from "./QuizScreens";

// 鳴き声のクイズは、音源が見つからない鳥を飛ばして別の問題に差し替えるため、予備の問題を多めに作る。
// 写真→鳴き声は、4つの選択肢すべての音源が必要なため、飛ばす問題が増える。予備をさらに多めに作る
const RESERVE: Record<QuizKind, number> = { name: 0, situation: 0, call: 6, photoCall: 12 };

type Phase = "intro" | "loading" | "playing" | "result" | "unavailable";

/** 写真を取得できた鳥だけを、出題の対象にする（取得済みの写真はキャッシュされる） */
async function fetchAllPhotos(species: Species[]): Promise<Map<string, BirdPhoto>> {
  const got = new Map<string, BirdPhoto>();
  await Promise.all(
    species.map(async (s) => {
      const p = await fetchPhoto(s.name_ja);
      if (p) got.set(s.species_id, p);
    }),
  );
  return got;
}

/** 出題の対象。鳴き声を聞く問題では、鳴かない昆虫を除く（選択肢に混ざると、問題を作れないため） */
function candidatesFor(def: KindDef, mode: QuizKind, photos: Map<string, BirdPhoto>): Species[] {
  const needsCall = def.kind === "insect" && (mode === "call" || mode === "photoCall");
  return def.species.filter((s) => photos.has(s.species_id) && !(needsCall && s.silent));
}

function makeQuestions(mode: QuizKind, candidates: Species[], prefer: string[]): QuizQuestion[] {
  const rng = seededRng(Date.now());
  if (mode === "situation") return buildSituationRound(candidates, { rng, count: ROUND_SIZE, prefer });
  return buildRound(candidates, { rng, count: ROUND_SIZE + RESERVE[mode], prefer, kind: mode });
}

/** 名前のクイズ: 次の問題の写真を先読みして、表示のちらつき・待ち時間を抑える */
function usePreloadNextPhotos(active: boolean, round: QuizQuestion[], index: number, photos: Map<string, BirdPhoto>) {
  useEffect(() => {
    if (!active) return;
    for (const id of round[index + 1]?.choiceIds ?? []) {
      const src = photos.get(id)?.thumbnail;
      if (src) new Image().src = src;
    }
  }, [active, round, index, photos]);
}

/**
 * 写真から選ぶクイズ。「名前を見て選ぶ」「鳴き声を聞いて選ぶ」「状況を読んで選ぶ」と、
 * 逆向きの「写真を見て、鳴き声から選ぶ」の4種類。
 * 写真を取得できた鳥だけを出題する（問題の途中で破綻しない）。
 * 鳴き声の問題は、音源が見つからない・失敗したときに、その問題を飛ばして別の問題に差し替える。
 * 正解したあとは、その鳥の詳細（拡大表示）を開いて、捕まえられる（#213）。不正解のときは、詳細は見るだけで、捕まえるボタンは出さない
 */
interface QuizProps {
  collection: Collection;
  onCatch: (id: string) => { isNew: boolean; count: number };
  onShare: (id: string) => Promise<string>;
}

export function Quiz({ collection, onCatch, onShare }: QuizProps) {
  const online = useOnline();
  const def = useKindDef();
  const byId = useMemo(() => new Map(def.species.map((s) => [s.species_id, s])), [def]);
  const [phase, setPhase] = useState<Phase>("intro");
  const [kind, setKind] = useState<QuizKind>("name");
  const [stats, setStats] = useState<QuizStats>(() => loadQuizStats(def.kind));
  const [photos, setPhotos] = useState<Map<string, BirdPhoto>>(new Map());
  const [round, setRound] = useState<QuizQuestion[]>([]);
  const [index, setIndex] = useState(0);
  const [answered, setAnswered] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [missed, setMissed] = useState<string[]>([]);
  const [note, setNote] = useState("");

  const limit = Math.min(ROUND_SIZE, round.length);
  const question = round[index];
  const answer = question ? byId.get(question.answerId) : undefined;
  const hasNext = answered < limit && index + 1 < round.length;

  // 音源が見つからない問題を飛ばす。最新の状態を見るため、refに入れて、効果（effect）から呼ぶ
  const skipRef = useRef<() => void>(() => {});
  const audio = useQuizAudio({ active: phase === "playing", kind, question, round, index, onSkip: () => skipRef.current() });
  const resetAudio = audio.reset;
  usePreloadNextPhotos(phase === "playing", round, index, photos);

  const start = useCallback(
    async (mode: QuizKind, review: boolean) => {
      // iOS対策: 音声の解錠は、タップの同期処理内（最初のawaitより前）で行う。自動再生はしない
      if (mode === "call" || mode === "photoCall") unlockAudio();
      setKind(mode);
      setPhase("loading");
      const got = await fetchAllPhotos(def.species);
      setPhotos(got);
      const questions = makeQuestions(mode, candidatesFor(def, mode, got), review ? Object.keys(stats.wrong) : []);
      if (questions.length === 0) {
        setPhase("unavailable");
        return;
      }
      setRound(questions);
      setIndex(0);
      setAnswered(0);
      setPicked(null);
      setScore(0);
      setMissed([]);
      setNote("");
      resetAudio();
      setPhase("playing");
    },
    [stats.wrong, resetAudio, def],
  );

  // ラウンドの終了: 成績を保存する（正解した鳥は復習の対象から外し、間違えた鳥を足す）
  const finish = (finalScore: number, finalMissed: string[], asked: QuizQuestion[]) => {
    const updated = recordRound(stats, kind, finalScore, finalMissed, asked);
    saveQuizStats(updated, def.kind);
    setStats(updated);
    audio.halt();
    setPhase("result");
  };

  skipRef.current = () => {
    if (index + 1 < round.length) {
      setNote("音源が見つからなかったので、別の問題にしました。");
      setIndex(index + 1);
    } else if (answered > 0) {
      finish(score, missed, round.slice(0, index));
    } else {
      setPhase("unavailable");
    }
  };

  const choose = (id: string) => {
    if (!question || picked) return;
    setPicked(id);
    setNote("");
    setAnswered((n) => n + 1);
    if (id !== question.answerId) {
      setMissed((m) => [...m, question.answerId]);
      return;
    }
    setScore((n) => n + 1);
    // 名前・状況のクイズは、正解したら、その鳥の鳴き声を再生する（#173）。
    // iOS対策: 解錠は、回答のタップの同期処理内で行い、音源の取得（awaitのあと）で再生する。
    // 鳴き声のクイズは、問題で再生しているため、ここでは再生しない
    if (speaksOnCorrect(kind)) {
      unlockAudio();
      void audio.playCorrect(question.answerId);
    }
  };

  const next = () => {
    // 次の問題の自動再生のため、このタップで改めて解錠する
    if (kind === "call") unlockAudio();
    audio.interrupt();
    if (hasNext) {
      setIndex(index + 1);
      setPicked(null);
      return;
    }
    finish(score, missed, round.slice(0, index + 1));
  };

  const wrongCount = useMemo(() => Object.keys(stats.wrong).length, [stats.wrong]);
  const begin = (mode: QuizKind, review: boolean) => void start(mode, review);

  if (phase === "intro" || phase === "unavailable") return <QuizIntro stats={stats} unavailable={phase === "unavailable"} online={online} wrongCount={wrongCount} onStart={begin} />;
  if (phase === "loading") return <QuizLoading />;
  if (phase === "result") {
    const missedSpecies = [...new Set(missed)].map((id) => byId.get(id)).filter((s) => s !== undefined);
    return <QuizResult score={score} answered={answered} kind={kind} stats={stats} missed={missedSpecies} wrongCount={wrongCount} onStart={begin} onMenu={() => setPhase("intro")} />;
  }
  if (!question || !answer) return null;

  // 回答後に開ける、その鳥の詳細（拡大表示）に添える内容。正解したときだけ、捕まえるボタンを出す（#213）
  const caption = (
    <>
      <p className="note">{answer.note}</p>
      <DoNotTouch species={answer} />
      {picked === question.answerId && <CatchButton speciesId={answer.species_id} collection={collection} onCatch={onCatch} onShare={onShare} />}
    </>
  );
  const play: PlayProps = {
    kind,
    question,
    answer,
    photos,
    picked,
    shown: Math.min(answered + (picked === null ? 1 : 0), limit),
    limit,
    score,
    note,
    sizeLabel: def.sizes.find((s) => s.level === answer.size_level)?.cm,
    caption,
    hasNext,
    audio,
    onChoose: choose,
    onNext: next,
  };
  return kind === "photoCall" ? <PhotoCallPlay {...play} speciesName={(id) => byId.get(id)?.name_ja} /> : <PhotoChoicePlay {...play} />;
}
