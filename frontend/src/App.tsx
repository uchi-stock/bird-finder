import { lazy, Suspense, useCallback, useMemo, useState } from "react";
import { caughtCount } from "./domain/collection";
import type { BattleOpponent } from "./domain/nearbyBattle";
import { countWithoutLocation } from "./domain/sightings";
import type { Kind } from "./domain/types";
import { collectionOfKind, KindContext, KINDS, ofKind, useKindDef } from "./kinds";
import { getCoords } from "./location";
import ServiceWorkerRegistration from "./components/ServiceWorkerRegistration.jsx";
import { UpdateNotifier } from "./components/UpdateNotifier";
import { AppHeader, type Tab } from "./components/AppHeader";
import { Battle } from "./components/Battle";
import { Dex } from "./components/Dex";
import { NearbyBattleButton } from "./components/NearbyBattleButton";
import { Quiz } from "./components/Quiz";
import { StepCards } from "./components/StepCards";
import { ResultList } from "./components/ResultList";
import { useCallPlayer } from "./hooks/useCallPlayer";
import { useCollection } from "./hooks/useCollection";
import { useObservation } from "./hooks/useObservation";
import { useSharedSightings } from "./hooks/useSharedSightings";
import { useOnline } from "./hooks/useOnline";
import { SPECIES, speciesLabel } from "./options";
import { loadKind, saveKind } from "./storage";
import { buildDummyPoints } from "./domain/dummySpots";

// バトル試作用のダミー（実際の観察ではない）。決め方は固定なので、起動時に1回だけ作る
const DUMMY_POINTS = buildDummyPoints(SPECIES);

// 地図は大きいので、地図タブを開いたときに読み込む
const MapView = lazy(() => import("./components/MapView"));

interface ScreenProps {
  tab: Tab;
  setTab: (tab: Tab) => void;
  onKind: (kind: Kind) => void;
}

// 生きものの種別（鳥・昆虫）と、開いている画面を持つ。種別を切り替えたら、画面の中の状態（条件・クイズなど）は作り直す（#378）
export function App() {
  const [kind, setKind] = useState<Kind>(loadKind);
  const [tab, setTab] = useState<Tab>("search");
  const onKind = (next: Kind) => {
    saveKind(next);
    setKind(next);
  };
  return (
    <KindContext.Provider value={KINDS[kind]}>
      <ServiceWorkerRegistration swUrl={`${import.meta.env.BASE_URL}sw.js`} />
      <UpdateNotifier />
      <Screen key={kind} tab={tab} setTab={setTab} onKind={onKind} />
    </KindContext.Provider>
  );
}

// 画面（探す・図鑑・クイズ・地図）の切り替えと、状態（条件・再生・図鑑）の結線だけを持つ。画面の移動は、ヘッダーのメニューから行う
function Screen({ tab, setTab, onKind }: ScreenProps) {
  const def = useKindDef();
  // バトル中の相手。地図のダミーのピン（#221）か、「近くの鳥とバトル」（#366）から始まる
  const [battleOpp, setBattleOpp] = useState<BattleOpponent | null>(null);
  // 地図のピンの描き直しを防ぐため、同じ関数を渡し続ける
  const onDummyBattle = useCallback((speciesId: string) => setBattleOpp({ speciesId, source: "dummy" }), []);
  const { collection, sightings, mapPoints, onCatch, shareSighting } = useCollection();
  const shared = useSharedSightings(def.kind);
  const o = useObservation();
  const { now, onPlay, isActive, stop } = useCallPlayer();
  const online = useOnline();
  // 地図には、選んでいる種別の記録だけを出す。描き直し（表示範囲の合わせ直し）を防ぐため、記録が変わるまで、同じ配列を渡す
  const points = useMemo(() => ofKind(mapPoints, def.kind), [mapPoints, def.kind]);

  // 画面（バトル・図鑑・クイズ・地図・探す）を、上から順に決める
  const renderMain = () => {
    if (battleOpp) return <Battle opponent={battleOpp} collection={collection} onBack={() => setBattleOpp(null)} />;
    if (tab === "dex") return <Dex collection={collection} now={now} onPlay={onPlay} onStop={stop} isActive={isActive} />;
    if (tab === "quiz") return <Quiz collection={collection} onCatch={onCatch} onShare={shareSighting} />;
    if (tab === "map") {
      return (
        <>
          {def.hasBattle && <NearbyBattleButton own={points} dummies={DUMMY_POINTS} onBattle={setBattleOpp} />}
          <Suspense fallback={<p className="hint">地図を読み込み中…</p>}>
            <MapView points={points} speciesLabel={speciesLabel} withoutLocation={countWithoutLocation(ofKind(sightings, def.kind))} locate={getCoords} shared={shared} dummy={def.hasBattle ? DUMMY_POINTS : undefined} onBattle={def.hasBattle ? onDummyBattle : undefined} />
          </Suspense>
        </>
      );
    }
    return (
      <>
        <StepCards o={o} />
        <ResultList results={o.results} inputForResults={o.inputForResults} flying={o.flying} reset={o.reset} now={now} onPlay={onPlay} onStop={stop} isActive={isActive} collection={collection} onCatch={onCatch} onShare={shareSighting} />
      </>
    );
  };

  return (
    <main className={tab === "dex" || tab === "quiz" || battleOpp ? "app" : "app fit"}>
      <AppHeader tab={tab} onTab={(t) => { setBattleOpp(null); setTab(t); }} onKind={onKind} caught={caughtCount(collectionOfKind(collection, def.kind))} total={def.species.length} />
      {!online && (
        <p className="offline-note" role="status">
          オフラインです。{def.noun}の判定は使えます。写真・鳴き声・地図は表示できないことがあります。
        </p>
      )}
      {renderMain()}
    </main>
  );
}
