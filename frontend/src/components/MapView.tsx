import { useEffect, useRef, useState } from "react";
import { AUTH_FAILURE_EVENT, GoogleMapsUnavailable, loadGoogleMaps, type GoogleMaps } from "../googleMaps";
import type { MapPoint } from "../domain/sightings";
import type { LatLon } from "../domain/privacy";
import type { Bounds } from "../domain/shared";
import type { DummyPoint } from "../domain/dummySpots";
import { useKindDef } from "../kinds";

interface Props {
  points: MapPoint[];
  /** 種IDから、表示名と絵文字を引く */
  speciesLabel: (id: string) => { name: string; emoji: string };
  /** 位置の無い記録の件数（地図に出せない旨の案内に使う） */
  withoutLocation: number;
  /** 現在地を取得する（失敗時はrejectする） */
  locate: () => Promise<LatLon>;
  /** みんなの観察（共有された記録）。省略すると、自分の記録だけを出す */
  shared?: { points: MapPoint[]; message: string; loading: boolean; load: (bounds: Bounds) => void };
  /** バトル試作用のダミー（実際の観察ではない）。指定すると、「みんなの観察」に、「ダミー」の札つきで混ぜて出す */
  dummy?: DummyPoint[];
  /** ダミーのピンの「バトルする」を押したときに呼ぶ（種ID）。省略すると、ボタンを出さない */
  onBattle?: (speciesId: string) => void;
}

// みんなの観察を取得できる縮尺（これより広いと、区画が多すぎて取得しない）。切り替えたとき、これより広ければ寄せる
const SHARED_MIN_ZOOM = 12;
const DEFAULT_CENTER = { lat: 35.65, lng: 139.54 }; // 多摩川中流域
// AdvancedMarkerElementは、地図IDが要る。DEMO_MAP_IDは、Googleが用意した、試験用の地図ID（課金は変わらない）
const MAP_ID = "DEMO_MAP_ID";

type Marker = google.maps.marker.AdvancedMarkerElement;

/** ピンの見た目（絵文字の丸。件数があれば、右上に件数）。クラス名は、CSS（.bird-pin）で装飾する */
function pinElement(className: string, emoji: string, badge?: { className: string; text: string }): HTMLElement {
  const el = document.createElement("div");
  el.className = className;
  const e = document.createElement("span");
  e.className = "pin-emoji";
  e.textContent = emoji;
  el.append(e);
  if (badge) {
    const b = document.createElement("b");
    b.className = badge.className;
    b.textContent = badge.text;
    el.append(b);
  }
  return el;
}

function popupContent(name: string, p: MapPoint): HTMLElement {
  const el = document.createElement("div");
  el.className = "map-popup";
  const strong = document.createElement("strong");
  strong.className = "map-popup-name";
  strong.textContent = name;
  const info = document.createElement("div");
  info.textContent = `${p.date}・${p.count}件（約1kmの範囲）`;
  el.append(strong, info);
  return el;
}

/** ダミーのポップアップ。ダミーである旨・地点・いる可能性と、「バトルする」 */
function dummyPopupContent(name: string, p: DummyPoint, onBattle?: (speciesId: string) => void): HTMLElement {
  const el = document.createElement("div");
  el.className = "map-popup";
  const strong = document.createElement("strong");
  strong.className = "map-popup-name";
  strong.textContent = `（ダミー）${name}`;
  const warn = document.createElement("div");
  warn.textContent = "ダミーデータ（実際の観察ではありません）";
  const info = document.createElement("div");
  info.textContent = `${p.spotLabel}・いる可能性: ${p.likelihood}`;
  el.append(strong, warn, info);
  if (onBattle) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "popup-battle";
    btn.textContent = "バトルする";
    btn.addEventListener("click", () => onBattle(p.speciesId));
    el.append(btn);
  }
  return el;
}

/** 指定した点がすべて見える範囲へ寄せる。1点なら、その点へ。寄せすぎないよう、拡大の上限を超えたら戻す */
function fitPoints(gm: GoogleMaps, map: google.maps.Map, pts: { lat: number; lon: number }[], maxZoom: number): void {
  if (pts.length === 0) return;
  if (pts.length === 1) {
    map.setCenter({ lat: pts[0].lat, lng: pts[0].lon });
    map.setZoom(maxZoom);
    return;
  }
  const bounds = new gm.LatLngBounds();
  for (const p of pts) bounds.extend({ lat: p.lat, lng: p.lon });
  map.fitBounds(bounds, 40);
  gm.event.addListenerOnce(map, "idle", () => {
    if ((map.getZoom() ?? 0) > maxZoom) map.setZoom(maxZoom);
  });
}

function clearMarkers(list: Marker[]): void {
  for (const m of list) m.map = null;
  list.length = 0;
}

