import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCollection } from "./useCollection";
import { loadCollection, loadSightings, saveHome } from "../storage";

// 図鑑・観察記録と共有の配線。ぼかし・自宅判定そのものは
// domain/privacy.test.tsで検証済みのため、ここでは正確な位置が
// そのまま送信されないことと、共有しない場合に送信しないことを固定する
const postSighting = vi.fn();
const getCoords = vi.fn();
vi.mock("../api", () => ({ postSighting: (input: unknown) => postSighting(input) }));
vi.mock("../location", () => ({ getCoords: () => getCoords() }));

const pos = { lat: 35.6812, lon: 139.7671 };

beforeEach(() => {
  localStorage.clear();
  postSighting.mockReset().mockResolvedValue(undefined);
  getCoords.mockReset().mockResolvedValue(pos);
});

describe("useCollection", () => {
  it("捕まえると図鑑と観察記録へ保存され、新規かどうかが返る", async () => {
    const { result } = renderHook(() => useCollection());
    let first: { isNew: boolean; count: number } | undefined;
    act(() => {
      first = result.current.onCatch("sparrow");
    });
    expect(first).toEqual({ isNew: true, count: 1 });
    expect(loadCollection().sparrow.count).toBe(1);
    await waitFor(() => expect(result.current.sightings).toHaveLength(1));
    expect(loadSightings()[0].speciesId).toBe("sparrow");

    let second: { isNew: boolean; count: number } | undefined;
    act(() => {
      second = result.current.onCatch("sparrow");
    });
    expect(second).toEqual({ isNew: false, count: 2 });
  });

  it("位置が取れなくても、位置なしの観察記録として残る", async () => {
    getCoords.mockRejectedValue(new Error("denied"));
    const { result } = renderHook(() => useCollection());
    act(() => {
      result.current.onCatch("mallard");
    });
    await waitFor(() => expect(result.current.sightings).toHaveLength(1));
    expect(result.current.sightings[0].lat).toBeUndefined();
    expect(result.current.mapPoints).toHaveLength(0);
  });

  it("共有では正確な位置ではなく、ぼかした位置だけを送る", async () => {
    const { result } = renderHook(() => useCollection());
    let message = "";
    await act(async () => {
      message = await result.current.shareSighting("sparrow");
    });
    expect(message).toContain("共有しました");
    expect(postSighting).toHaveBeenCalledTimes(1);
    const sent = postSighting.mock.calls[0][0] as { speciesId: string; lat: number; lon: number };
    expect(sent.speciesId).toBe("sparrow");
    expect(sent.lat).not.toBe(pos.lat);
    expect(sent.lon).not.toBe(pos.lon);
    // 約1km格子のぼかしなので、元の位置から大きくは離れない
    expect(Math.abs(sent.lat - pos.lat)).toBeLessThan(0.02);
    expect(Math.abs(sent.lon - pos.lon)).toBeLessThan(0.02);
  });

  it("自宅の周辺では共有せず、送信もしない", async () => {
    saveHome(pos);
    const { result } = renderHook(() => useCollection());
    let message = "";
    await act(async () => {
      message = await result.current.shareSighting("sparrow");
    });
    expect(message).toContain("自宅の周辺");
    expect(postSighting).not.toHaveBeenCalled();
  });

  it("位置が取得できないときは共有せず、理由を返す", async () => {
    getCoords.mockRejectedValue(new Error("denied"));
    const { result } = renderHook(() => useCollection());
    let message = "";
    await act(async () => {
      message = await result.current.shareSighting("sparrow");
    });
    expect(message).toContain("位置が取得できていない");
    expect(postSighting).not.toHaveBeenCalled();
  });
});
