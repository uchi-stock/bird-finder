// Google Maps JavaScript APIの読み込み（#257）。
// APIキーは、ビルド時に、環境変数VITE_GOOGLE_MAPS_API_KEYで渡す（GitHubのSecret GOOGLE_MAPS_API_KEYから、cd.ymlで注入する）。
// キーはブラウザに出る前提のため、Google Cloud側で、HTTPリファラー制限（公開URL）と、使うAPIの制限（Maps JavaScript APIのみ）を設定する。
// window.google.mapsがすでにあれば（テスト・E2Eの偽のGoogleマップ。e2e/fakeGoogleMaps.js）、スクリプトを読み込まず、それを使う。

export type GoogleMaps = typeof google.maps;

/** 地図を表示できない理由。画面の案内に使う */
export class GoogleMapsUnavailable extends Error {
  constructor(
    readonly reason: "no-key" | "load-failed" | "auth-failed",
    message: string,
  ) {
    super(message);
  }
}

const API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
const CALLBACK = "__birdFinderGoogleMapsReady";

type GlobalWithMaps = typeof globalThis & { google?: { maps?: GoogleMaps }; gm_authFailure?: () => void } & Record<string, unknown>;
const g = (): GlobalWithMaps => globalThis as GlobalWithMaps;

let loading: Promise<GoogleMaps> | null = null;

/** 認証の失敗（キーの制限・無効など）を、画面へ知らせる。Googleは、gm_authFailureを呼ぶ */
export const AUTH_FAILURE_EVENT = "google-maps-auth-failure";

function prepare(maps: GoogleMaps): Promise<GoogleMaps> {
  return Promise.all([maps.importLibrary("maps"), maps.importLibrary("marker")]).then(() => maps);
}

/** Google Mapsを読み込んで返す。キーが無い・読み込めない場合は、GoogleMapsUnavailableで失敗する */
export function loadGoogleMaps(): Promise<GoogleMaps> {
  const existing = g().google?.maps;
  if (existing) return prepare(existing);
  if (!API_KEY) return Promise.reject(new GoogleMapsUnavailable("no-key", "Google マップの API キーが設定されていません"));
  if (loading) return loading;
  loading = new Promise<GoogleMaps>((resolve, reject) => {
    g().gm_authFailure = () => globalThis.dispatchEvent(new Event(AUTH_FAILURE_EVENT));
    g()[CALLBACK] = () => {
      const maps = g().google?.maps;
      if (maps) resolve(maps);
      else reject(new GoogleMapsUnavailable("load-failed", "Google マップを読み込めませんでした"));
    };
    const s = document.createElement("script");
    s.async = true;
    s.src =
      "https://maps.googleapis.com/maps/api/js" +
      `?key=${encodeURIComponent(API_KEY)}&v=weekly&loading=async&language=ja&region=JP&callback=${CALLBACK}`;
    s.onerror = () => {
      loading = null; // 次に開いたとき、読み込みをやり直せるようにする（オフラインから戻ったとき等）
      reject(new GoogleMapsUnavailable("load-failed", "Google マップを読み込めませんでした"));
    };
    document.head.append(s);
  }).then(prepare);
  return loading;
}
