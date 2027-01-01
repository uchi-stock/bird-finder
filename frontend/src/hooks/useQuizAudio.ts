import { useCallback, useEffect, useRef, useState } from "react";
import { playAudio, stopAudio, unlockAudio, type CallAudio } from "../callAudio";
import type { QuizKind, QuizQuestion } from "../domain/quiz";
import { ALL_SPECIES } from "../options";
import { fetchSpeciesAudio } from "../speciesAudio";

const speciesById = new Map(ALL_SPECIES.map((s) => [s.species_id, s]));

/** 名前・状況のクイズは、正解したら、その鳥の鳴き声を再生する（#173） */
export function speaksOnCorrect(kind: QuizKind): boolean {
  return kind === "name" || kind === "situation";
}

interface Params {
  /** 問題を出している最中か */
  active: boolean;
  kind: QuizKind;
  question: QuizQuestion | undefined;
  round: QuizQuestion[];
  index: number;
  /** 音源が見つからない問題を飛ばす。呼ばれた時点の最新の状態で判断するため、毎回の描画で最新のものを渡す */
  onSkip: () => void;
}

/**
 * クイズの鳴き声（音源の取得・先読み・再生）。
 * 鳴き声のクイズ: 問題の音源を取得して自動で再生し、次の問題の音源を先読みする。
 * 写真→鳴き声: 選択肢すべての音源を取得し、1つでも見つからない問題は飛ばす。
 * 名前・状況のクイズ: 正解の鳥の音源を先読みし、正解したら再生する
 */
