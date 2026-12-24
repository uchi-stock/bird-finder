import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DummyPoint } from "../domain/dummySpots";
import type { SharedItem } from "../domain/shared";
import { FETCH_TIMEOUT_MS } from "../hooks/useNearbyBattle";
import { NearbyBattleButton } from "./NearbyBattleButton";

const fetchSightings = vi.fn();
const getCoords = vi.fn();
vi.mock("../api", () => ({ fetchSightings: (t: string[]) => fetchSightings(t) }));
vi.mock("../location", () => ({ getCoords: () => getCoords() }));

const HERE = { lat: 35.66, lon: 139.54 };
const record: SharedItem = { speciesId: "sparrow", date: "2026-11-15", ...HERE };
const dummies: DummyPoint[] = [{ key: "d", spotId: "dummy-a", spotLabel: "ダミー地点A（水辺）", speciesId: "mallard", lat: 35.62, lon: 139.48, likelihood: "高" }];
const onBattle = vi.fn();
const button = () => screen.getByRole("button", { name: "近くの鳥とバトル" });
const press = (own: SharedItem[] = [], list = dummies) => {
  const view = render(<NearbyBattleButton own={own} dummies={list} onBattle={onBattle} />);
  fireEvent.click(button());
  return view;
};
/** 決まった相手（バトルが始まるまで待つ） */
const opponent = async () => {
  await waitFor(() => expect(onBattle).toHaveBeenCalledOnce());
  return onBattle.mock.calls[0][0];
};
const dummyOf = (reason: string) => ({ speciesId: "mallard", source: "dummy", notice: `${reason}。ダミーの鳥が、相手になります。` });

beforeEach(() => {
  onBattle.mockReset();
  getCoords.mockReset().mockResolvedValue(HERE);
  fetchSightings.mockReset().mockResolvedValue([record]);
});
afterEach(() => vi.useRealTimers());

describe("NearbyBattleButton: 近くの鳥とバトル（#366）", () => {
  it("近くの記録を相手にする。取得は1回だけで、9区画の番号だけを送る", async () => {
    press();
    expect(screen.getByRole("button", { name: "近くの鳥を探しています…" })).toBeDisabled();
    await waitFor(() => expect(onBattle).toHaveBeenCalledWith({ speciesId: "sparrow", source: "shared", date: "2026-11-15" }));
    expect(fetchSightings).toHaveBeenCalledOnce();
    expect(fetchSightings.mock.calls[0][0]).toHaveLength(9);
    expect(fetchSightings.mock.calls[0][0]).toContain("713:2790");
    expect(button()).toBeEnabled();
  });
  it("自分の記録しか無ければ、ダミーを相手にする", async () => {
    press([record]);
    expect(await opponent()).toEqual(dummyOf("この近くには、まだ記録がありません"));
  });
  it("近くに記録が無ければ、ダミーを相手にする", async () => {
    fetchSightings.mockResolvedValue([]);
    press();
    expect(await opponent()).toEqual(dummyOf("この近くには、まだ記録がありません"));
  });
  it("日本国外では、取得せず、ダミーを相手にする", async () => {
    getCoords.mockResolvedValue({ lat: 48.85, lon: 2.35 });
    press();
    expect(await opponent()).toEqual(dummyOf("この近くには、まだ記録がありません"));
    expect(fetchSightings).not.toHaveBeenCalled();
  });
  it("現在地が取れない・許可されないときは、理由を添えて、ダミーを相手にする（取得はしない）", async () => {
    getCoords.mockRejectedValue(new Error("位置情報が許可されていません"));
    press();
    expect(await opponent()).toEqual(dummyOf("位置情報が許可されていません"));
    expect(fetchSightings).not.toHaveBeenCalled();
  });
  it("通信に失敗したときは、理由を添えて、ダミーを相手にする", async () => {
    fetchSightings.mockRejectedValue(new Error("みんなの観察を取得できませんでした"));
    press();
    expect(await opponent()).toEqual(dummyOf("みんなの観察を取得できませんでした"));
  });
  it("Error以外が投げられても、既定の文言で、ダミーを相手にする", async () => {
    fetchSightings.mockRejectedValue("x");
    press();
    expect(await opponent()).toEqual(dummyOf("近くの記録を取得できませんでした"));
  });
  it("応答が返らないときは、上限の時間で打ち切り、ダミーを相手にする", async () => {
    vi.useFakeTimers();
    fetchSightings.mockReturnValue(new Promise(() => {}));
    press();
    await act(() => vi.advanceTimersByTimeAsync(FETCH_TIMEOUT_MS - 1));
    expect(onBattle).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(1));
    vi.useRealTimers();
    expect(await opponent()).toEqual(dummyOf("近くの記録を取得できませんでした"));
  });
  it("探している間に、ほかの画面へ移ったら、バトルを始めない", async () => {
    let resolve!: (v: SharedItem[]) => void;
    fetchSightings.mockReturnValue(new Promise((r) => (resolve = r)));
    const { unmount } = press();
    await waitFor(() => expect(fetchSightings).toHaveBeenCalled());
    unmount();
    await act(async () => resolve([record]));
    expect(onBattle).not.toHaveBeenCalled();
  });
  it("ダミーも無ければ、何も始めず、もう一度押せる", async () => {
    fetchSightings.mockResolvedValue([]);
    press([], []);
    await waitFor(() => expect(button()).toBeEnabled());
    expect(onBattle).not.toHaveBeenCalled();
  });
});
