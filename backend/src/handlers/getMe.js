"use strict";

// GET /me（#372）。Authorization: Bearer のIDトークンが有効なら、ログイン済みだけを返す。
// 識別子・メール・名前は、返さない。保存もしない。

const { extractBearerToken } = require("../shared/bearerToken");
const { createIdTokenVerifier, InvalidTokenError } = require("../shared/googleIdToken");
const { jsonResponse } = require("../shared/httpResponse");

function createHandler({ env = process.env, fetchImpl, now } = {}) {
  const origin = env.ALLOWED_ORIGIN;
  const verify = createIdTokenVerifier({ clientId: env.GOOGLE_CLIENT_ID, fetchImpl, now });

  return async function handler(event) {
    try {
      const token = extractBearerToken(event);
      if (!token) return jsonResponse(origin, 401, { message: "ログインが必要です" });
      await verify(token);
      const res = jsonResponse(origin, 200, { loggedIn: true });
      res.headers["Cache-Control"] = "no-store";
      return res;
    } catch (error) {
      if (error instanceof InvalidTokenError) return jsonResponse(origin, 401, { message: "ログインが必要です" });
      // 例外の中身は、出さない（トークンや個人情報が混ざらないように、種類の名前だけ残す）
      console.error("IDトークンを確認できませんでした:", error.name);
      return jsonResponse(origin, 500, { message: "Internal Server Error" });
    }
  };
}

module.exports = { createHandler };
module.exports.handler = createHandler();
