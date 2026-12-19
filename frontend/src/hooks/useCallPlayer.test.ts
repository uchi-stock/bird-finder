import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Species } from "../domain/types";
import { useCallPlayer } from "./useCallPlayer";

// 鳴き声再生の状態遷移。音源の取得・再生そのものはcallAudio側のテストで
// 検証済みのため、ここではオフライン・音源なし・再生失敗・再タップ停止と、
// 別の鳥をタップしたときに古い取得結果を捨てることを固定する
const fetchCallAudio = vi.fn();
const playAudio = vi.fn();
const stopAudio = vi.fn();
const unlockAudio = vi.fn();
const isOnlineNow = vi.fn();
vi.mock("../callAudio", () => ({
  fetchCallAudio: (name: string) => fetchCallAudio(name),
  playAudio: (src: string, onEnded: () => void) => playAudio(src, onEnded),
  stopAudio: () => stopAudio(),
  unlockAudio: () => unlockAudio(),
}));
vi.mock("./useOnline", () => ({ isOnlineNow: () => isOnlineNow() }));

const sparrow = { species_id: "sparrow", name_ja: "スズメ", scientific_name: "Passer montanus" } as Species;
const mallard = { species_id: "mallard", name_ja: "マガモ", scientific_name: "Anas platyrhynchos" } as Species;
const info = { src: "https://example.invalid/call.ogg", pageUrl: "https://example.invalid/", title: "call" };

beforeEach(() => {
  fetchCallAudio.mockReset().mockResolvedValue(info);
  playAudio.mockReset().mockResolvedValue(undefined);
  stopAudio.mockReset();
  unlockAudio.mockReset();
  isOnlineNow.mockReset().mockReturnValue(true);
});

describe("useCallPlayer", () => {
  it("タップで解錠してから音源を取得し、再生中になる", async () => {
    const { result } = renderHook(() => useCallPlayer());
    await act(async () => {
      await result.current.onPlay(sparrow);
    });
    expect(unlockAudio).toHaveBeenCalledTimes(1);
    expect(fetchCallAudio).toHaveBeenCalledWith("Passer montanus");
    expect(playAudio).toHaveBeenCalledWith(info.src, expect.any(Function));
    expect(result.current.now).toEqual({ id: "sparrow", name: "スズメ", status: "playing", info });
    expect(result.current.isActive("sparrow")).toBe(true);
    expect(result.current.isActive("mallard")).toBe(false);
  });

  it("再生中に同じ鳥をもう一度タップすると停止する", async () => {
    const { result } = renderHook(() => useCallPlayer());
    await act(async () => {
      await result.current.onPlay(sparrow);
    });
    await act(async () => {
      await result.current.onPlay(sparrow);
    });
    expect(stopAudio).toHaveBeenCalledTimes(1);
    expect(result.current.now).toBeNull();
  });

  it("オフラインでは音源を取得せず、オフライン表示になる", async () => {
    isOnlineNow.mockReturnValue(false);
    const { result } = renderHook(() => useCallPlayer());
    await act(async () => {
      await result.current.onPlay(sparrow);
    });
    expect(fetchCallAudio).not.toHaveBeenCalled();
    expect(result.current.now).toEqual({ id: "sparrow", name: "スズメ", status: "offline" });
  });

  it("音源が無い鳥は「なし」、再生に失敗したら「エラー」になる", async () => {
    fetchCallAudio.mockResolvedValue(null);
    const { result } = renderHook(() => useCallPlayer());
    await act(async () => {
      await result.current.onPlay(sparrow);
    });
    expect(result.current.now?.status).toBe("none");

    fetchCallAudio.mockResolvedValue(info);
    playAudio.mockRejectedValue(new Error("blocked"));
    await act(async () => {
      await result.current.onPlay(mallard);
    });
    expect(result.current.now).toEqual({ id: "mallard", name: "マガモ", status: "error" });
  });

  it("別の鳥をタップしたら、先の鳥の取得結果では再生しない", async () => {
    let resolveFirst: (value: typeof info) => void = () => {};
    fetchCallAudio
      .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
      .mockResolvedValue(info);
    const { result } = renderHook(() => useCallPlayer());
    let firstPlay: Promise<void> = Promise.resolve();
    act(() => {
      firstPlay = result.current.onPlay(sparrow);
    });
    await act(async () => {
      await result.current.onPlay(mallard);
    });
    await act(async () => {
      resolveFirst(info);
      await firstPlay;
    });
    await waitFor(() => expect(result.current.now?.id).toBe("mallard"));
    expect(playAudio).toHaveBeenCalledTimes(1);
  });

  it("stopはその鳥の再生だけを止め、別の鳥には影響しない", async () => {
    const { result } = renderHook(() => useCallPlayer());
    await act(async () => {
      await result.current.onPlay(sparrow);
    });
    act(() => {
      result.current.stop("mallard");
    });
    expect(result.current.now?.status).toBe("playing");
    act(() => {
      result.current.stop("sparrow");
    });
    expect(stopAudio).toHaveBeenCalledTimes(1);
    expect(result.current.now).toBeNull();
  });
});
