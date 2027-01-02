"use strict";

// GoogleのIDトークン（RS256のJWT）の検証（#372）。署名・aud・iss・期限を確かめる。
// デプロイの中身は、src/だけで、node_modulesを含めないため、Node.jsの標準機能だけで書く。
// トークンの中身（メール・名前など）は、ログにも、エラーにも出さない。返すのは、subだけ。

const crypto = require("node:crypto");

const CERTS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const ISSUERS = ["accounts.google.com", "https://accounts.google.com"];
const MAX_TOKEN_LENGTH = 4096;
const DEFAULT_MAX_AGE_MS = 60 * 60 * 1000;
// 知らないkidが来ても、この間隔より短くは取り直さない（でたらめなkidで、Googleへの通信を増やされないようにする）
const MIN_REFETCH_MS = 60 * 1000;
const BASE64URL = /^[A-Za-z0-9_-]+$/;

/** トークンが不正（呼び出し側で401にする）。公開鍵が取れないなどの障害は、このクラスにしない */
class InvalidTokenError extends Error {
  constructor() {
    super("IDトークンが無効です");
    this.name = "InvalidTokenError";
  }
}

const require_ = (condition) => {
  if (!condition) throw new InvalidTokenError();
};

function decodeJson(part) {
  let value;
  try {
    value = JSON.parse(Buffer.from(part, "base64url").toString("utf-8"));
  } catch {
    // 元の例外は、中身の一部を含むため、引き継がない
    throw new InvalidTokenError();
  }
  require_(value !== null && typeof value === "object" && !Array.isArray(value));
  return value;
}

function parseToken(token) {
  require_(typeof token === "string" && token.length <= MAX_TOKEN_LENGTH);
  const parts = token.split(".");
  require_(parts.length === 3 && parts.every((p) => BASE64URL.test(p)));
  const header = decodeJson(parts[0]);
  const payload = decodeJson(parts[1]);
  require_(header.alg === "RS256" && typeof header.kid === "string");
  return { header, payload, signed: Buffer.from(`${parts[0]}.${parts[1]}`), signature: Buffer.from(parts[2], "base64url") };
}

function maxAgeMs(response) {
  const match = /max-age=(\d+)/.exec(response.headers?.get("cache-control") ?? "");
  return match ? Number(match[1]) * 1000 : DEFAULT_MAX_AGE_MS;
}

/** Googleの公開鍵を、kidで引く。メモリに保持し、Cache-Controlの有効期間が過ぎたら取り直す */
function createKeyStore({ fetchImpl, now }) {
  let keys = new Map();
  let fetchedAt = 0;
  let expiresAt = 0;

  async function refresh() {
    const response = await fetchImpl(CERTS_URL);
    if (!response.ok) throw new Error(`Googleの公開鍵を取得できません（${response.status}）`);
    const body = await response.json();
    keys = new Map(body.keys.filter((k) => k.kty === "RSA").map((k) => [k.kid, crypto.createPublicKey({ key: k, format: "jwk" })]));
    fetchedAt = now();
    expiresAt = fetchedAt + maxAgeMs(response);
  }

  return async function getKey(kid) {
    const t = now();
    if (t >= expiresAt || (!keys.has(kid) && t - fetchedAt >= MIN_REFETCH_MS)) await refresh();
    return keys.get(kid) ?? null;
  };
}

function checkClaims(payload, clientId, nowMs) {
  require_(payload.aud === clientId);
  require_(ISSUERS.includes(payload.iss));
  require_(typeof payload.exp === "number" && payload.exp * 1000 > nowMs);
  require_(typeof payload.sub === "string" && payload.sub !== "");
}

/**
 * 検証の関数を作る。公開鍵のキャッシュを持つため、Lambdaでは、起動ごとに1回だけ作る。
 * clientIdが空（ログインを有効にしていない）なら、すべて拒否する
 */
function createIdTokenVerifier({ clientId, fetchImpl = fetch, now = Date.now }) {
  const getKey = createKeyStore({ fetchImpl, now });

  return async function verify(token) {
    require_(Boolean(clientId));
    const { header, payload, signed, signature } = parseToken(token);
    const key = await getKey(header.kid);
    require_(key && crypto.verify("RSA-SHA256", signed, key, signature));
    checkClaims(payload, clientId, now());
    return { sub: payload.sub };
  };
}

module.exports = { createIdTokenVerifier, InvalidTokenError, CERTS_URL };
