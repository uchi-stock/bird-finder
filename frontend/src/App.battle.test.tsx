import { fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getCoords, gotoTabSync, renderApp, setupAppTests } from "./testApp";
import { saveCollection, saveSightings } from "./storage";

vi.mock("./callAudio", async () => (await import("./testApp")).callAudioMock);
vi.mock("./location", async () => (await import("./testApp")).locationMock);
vi.mock("./photo", async () => (await import("./testApp")).photoMock);
const fetchSightings = vi.fn();
vi.mock("./api", () => ({ postSighting: vi.fn(), fetchSightings: (t: string[]) => fetchSightings(t) }));

setupAppTests();
beforeEach(() => fetchSightings.mockReset().mockResolvedValue([]));

const HERE = { lat: 35.6506, lon: 139.5407 };

const startNearby = async () => {
  await renderApp();
  gotoTabSync(/地図/);
  fireEvent.click(screen.getByRole("button", { name: "近くの鳥とバトル" }));
};

describe("App: 地図タブの「近くの鳥とバトル」（#366）", () => {
  it("近くの記録を相手に、バトルが始まり、地図へ戻れる", async () => {
    saveCollection({ sparrow: { firstAt: "2026-11-01T00:00:00.000Z", count: 1 } });
    getCoords.mockResolvedValue(HERE);
    fetchSightings.mockResolvedValue([{ speciesId: "grey_heron", date: "2026-11-14", lat: 35.651, lon: 139.541 }]);
    await startNearby();
    expect(await screen.findByText(/相手は「みんなの観察の記録」のアオサギです/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "スズメ" }));
    fireEvent.click(screen.getByRole("button", { name: "はじめる" }));
    expect(screen.getByRole("heading", { name: /1\/6 出会い/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "地図へもどる" }));
    expect(screen.getByRole("button", { name: "近くの鳥とバトル" })).toBeEnabled();
  });
  it("自分の記録は、共有と同じぼかし方で照合して除き、ダミーで始まる", async () => {
    getCoords.mockResolvedValue(HERE);
    saveSightings([{ id: "1", speciesId: "sparrow", date: "2026-11-15", ...HERE }]);
    // 端末が共有のときに送る位置を、サーバーと同じ小数4桁に丸めて返す
    const { blurLocation } = await import("./domain/privacy");
    const { getPrivacySecret } = await import("./storage");
    const b = blurLocation(HERE, "2026-11-15", getPrivacySecret());
    fetchSightings.mockResolvedValue([{ speciesId: "sparrow", date: "2026-11-15", lat: Number(b.lat.toFixed(4)), lon: Number(b.lon.toFixed(4)) }]);
    await startNearby();
    expect(await screen.findByText(/この近くには、まだ記録がありません/)).toBeInTheDocument();
    expect(screen.getByText(/相手は「ダミー」の/)).toBeInTheDocument();
  });
  it("現在地が取れなくても、例外なく、理由を添えて、ダミーで始まる", async () => {
    await startNearby(); // getCoordsは既定で失敗する
    expect(await screen.findByText(/位置なし。ダミーの鳥が、相手になります/)).toBeInTheDocument();
    expect(screen.getByText(/相手は「ダミー」の/)).toBeInTheDocument();
    expect(fetchSightings).not.toHaveBeenCalled();
  });
});
