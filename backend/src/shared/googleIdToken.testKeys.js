// テスト専用。Googleの代わりに、その場で作った鍵でIDトークンを署名する（外部へ通信しない）。
// デプロイには含めない（serverless.ymlのpackage.patternsで除外する）
import crypto from "node:crypto";

export const CLIENT_ID = "test-client.apps.googleusercontent.com";
export const NOW = Date.UTC(2027, 0, 1);

export function makeKey(kid) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  return { kid, privateKey, jwk: { ...publicKey.export({ format: "jwk" }), kid, alg: "RS256", use: "sig" } };
}

export function claims(override = {}) {
  return {
    iss: "https://accounts.google.com",
    aud: CLIENT_ID,
    sub: "1234567890",
    email: "taro@example.com",
    name: "Taro Example",
    exp: NOW / 1000 + 600,
    ...override,
  };
}

export function signToken(key, payload, header = {}) {
  const encode = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const body = `${encode({ alg: "RS256", typ: "JWT", kid: key.kid, ...header })}.${encode(payload)}`;
  return `${body}.${crypto.sign("RSA-SHA256", Buffer.from(body), key.privateKey).toString("base64url")}`;
}

export function jwksResponse(keys, maxAge = 3600) {
  return {
    ok: true,
    status: 200,
    headers: new Headers({ "cache-control": `public, max-age=${maxAge}, must-revalidate` }),
    json: async () => ({ keys: keys.map((k) => k.jwk) }),
  };
}