/** 読み込めなかった理由の案内（画面の注記） */
function unavailableMessage(e: unknown): string {
  if (e instanceof GoogleMapsUnavailable && e.reason === "no-key") return "Google マップの API キーが設定されていないため、地図を表示できません。";
  return "Google マップを読み込めませんでした。通信の状況を確かめて、もう一度開いてください。";
}

type Mode = "mine" | "all";
type Shared = NonNullable<Props["shared"]>;

/** 「自分の記録」と「みんなの観察」の切り替え */
function ModeSwitch({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) {
  return (
    <div className="map-mode" role="group" aria-label="表示する記録">
      <button type="button" className={mode === "mine" ? "on" : ""} aria-pressed={mode === "mine"} onClick={() => onChange("mine")}>
        自分の記録
      </button>
      <button type="button" className={mode === "all" ? "on" : ""} aria-pressed={mode === "all"} onClick={() => onChange("all")}>
        みんなの観察
      </button>
    </div>
  );
}

/** 「みんなの観察」の取得中・失敗の案内と、ダミーの注記。同じ枠に並べて出す（重ならない） */
function SharedNote({ shared, hasDummy }: { shared: Shared; hasDummy: boolean }) {
  const status = shared.loading ? "みんなの観察を取得しています…" : shared.message;
  if (!status && !hasDummy) return null;
  return (
    <p className={hasDummy ? "map-note dummy-note" : "map-note"} role="status">
      {status}
      {hasDummy && <>{status ? " " : ""}「ダミー」の札つきのピンは、実際の観察ではありません（バトルの試作用）。</>}
    </p>
  );
}

interface NotesProps {
  mapError: string;
  mode: Mode;
  shared?: Shared;
  hasDummy: boolean;
  pointCount: number;
  withoutLocation: number;
  msg: string;
}

/** 地図の上に出す案内（読み込みの失敗・取得中・記録が無い・位置が取れなかった・現在地の失敗）。出す順番は、この並び */
function MapNotes({ mapError, mode, shared, hasDummy, pointCount, withoutLocation, msg }: NotesProps) {
  const { words } = useKindDef();
  return (
    <>
      {mapError && (
        <p className="map-note" role="status">
          {mapError}
        </p>
      )}
      {!mapError && mode === "all" && shared && <SharedNote shared={shared} hasDummy={hasDummy} />}
      {!mapError && mode === "mine" && pointCount === 0 && (
        <p className="map-note" role="status">
          見つけた場所つきの記録がありません。{words.mapEmpty}
        </p>
      )}
      {withoutLocation > 0 && <p className="map-note small">位置が取れなかった記録が{withoutLocation}件あります（地図には出ません）。</p>}
      {msg && <p className="map-note small">{msg}</p>}
    </>
  );
}

/** 地図に、見つけた鳥をプロットする。位置はぼかし済みの点だけを受け取る（正確な位置は渡さない） */
export default function MapView({ points, speciesLabel, withoutLocation, locate, shared, dummy, onBattle }: Props) {
  const elRef = useRef<HTMLDivElement>(null);
  const [gm, setGm] = useState<GoogleMaps | null>(null);
  const [map, setMap] = useState<google.maps.Map | null>(null);
  const infoRef = useRef<google.maps.InfoWindow | null>(null);
  const mineRef = useRef<Marker[]>([]);
  const sharedRef = useRef<Marker[]>([]);
  const dummyRef = useRef<Marker[]>([]);
  const meRef = useRef<Marker | null>(null);
  const [mode, setMode] = useState<Mode>("mine");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [mapError, setMapError] = useState("");

  // Google Mapsを読み込む。キーが無い・読み込めない・認証に失敗したときは、案内を出す（アプリ全体は壊さない）
  useEffect(() => {
    let cancelled = false;
    loadGoogleMaps().then(
      (maps) => {
        if (!cancelled) setGm(maps);
      },
      (e: unknown) => {
        if (!cancelled) setMapError(unavailableMessage(e));
      },
    );
    const onAuthFailure = () => setMapError("Google マップの API キーが使えません（キーの制限・無効など）。設定を確かめてください。");
    globalThis.addEventListener(AUTH_FAILURE_EVENT, onAuthFailure);
    return () => {
      cancelled = true;
      globalThis.removeEventListener(AUTH_FAILURE_EVENT, onAuthFailure);
    };
  }, []);

  // 地図を作る
  useEffect(() => {
    if (!gm || !elRef.current) return;
    const m = new gm.Map(elRef.current, {
      center: DEFAULT_CENTER,
      zoom: 11,
      mapId: MAP_ID,
      disableDefaultUI: true,
      gestureHandling: "greedy",
      clickableIcons: false,
    });
    infoRef.current = new gm.InfoWindow();
    setMap(m);
    const mine = mineRef.current;
    const sharedPins = sharedRef.current;
    const dummyPins = dummyRef.current;
    return () => {
      infoRef.current?.close();
      clearMarkers(mine);
      clearMarkers(sharedPins);
      clearMarkers(dummyPins);
      if (meRef.current) meRef.current.map = null;
      meRef.current = null;
      setMap(null);
    };
  }, [gm]);

  /** ピンを置く。タップすると、ポップアップを開く */
  const place = (list: Marker[], position: { lat: number; lon: number }, content: HTMLElement, title: string, popup: HTMLElement) => {
    if (!gm || !map) return;
    const marker = new gm.marker.AdvancedMarkerElement({ map, position: { lat: position.lat, lng: position.lon }, content, title });
    marker.addListener("click", () => {
      infoRef.current?.setContent(popup);
      infoRef.current?.open({ map, anchor: marker });
    });
    list.push(marker);
  };

  const drawPins = (list: Marker[], pts: MapPoint[], className: string) => {
    for (const p of pts) {
      const { name, emoji } = speciesLabel(p.speciesId);
      place(list, p, pinElement(className, emoji, p.count > 1 ? { className: "pin-count", text: String(p.count) } : undefined), name, popupContent(name, p));
    }
  };

  // 自分の記録
  useEffect(() => {
    if (!gm || !map) return;
    clearMarkers(mineRef.current);
    if (mode !== "mine") return;
    drawPins(mineRef.current, points, "bird-pin");
    fitPoints(gm, map, points, 14);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 描く内容は、点・種の表示名・モードで決まる
  }, [gm, map, points, speciesLabel, mode]);

  // みんなの観察: 表示範囲が変わるたびに、その範囲の記録を取得する（動かしている間は待つ）
  const loadShared = shared?.load;
  useEffect(() => {
    if (!map || mode !== "all" || !loadShared) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const request = () => {
      const b = map.getBounds()?.toJSON(); // 地図が落ち着く（最初のidle）まで、表示範囲は、まだ無い
      if (b) loadShared({ south: b.south, west: b.west, north: b.north, east: b.east });
    };
    const onIdle = () => {
      clearTimeout(timer);
      timer = setTimeout(request, 500);
    };
    request();
    if ((map.getZoom() ?? 0) < SHARED_MIN_ZOOM) map.setZoom(SHARED_MIN_ZOOM); // 寄せた後のidleで、あらためて取得する
    const listener = map.addListener("idle", onIdle);
    return () => {
      clearTimeout(timer);
      listener.remove();
    };
  }, [map, mode, loadShared]);

  const sharedPoints = shared?.points;
  useEffect(() => {
    if (!gm || !map) return;
    clearMarkers(sharedRef.current);
    if (mode === "all" && sharedPoints) drawPins(sharedRef.current, sharedPoints, "bird-pin shared");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 描く内容は、共有の点・種の表示名・モードで決まる
  }, [gm, map, sharedPoints, speciesLabel, mode]);

  // ダミー: 「みんなの観察」に、本物の記録と別のレイヤーで混ぜる（札・破線の枠で区別する）。本物の記録の取得・表示には影響しない
  useEffect(() => {
    if (!gm || !map) return;
    clearMarkers(dummyRef.current);
    if (mode !== "all" || !dummy) return;
    for (const p of dummy) {
      const { name, emoji } = speciesLabel(p.speciesId);
      place(dummyRef.current, p, pinElement("bird-pin dummy", emoji, { className: "pin-dummy", text: "ダミー" }), `（ダミー）${name}`, dummyPopupContent(name, p, onBattle));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 描く内容は、ダミー・種の表示名・モード・バトルの入口で決まる
  }, [gm, map, dummy, speciesLabel, mode, onBattle]);

  const goToMe = async () => {
    setBusy(true);
    setMsg("");
    try {
      const me = await locate();
      if (!gm || !map) return;
      if (meRef.current) meRef.current.map = null;
      const dot = document.createElement("div");
      dot.className = "map-me";
      meRef.current = new gm.marker.AdvancedMarkerElement({ map, position: { lat: me.lat, lng: me.lon }, content: dot, title: "現在地" });
      map.setCenter({ lat: me.lat, lng: me.lon });
      map.setZoom(14);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "現在地を取得できませんでした");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="map-wrap">
      <div className="map-canvas" ref={elRef} data-testid="map-canvas" />
      {shared && <ModeSwitch mode={mode} onChange={setMode} />}
      <button type="button" className="map-locate" onClick={goToMe} disabled={busy || !map}>
        <span className="emoji" aria-hidden="true">
          📍
        </span>
        {busy ? "取得中…" : "現在地へ"}
      </button>
      <MapNotes mapError={mapError} mode={mode} shared={shared} hasDummy={Boolean(dummy?.length)} pointCount={points.length} withoutLocation={withoutLocation} msg={msg} />
      <p className="map-credit">周辺環境の判定: © OpenStreetMap contributors</p>
    </div>
  );
}
