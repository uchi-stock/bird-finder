import crypto from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { CERTS_URL, InvalidTokenError, createIdTokenVerifier } from "./googleIdToken";
import { CLIENT_ID, NOW, claims, jwksResponse, makeKey, signToken } from "./googleIdToken.testKeys";

const key = makeKey("k1");

function make({ keys = [key], clientId = CLIENT_ID, now = () => NOW, maxAge } = {}) {
  const fetchImpl = vi.fn(async () => jwksResponse(keys, maxAge));
  return { fetchImpl, verify: createIdTokenVerifier({ clientId, fetchImpl, now }) };
}

describe("GoogleのIDトークンの検証", () => {
  it("有効なトークンは受け入れ、subだけを返す（メール・名前は返さない）", async () => {
    const { verify, fetchImpl } = make();
    await expect(verify(signToken(key, claims()))).resolves.toEqual({ sub: "1234567890" });
    expect(fetchImpl).toHaveBeenCalledWith(CERTS_URL);
  });

  it("issは、httpsの付かない形も受け入れる", async () => {
    const { verify } = make();
    await expect(verify(signToken(key, claims({ iss: "accounts.google.com" })))).resolves.toBeTruthy();
  });

  it.each([
    ["期限切れ", { exp: NOW / 1000 - 1 }],
    ["期限がちょうど今", { exp: NOW / 1000 }],
    ["期限が無い", { exp: undefined }],
    ["期限が文字列", { exp: "9999999999" }],
    ["aud違い", { aud: "other-client" }],
    ["audが配列", { aud: [CLIENT_ID] }],
    ["iss違い", { iss: "https://evil.example.com" }],
    ["subが無い", { sub: undefined }],
    ["subが空", { sub: "" }],
    ["subが数値", { sub: 123 }],
  ])("%sは拒否する", async (_name, override) => {
    const { verify } = make();
    await expect(verify(signToken(key, claims(override)))).rejects.toBeInstanceOf(InvalidTokenError);
  });

  it("別の鍵で署名したトークン（署名不正）は拒否する", async () => {
    const { verify } = make();
    await expect(verify(signToken(makeKey("k1"), claims()))).rejects.toBeInstanceOf(InvalidTokenError);
  });

  it("中身を書き換えたトークンは拒否する", async () => {
    const { verify } = make();
    const [h, , s] = signToken(key, claims()).split(".");
    const forged = Buffer.from(JSON.stringify(claims({ sub: "999" }))).toString("base64url");
    await expect(verify(`${h}.${forged}.${s}`)).rejects.toBeInstanceOf(InvalidTokenError);
  });

  it.each([
    ["algがnone", { alg: "none" }],
    ["algがHS256", { alg: "HS256" }],
    ["kidが無い", { kid: undefined }],
    ["kidが公開鍵の一覧に無い", { kid: "unknown" }],
  ])("%sは拒否する", async (_name, header) => {
    const { verify } = make();
    await expect(verify(signToken(key, claims(), header))).rejects.toBeInstanceOf(InvalidTokenError);
  });

  const b64 = (s) => Buffer.from(s).toString("base64url");
  it.each([
    ["文字列でない", 123],
    ["空", ""],
    ["区切りが足りない", "a.b"],
    ["区切りが多い", "a.b.c.d"],
    ["base64urlでない", "a+.b=.c/"],
    ["JSONでない", `${b64("{")}.${b64("x")}.sig`],
    ["JSONがオブジェクトでない", `${b64("1")}.${b64("null")}.sig`],
    ["長すぎる", "a".repeat(5000)],
  ])("形の違う値（%s）は、公開鍵を取りに行かず、拒否する", async (_name, token) => {
    const { verify, fetchImpl } = make();
    await expect(verify(token)).rejects.toBeInstanceOf(InvalidTokenError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("クライアントIDが空なら、有効なトークンでも拒否し、公開鍵を取りに行かない", async () => {
    const { verify, fetchImpl } = make({ clientId: "" });
    await expect(verify(signToken(key, claims({ aud: "" })))).rejects.toBeInstanceOf(InvalidTokenError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("公開鍵は、メモリに保持し、有効期間（max-age）が過ぎたら取り直す", async () => {
    let t = NOW;
    const { verify, fetchImpl } = make({ now: () => t, maxAge: 600 });
    const token = signToken(key, claims({ exp: NOW / 1000 + 3600 }));
    await verify(token);
    await verify(token);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    t = NOW + 600_000;
    await verify(token);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("知らないkidでは取り直すが、短い間隔では繰り返さない", async () => {
    let t = NOW;
    const keys = [key];
    const { verify, fetchImpl } = make({ keys, now: () => t });
    await verify(signToken(key, claims()));
    const next = makeKey("k2");
    keys.push(next); // Google側の鍵の入れ替え
    await expect(verify(signToken(next, claims()))).rejects.toBeInstanceOf(InvalidTokenError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    t = NOW + 60_000;
    await expect(verify(signToken(next, claims()))).resolves.toBeTruthy();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["通信の失敗", async () => Promise.reject(new Error("network"))],
    ["200以外", async () => ({ ok: false, status: 503 })],
  ])("公開鍵を取れない（%s）ときは、トークンの不正とは区別して、失敗させる", async (_name, fetchImpl) => {
    const verify = createIdTokenVerifier({ clientId: CLIENT_ID, fetchImpl, now: () => NOW });
    const error = await verify(signToken(key, claims())).catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(InvalidTokenError);
  });
});
