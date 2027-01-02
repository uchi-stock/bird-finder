import { afterEach, describe, expect, it, vi } from "vitest";
import { createHandler } from "./getMe";
import { CLIENT_ID, NOW, claims, jwksResponse, makeKey, signToken } from "../shared/googleIdToken.testKeys";

const ORIGIN = "https://uchi-stock.github.io";
const ENV = { ALLOWED_ORIGIN: ORIGIN, GOOGLE_CLIENT_ID: CLIENT_ID };
const key = makeKey("k1");

const make = ({ env = ENV, fetchImpl = async () => jwksResponse([key]) } = {}) => createHandler({ env, fetchImpl, now: () => NOW });
const request = (authorization) => ({ headers: authorization === undefined ? {} : { authorization } });

/** コンソールへの出力を、すべて集める */
function captureLogs() {
  const lines = [];
  for (const level of ["log", "info", "warn", "error", "debug"]) {
    vi.spyOn(console, level).mockImplementation((...args) => lines.push(args.map(String).join(" ")));
  }
  return lines;
}

afterEach(() => vi.restoreAllMocks());

describe("GET /me", () => {
  it("有効なトークンなら、ログイン済みだけを返し、識別子・メール・名前を返さない", async () => {
    const res = await make()(request(`Bearer ${signToken(key, claims())}`));
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ loggedIn: true });
    expect(res.headers["Access-Control-Allow-Origin"]).toBe(ORIGIN);
    expect(res.headers["Cache-Control"]).toBe("no-store");
  });

  it.each([
    ["ヘッダーなし", undefined],
    ["Bearerでない", "Basic abc"],
    ["形の違う値", "Bearer abc"],
    ["期限切れ", `Bearer ${signToken(key, claims({ exp: NOW / 1000 - 10 }))}`],
    ["aud違い", `Bearer ${signToken(key, claims({ aud: "other" }))}`],
    ["iss違い", `Bearer ${signToken(key, claims({ iss: "https://evil.example.com" }))}`],
    ["署名不正", `Bearer ${signToken(makeKey("k1"), claims())}`],
  ])("%sは401", async (_name, authorization) => {
    const res = await make()(request(authorization));
    expect(res.statusCode).toBe(401);
    expect(res.headers["Access-Control-Allow-Origin"]).toBe(ORIGIN);
  });

  it("クライアントIDが空の構成では、すべて401", async () => {
    const res = await make({ env: { ...ENV, GOOGLE_CLIENT_ID: "" } })(request(`Bearer ${signToken(key, claims())}`));
    expect(res.statusCode).toBe(401);
  });

  it("生のsub・メール・名前・トークンを、ログに出さない（成功・失敗・障害のいずれでも）", async () => {
    const lines = captureLogs();
    const token = signToken(key, claims());
    await make()(request(`Bearer ${token}`));
    await make()(request(`Bearer ${signToken(key, claims({ aud: "other" }))}`));
    await make({ fetchImpl: async () => Promise.reject(new Error(`boom ${token}`)) })(request(`Bearer ${token}`));
    const all = lines.join("\n");
    for (const secret of ["1234567890", "taro@example.com", "Taro Example", token]) expect(all).not.toContain(secret);
  });

  it("公開鍵を取れないときは500（401にしない）", async () => {
    captureLogs();
    const res = await make({ fetchImpl: async () => ({ ok: false, status: 503 }) })(request(`Bearer ${signToken(key, claims())}`));
    expect(res.statusCode).toBe(500);
  });
});
