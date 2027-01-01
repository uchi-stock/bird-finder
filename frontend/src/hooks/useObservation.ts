import { useEffect, useMemo, useRef, useState } from "react";
import { allowedBehaviors, allowedPlaces, appearanceKnown, behaviorsAfterPlaceChange, impliedBehaviors } from "../domain/choices";
import { hasAnyInput, identify, pickTop } from "../domain/scoring";
import { timeSlotFromHour } from "../domain/time";
import type { Behavior, Color, Habitat, Observation, Place, TimeSlot } from "../domain/types";
import { detectHabitats } from "../location";
import { useKindDef } from "../kinds";
import { isOnlineNow } from "./useOnline";

/** 条件の入力一式と、前の回答による絞り込み（選べなくなった選択の自動解除）、候補の計算 */
export function useObservation() {
  const def = useKindDef();
  const [sizeLevel, setSizeLevel] = useState<number | undefined>();
  const [colors, setColors] = useState<Color[]>([]);
  const [behaviors, setBehaviors] = useState<Behavior[]>([]);
  const [place, setPlace] = useState<Place | undefined>();
  const [habitats, setHabitats] = useState<Habitat[]>([]);
  const [locMsg, setLocMsg] = useState("");
  const [locBusy, setLocBusy] = useState(false);
  // アプリを開いたときの自動の現在地取得で、環境を判定できた（カードを、環境と時間帯の次から始めるため）
  const [autoLocated, setAutoLocated] = useState(false);
  const [time, setTime] = useState<TimeSlot | undefined>(() => timeSlotFromHour(new Date().getHours()));
  const [voice, setVoice] = useState("");
  const [noVoice, setNoVoice] = useState(false);

  // 見えない（声だけ）なら、行動（2）・大きさ（4）・羽の色（5）は回答不要なので、カード自体を出さない。
  // 行動は、場所から「鳴く」が決まる（判定には、その行動を使う）
  const seen = appearanceKnown(place);
  const visibleSteps = def.steps.filter((step) => seen || (step !== 2 && step !== 4 && step !== 5));
  const showBehavior = visibleSteps.includes(2);
  // 行動を手がかりにしない種別（昆虫）は、場所から決まる行動も、判定に使わない
  const usesBehavior = def.steps.includes(2);
  const showVoice = visibleSteps.includes(3);
  const showSize = visibleSteps.includes(4);
  const showColor = visibleSteps.includes(5);

  const month = new Date().getMonth() + 1;
  const hiddenBehaviors = useMemo(() => (usesBehavior ? impliedBehaviors(place) : []), [usesBehavior, place]);
  const obs: Observation = useMemo(
    () => ({
      sizeLevel: showSize ? sizeLevel : undefined,
      colors: showColor ? colors : [],
      behaviors: showBehavior ? behaviors : hiddenBehaviors,
      place,
      // 検索は、いま見えている・聞こえている状況をもとにする。季節は、常に今の月から判定に使う
      month,
      time,
      habitats,
      onomatopoeia: showVoice ? voice : "",
      noVoice: showVoice ? noVoice : false,
    }),
    [sizeLevel, colors, behaviors, place, month, time, habitats, voice, noVoice, showSize, showColor, showBehavior, showVoice, hiddenBehaviors],
  );
  const results = useMemo(() => pickTop(identify(obs, def.species)), [obs, def]);
  // 日付だけでは「何か入力した」とみなさない（初期値が入っているため）
  const inputForResults = hasAnyInput({ ...obs, month: undefined });

  const locate = async (auto = false) => {
    if (!isOnlineNow()) {
      // 環境の判定は地図サービスへの問い合わせが要るため、通信を試みずに、手動で選ぶよう案内する
      setLocMsg("オフラインのため、周辺の環境を判定できません。手動で選んでください。");
      return;
    }
    setLocBusy(true);
    setLocMsg(auto ? "現在地を確認しています…" : "");
    try {
      const found = await detectHabitats();
      setHabitats(found);
      if (auto && found.length > 0) setAutoLocated(true);
      // 判定できたときの案内は出さない（ⓘのモーダルに載せた）。判定できなかったときだけ、次の行動を案内する
      setLocMsg(found.length > 0 ? "" : "周辺の環境を判定できませんでした。手動で選んでください。");
    } catch (e) {
      setLocMsg(e instanceof Error ? e.message : "現在地を取得できませんでした");
    } finally {
      setLocBusy(false);
    }
  };

  // アプリを開いた時点で現在地を取得し、周辺環境の初期値にする（StrictModeでの二重実行を防ぐ）
  const autoLocateStarted = useRef(false);
  useEffect(() => {
    if (autoLocateStarted.current) return;
    autoLocateStarted.current = true;
    void locate(true);
  }, []);

  const selectPlace = (p: Place | undefined) => {
    // 場所から決まる行動（空なら飛ぶ）は自動で選び、場所を変えたら自動で入った行動は外す
    setBehaviors((prev) => behaviorsAfterPlaceChange(place, p, prev));
    setPlace(p);
  };

  // 環境・場所の変更で不可能になった選択を自動で解除する（同じような質問を繰り返さない）
  useEffect(() => {
    if (place !== undefined && !allowedPlaces(habitats).includes(place)) setPlace(undefined);
  }, [habitats, place]);
  useEffect(() => {
    const ok = allowedBehaviors(place, habitats);
    setBehaviors((prev) => (prev.every((b) => ok.includes(b)) ? prev : prev.filter((b) => ok.includes(b))));
  }, [habitats, place]);

  // 見えない（声だけ）にしたら、入力済みの大きさ・羽の色は消す（カードを出さず、判定にも使わない）
  useEffect(() => {
    if (!seen) {
      setSizeLevel(undefined);
      setColors([]);
    }
  }, [seen]);

  const stepDone = [habitats.length > 0, place !== undefined, behaviors.length > 0, voice !== "" || noVoice, sizeLevel !== undefined, colors.length > 0, time !== undefined];
  // 飛んでいる状況（行動に「飛ぶ」、または場所が空）なら飛翔の画像を表示する
  const flying = (showBehavior && behaviors.includes("flying")) || place === "sky";

  const reset = () => {
    setSizeLevel(undefined);
    setColors([]);
    setBehaviors([]);
    setPlace(undefined);
    setTime(timeSlotFromHour(new Date().getHours()));
    setVoice("");
    setNoVoice(false);
  };

  return {
    sizeLevel, setSizeLevel, colors, setColors, behaviors, setBehaviors, place, selectPlace,
    habitats, setHabitats, time, setTime, voice, setVoice, noVoice, setNoVoice,
    locMsg, locBusy, locate, autoLocated, seen, visibleSteps, results, inputForResults, stepDone, flying, reset,
  };
}

export type ObservationState = ReturnType<typeof useObservation>;
