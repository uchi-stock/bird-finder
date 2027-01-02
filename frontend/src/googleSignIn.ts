// Google Identity Services（ログインのボタンとIDトークン）の読み込み（#372）。
// 利用者が「ログイン」を押すまで、Googleのスクリプトは読み込まない。
// window.google.accounts.idがすでにあれば（テスト・E2Eの偽物）、読み込まず、それを使う。
import { GOOGLE_CLIENT_ID } from "./config";

const SCRIPT_URL = "https://accounts.google.com/gsi/client";

export interface GoogleId {
  initialize(options: { client_id: string; callback: (response: { credential?: string }) => void }): void;
  renderButton(parent: HTMLElement, options: Record<string, string>): void;
  disableAutoSelect?(): void;
}

// googleという名前は、地図の型定義（google.maps）と共有のため、ここでは必要な形だけを読む
type GlobalWithGoogle = { google?: { accounts?: { id?: Partial<GoogleId> } }; __birdFinderGoogleClientId?: unknown };
const g = () => globalThis as unknown as GlobalWithGoogle;

/** 使えるクライアントID。空なら、ログインを出さない。テスト・E2Eは、グローバル変数で差し替える */
export function googleClientId(): string {
  const override = g().__birdFinderGoogleClientId;
  return typeof override === "string" ? override : GOOGLE_CLIENT_ID;
}

/** 必要な機能がそろっているときだけ返す（端末やブラウザによって、使えないことがある） */
function availableId(): GoogleId | null {
  const id = g().google?.accounts?.id;
  return typeof id?.initialize === "function" && typeof id.renderButton === "function" ? (id as GoogleId) : null;
}

// 読み込み中のスクリプト。メニューを開き直しても、二重に追加しないために持つ
let loading: Promise<GoogleId> | null = null;

export function loadGoogleId(): Promise<GoogleId> {
  const existing = availableId();
  if (existing) return Promise.resolve(existing);
  loading ??= addScript().catch((e) => {
    loading = null; // 次に押したとき、読み込みをやり直せるようにする
    throw e;
  });
  return loading;
}

function addScript(): Promise<GoogleId> {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.async = true;
    script.src = SCRIPT_URL;
    script.onload = () => {
      const id = availableId();
      if (id) resolve(id);
      else reject(new Error("この端末では、Googleのログインを使えません"));
    };
    script.onerror = () => {
      script.remove();
      reject(new Error("Googleのログインを読み込めませんでした"));
    };
    document.head.append(script);
  });
}

/** Googleの公式のログインボタンを、parentの中に出す。IDトークンは、onCredentialへ渡すだけで、保持しない */
export function showSignInButton(id: GoogleId, parent: HTMLElement, clientId: string, onCredential: (idToken: string | undefined) => void): void {
  id.initialize({ client_id: clientId, callback: (response) => onCredential(response.credential) });
  parent.replaceChildren();
  id.renderButton(parent, { type: "standard", theme: "outline", size: "large", text: "signin_with", locale: "ja" });
}

/** ログアウトのあと、Googleが自動で選び直さないようにする */
export function disableAutoSelect(): void {
  availableId()?.disableAutoSelect?.();
}