export function useQuizAudio({ active, kind, question, round, index, onSkip }: Params) {
  // 現在の問題の音源（undefined=取得中、null=見つからない）と、再生の状態
  const [audio, setAudio] = useState<CallAudio | null | undefined>(undefined);
  const [playing, setPlaying] = useState(false);
  const [playFailed, setPlayFailed] = useState(false);
  // 自動再生が始まった問題は、ボタンを「もう一度聞く」にする
  const [autoplayed, setAutoplayed] = useState(false);
  // 写真→鳴き声: 現在の問題の選択肢ごとの音源（undefined=取得中）と、いま再生中の選択肢
  const [choiceAudio, setChoiceAudio] = useState<Map<string, CallAudio> | undefined>(undefined);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const audioCache = useRef(new Map<string, Promise<CallAudio | null>>());
  // 正解の鳴き声の再生が、問題が変わったあとに遅れて始まらないよう、問題ごとの番号で確かめる
  const playToken = useRef(0);
  const skipRef = useRef(onSkip);
  skipRef.current = onSkip;

  const loadAudio = useCallback((id: string) => {
    let p = audioCache.current.get(id);
    if (!p) {
      p = fetchSpeciesAudio(speciesById.get(id)).catch(() => null);
      audioCache.current.set(id, p);
    }
    return p;
  }, []);

  // 鳴き声: 現在の問題の音源を取得し、次の問題の音源を先読みする（取得に時間がかかるため）
  useEffect(() => {
    if (!active || kind !== "call" || !question) return;
    let alive = true;
    setAudio(undefined);
    setPlaying(false);
    setPlayFailed(false);
    setAutoplayed(false);
    // 音源が取れたら、ボタンを押さなくても自動で再生する（#123）。
    // 開始・「次へ」のタップで解錠済みの共有<audio>を使う。再生できない環境（自動再生の制限）では、
    // 例外を投げず、案内を出してボタン再生へ戻す
    const autoPlay = async (a: CallAudio) => {
      setPlaying(true);
      try {
        await playAudio(a.src, () => {
          if (alive) setPlaying(false);
        });
        if (alive) setAutoplayed(true);
      } catch {
        if (alive) {
          setPlaying(false);
          setPlayFailed(true);
        }
      }
    };
    void loadAudio(question.answerId).then((a) => {
      if (!alive) return;
      if (a) {
        setAudio(a);
        void autoPlay(a);
      } else skipRef.current();
    });
    for (const q of round.slice(index + 1, index + 3)) void loadAudio(q.answerId);
    return () => {
      alive = false;
      stopAudio();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 問題が変わったときだけ取得する（questionはindexとroundから決まる）
  }, [active, kind, index, round, loadAudio]);

  // 名前・状況のクイズ: 正解の鳥の音源を先読みし、正解したら鳴き声を再生する（#173）。問題が変わったら、再生を止める
  useEffect(() => {
    if (!active || !speaksOnCorrect(kind) || !question) return;
    let alive = true;
    setAudio(undefined);
    setPlaying(false);
    setPlayFailed(false);
    setAutoplayed(false);
    void loadAudio(question.answerId).then((a) => {
      if (alive) setAudio(a); // 見つからなければnull（鳴き声なしで、正解の表示はそのまま）
    });
    for (const q of round.slice(index + 1, index + 3)) void loadAudio(q.answerId);
    return () => {
      alive = false;
      stopAudio();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 問題が変わったときだけ取得する（questionはindexとroundから決まる）
  }, [active, kind, index, round, loadAudio]);

  // 写真→鳴き声: 選択肢すべての音源を取得する。1つでも見つからない問題は、飛ばして別の問題にする。次の問題の分も先読みする
  useEffect(() => {
    if (!active || kind !== "photoCall" || !question) return;
    let alive = true;
    setChoiceAudio(undefined);
    setPlayingId(null);
    void Promise.all(question.choiceIds.map((id) => loadAudio(id))).then((list) => {
      if (!alive) return;
      if (list.some((a) => !a)) {
        skipRef.current();
        return;
      }
      setChoiceAudio(new Map(question.choiceIds.map((id, i) => [id, list[i] as CallAudio])));
    });
    for (const q of round.slice(index + 1, index + 2)) for (const id of q.choiceIds) void loadAudio(id);
    return () => {
      alive = false;
      stopAudio();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 問題が変わったときだけ取得する
  }, [active, kind, index, round, loadAudio]);

  // 写真→鳴き声: 選択肢の鳴き声を再生する。同時に鳴らすのは1つだけ（共有の<audio>）。もう一度押すと止める
  const playChoice = async (id: string) => {
    const a = choiceAudio?.get(id);
    if (!a) return;
    if (playingId === id) {
      stopAudio();
      setPlayingId(null);
      return;
    }
    // iOS対策: タップの同期処理内で解錠してから再生する
    unlockAudio();
    setPlayFailed(false);
    setPlayingId(id);
    try {
      await playAudio(a.src, () => setPlayingId((cur) => (cur === id ? null : cur)));
    } catch {
      setPlayingId(null);
      setPlayFailed(true);
    }
  };

  // 現在の問題の鳴き声を、ボタンで再生する・止める
  const play = async () => {
    if (!audio) return;
    if (playing) {
      stopAudio();
      setPlaying(false);
      return;
    }
    // iOS対策: タップの同期処理内で解錠してから再生する
    unlockAudio();
    setPlayFailed(false);
    setPlaying(true);
    try {
      await playAudio(audio.src, () => setPlaying(false));
    } catch {
      setPlaying(false);
      setPlayFailed(true);
    }
  };

  // 正解した鳥の鳴き声を再生する。音源が無い・再生できない環境でも、例外を投げず、クイズの進行を妨げない
  const playCorrect = async (id: string) => {
    const token = ++playToken.current;
    const a = await loadAudio(id);
    if (!a || token !== playToken.current) return;
    setPlaying(true);
    try {
      await playAudio(a.src, () => {
        if (token === playToken.current) setPlaying(false);
      });
      if (token === playToken.current) setAutoplayed(true);
    } catch {
      if (token === playToken.current) setPlaying(false); // 自動再生の制限など。ボタンで聞ける
    }
  };

  /** 新しいラウンドを始める: 前のラウンドの音源の表示を消す */
  const reset = useCallback(() => {
    setAudio(undefined);
    setChoiceAudio(undefined);
    setPlayingId(null);
  }, []);

  /** ラウンドの終了: 再生を止める */
  const halt = () => {
    stopAudio();
    setPlaying(false);
    setPlayingId(null);
  };

  /** 次の問題へ進む: 正解の鳴き声の再生が、次の問題へ遅れて始まらないようにして、再生を止める */
  const interrupt = () => {
    playToken.current++;
    stopAudio();
    setPlayingId(null);
  };

  return { audio, playing, playFailed, autoplayed, choiceAudio, playingId, play, playChoice, playCorrect, reset, halt, interrupt };
}

export type QuizAudio = ReturnType<typeof useQuizAudio>;
