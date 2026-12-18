import { describe, expect, it, vi } from "vitest";
import dailyRateLimit from "./dailyRateLimit.js";

const { incrementAndCheckDailyLimit, rateLimitIdentifier, checkRateLimitFailOpen } = dailyRateLimit;

class FakeUpdateItemCommand {
  constructor(input) {
    this.input = input;
  }
}

const baseOptions = {
  UpdateItemCommand: FakeUpdateItemCommand,
  tableName: "rate-table",
  keyAttribute: "idDate",
  identifier: "user#abc",
  limit: 30,
};

describe("incrementAndCheckDailyLimit", () => {
  it("上限内はtrueを返し、識別子×UTC日付のキーで条件付きインクリメントする", async () => {
    const send = vi.fn(async () => ({}));
    const before = Math.floor(Date.now() / 1000);
    const allowed = await incrementAndCheckDailyLimit({ ...baseOptions, ddb: { send } });
    const after = Math.floor(Date.now() / 1000);

    expect(allowed).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
    const { input } = send.mock.calls[0][0];
    expect(input.TableName).toBe("rate-table");
    expect(input.Key.idDate.S).toMatch(/^user#abc#\d{4}-\d{2}-\d{2}$/);
    expect(input.ConditionExpression).toContain("#count < :limit");
    expect(input.ExpressionAttributeValues[":limit"]).toEqual({ N: "30" });
    const expiresAt = Number(input.ExpressionAttributeValues[":expiresAt"].N);
    expect(expiresAt).toBeGreaterThanOrEqual(before + 60 * 60 * 25);
    expect(expiresAt).toBeLessThanOrEqual(after + 60 * 60 * 25);
  });

  it("上限到達（ConditionalCheckFailedException）はfalseを返す", async () => {
    const error = new Error("condition failed");
    error.name = "ConditionalCheckFailedException";
    const send = vi.fn(async () => {
      throw error;
    });
    await expect(incrementAndCheckDailyLimit({ ...baseOptions, ddb: { send } })).resolves.toBe(false);
  });

  it("上限到達以外のエラーは握り潰さずに投げる", async () => {
    const send = vi.fn(async () => {
      throw new Error("dynamodb unavailable");
    });
    await expect(incrementAndCheckDailyLimit({ ...baseOptions, ddb: { send } })).rejects.toThrow(
      "dynamodb unavailable"
    );
  });
});

describe("rateLimitIdentifier", () => {
  it("HTTP API（v2）とREST API（v1）の両方から送信元IPを取る", () => {
    expect(rateLimitIdentifier({ requestContext: { http: { sourceIp: "203.0.113.1" } } }, "post")).toBe(
      "post#203.0.113.1"
    );
    expect(
      rateLimitIdentifier({ requestContext: { identity: { sourceIp: "203.0.113.2" } } }, "post")
    ).toBe("post#203.0.113.2");
  });

  it("IPを取れない場合は例外を投げずunknownにする", () => {
    expect(rateLimitIdentifier({}, "post")).toBe("post#unknown");
    expect(rateLimitIdentifier(undefined, "post")).toBe("post#unknown");
  });
});

describe("checkRateLimitFailOpen", () => {
  it("テーブルへのアクセス自体が失敗したら記録して通す（fail-open）", async () => {
    const onError = vi.fn();
    const send = vi.fn(async () => {
      throw new Error("dynamodb unavailable");
    });
    await expect(
      checkRateLimitFailOpen({ ...baseOptions, ddb: { send }, onError })
    ).resolves.toBe(true);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("上限到達はfail-openにせずfalseのまま返す", async () => {
    const onError = vi.fn();
    const error = new Error("condition failed");
    error.name = "ConditionalCheckFailedException";
    const send = vi.fn(async () => {
      throw error;
    });
    await expect(
      checkRateLimitFailOpen({ ...baseOptions, ddb: { send }, onError })
    ).resolves.toBe(false);
    expect(onError).not.toHaveBeenCalled();
  });
});
