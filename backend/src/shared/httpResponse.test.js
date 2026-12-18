import { describe, expect, it, vi } from "vitest";
import httpResponse from "./httpResponse.js";

const { jsonResponse, plainJsonResponse, badRequest, notFound, tooManyRequests, serverError } =
  httpResponse;

const ORIGIN = "https://example.invalid";

describe("jsonResponse / plainJsonResponse", () => {
  it("CORSヘッダー付きでJSON文字列のbodyを返す", () => {
    expect(jsonResponse(ORIGIN, 201, { ok: true })).toEqual({
      statusCode: 201,
      headers: { "Access-Control-Allow-Origin": ORIGIN },
      body: JSON.stringify({ ok: true }),
    });
  });

  it("credentials指定時のみAllow-Credentialsを付ける", () => {
    const response = jsonResponse(ORIGIN, 200, {}, { credentials: true });
    expect(response.headers["Access-Control-Allow-Credentials"]).toBe(true);
  });

  it("plainJsonResponseはCORSヘッダーを付けずContent-Typeだけを付ける", () => {
    expect(plainJsonResponse(200, { ok: true })).toEqual({
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ok: true }),
    });
  });
});

describe("ステータス別の応答", () => {
  it("400・404・429はmessageをそのまま返す", () => {
    expect(badRequest(ORIGIN, "入力が不正です").statusCode).toBe(400);
    expect(JSON.parse(badRequest(ORIGIN, "入力が不正です").body)).toEqual({
      message: "入力が不正です",
    });
    expect(notFound(ORIGIN, "見つかりません").statusCode).toBe(404);
    expect(tooManyRequests(ORIGIN, "上限に達しました").statusCode).toBe(429);
  });

  it("500は既定でエラーの詳細を漏らさず、includeMessage指定時のみ含める", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = new Error("internal detail");

    const hidden = serverError(ORIGIN, error);
    expect(hidden.statusCode).toBe(500);
    expect(JSON.parse(hidden.body)).toEqual({ message: "Internal Server Error" });

    const shown = serverError(ORIGIN, error, { includeMessage: true });
    expect(JSON.parse(shown.body)).toEqual({
      message: "Internal Server Error",
      error: "internal detail",
    });
    expect(consoleError).toHaveBeenCalledTimes(2);
    consoleError.mockRestore();
  });
});
