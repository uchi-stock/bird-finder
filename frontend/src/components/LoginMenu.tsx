import { useEffect, useRef, useState } from "react";
import { verifyLogin } from "../api";
import { disableAutoSelect, googleClientId, loadGoogleId, showSignInButton } from "../googleSignIn";
import { loadSignedIn, saveSignedIn } from "../storage";

/** メニューの「ログイン」「ログアウト」（任意ログイン。#372）。クライアントIDが空なら、何も出さない */
export function LoginMenu() {
  const clientId = googleClientId();
  return clientId ? <LoginSection clientId={clientId} /> : null;
}

const messageOf = (e: unknown) => (e instanceof Error ? e.message : "ログインできませんでした");

function LoginSection({ clientId }: { clientId: string }) {
  const [signedIn, setSignedIn] = useState(loadSignedIn);
  // 「ログイン」を押して、Googleのボタンを出している
  const [choosing, setChoosing] = useState(false);
  const [msg, setMsg] = useState("");
  const slot = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!choosing) return;
    let active = true;
    const fail = (e: unknown) => {
      setChoosing(false);
      setMsg(messageOf(e));
    };
    const onCredential = async (idToken: string | undefined) => {
      try {
        if (!idToken) throw new Error("ログインできませんでした");
        await verifyLogin(idToken);
        saveSignedIn(true);
        setSignedIn(true);
        setChoosing(false);
        setMsg("ログインしました");
      } catch (e) {
        fail(e);
      }
    };
    loadGoogleId().then(
      (id) => {
        if (active && slot.current) showSignInButton(id, slot.current, clientId, onCredential);
      },
      (e) => {
        if (active) fail(e);
      },
    );
    return () => {
      active = false;
    };
  }, [choosing, clientId]);

  const start = () => {
    setMsg("");
    setChoosing(true);
  };
  const logout = () => {
    disableAutoSelect();
    saveSignedIn(false);
    setSignedIn(false);
    setMsg("ログアウトしました");
  };

  const renderControl = () => {
    if (signedIn) {
      return (
        <>
          <p className="hint">ログイン中です</p>
          <button type="button" className="menu-item" onClick={logout}>
            ログアウト
          </button>
        </>
      );
    }
    if (choosing) return <div ref={slot} className="login-google" />;
    return (
      <button type="button" className="menu-item" onClick={start}>
        ログイン
      </button>
    );
  };

  return (
    <section className="login">
      {renderControl()}
      <p className="hint">ログインは任意です。しなくても、すべての機能を使えます。名前やメールアドレスは、保存しません。</p>
      {msg && (
        <p className="hint" role="status">
          {msg}
        </p>
      )}
    </section>
  );
}
