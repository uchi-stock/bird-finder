import userEvent from "@testing-library/user-event";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { detail, fetchCallAudio, getCoords, gotoTab, labelOf, openHelp, openMenu, renderApp, section, setupAppTests, stopAudio, tapTarget } from "./testApp";

// 生きものの種別（鳥・昆虫）の切り替え（#378）

vi.mock("./callAudio", async () => (await import("./testApp")).callAudioMock);
vi.mock("./location", async () => (await import("./testApp")).locationMock);
vi.mock("./photo", async () => (await import("./testApp")).photoMock);

setupAppTests();

const INSECT_NAMES = ["アブラゼミ", "ミンミンゼミ", "ツクツクボウシ", "エンマコオロギ", "オオスズメバチ"];
const switchTo = async (label: "鳥" | "昆虫") => {
  await openMenu();
  await userEvent.click(within(screen.getByRole("group", { name: "生きものの切り替え" })).getByRole("button", { name: label }));
  await act(async () => {});
};
const speciesNames = () => within(screen.getByRole("list", { name: "全種の一覧" })).getAllByRole("listitem").map((li) => li.querySelector("strong")?.textContent);
const chooseWasp = () => {
  fireEvent.click(within(section("大きさ")).getByRole("button", { name: /4/ }));
  fireEvent.click(within(section("色（複数可）")).getByRole("button", { name: /黄/ }));
};
const rowOf = (name: string) => tapTarget(screen.getAllByText(name)[0].closest("li") as HTMLElement);

describe("App: 鳥と昆虫の切り替え", () => {
  it("昆虫に切り替えると、手がかりの選択肢が変わり、選んだ種別が端末に残る", async () => {
    const view = await renderApp();
    await switchTo("昆虫");
    expect(screen.getByText("昆虫")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /行動/ })).toBeNull();
    expect(screen.queryByRole("heading", { name: /羽の色/ })).toBeNull();
    expect(within(section("どこで見たか")).getAllByRole("button").map(labelOf)).not.toContain("餌台");
    expect(localStorage.getItem("bird-finder:kind:v1")).toBe("insect");
    view.unmount();
    await renderApp();
    expect(screen.getByRole("heading", { name: "色（複数可）" })).toBeInTheDocument();
    await switchTo("鳥");
    expect(screen.getByRole("heading", { name: "羽の色（複数可）" })).toBeInTheDocument();
  });

  it("図鑑と全種の一覧は、選んだ種別の種だけ", async () => {
    await renderApp();
    await switchTo("昆虫");
    await gotoTab(/図鑑 0\/5/);
    expect(screen.getByText("0 / 5 種を見つけた")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "見つけた虫" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "全種の一覧" }));
    expect(speciesNames().sort()).toEqual([...INSECT_NAMES].sort());
    // 画面（タブ）は保ったまま、鳥へ戻る
    await switchTo("鳥");
    expect(screen.getByText("0 / 44 種を捕まえた")).toBeInTheDocument();
  });

  it("検索は昆虫だけを出し、毒のある種には「触らない」、記録は「見つけた」", async () => {
    getCoords.mockRejectedValue(new Error("位置なし"));
    await renderApp();
    await switchTo("昆虫");
    chooseWasp();
    const names = screen.getAllByRole("listitem").map((li) => li.textContent ?? "");
    expect(names.length).toBeGreaterThan(0);
    for (const text of names) expect(INSECT_NAMES.some((n) => text.includes(n))).toBe(true);

    fireEvent.click(rowOf("オオスズメバチ"));
    await waitFor(() => expect(detail()).not.toBeNull());
    expect(within(detail()).getByText("触らない")).toBeInTheDocument();
    expect(within(detail()).queryByRole("button", { name: /捕まえる/ })).toBeNull();
    // 鳴かない虫は、音源を探さない
    expect(fetchCallAudio).not.toHaveBeenCalled();

    // Dateだけを偽物にしているため、いったん戻してから、タイマーも偽物にする（日時は、そのまま）
    const now = new Date();
    vi.useRealTimers();
    vi.useFakeTimers();
    vi.setSystemTime(now);
    fireEvent.click(within(detail()).getByRole("button", { name: "見つけた" }));
    expect(document.querySelector(".ball")).toBeNull();
    await act(async () => {
      vi.advanceTimersByTime(600);
    });
    expect(within(detail()).getByText(/見つけた！/)).toBeInTheDocument();
    expect(within(detail()).getByRole("button", { name: "また見つけた" })).toBeInTheDocument();
    vi.useRealTimers();
    expect(JSON.parse(localStorage.getItem("bird-finder:collection:v1") ?? "{}")).toHaveProperty("asian_giant_hornet");
  });

  it("毒の無い虫には「触らない」を出さない", async () => {
    await renderApp();
    await switchTo("昆虫");
    await gotoTab(/図鑑/);
    await userEvent.click(screen.getByRole("button", { name: "全種の一覧" }));
    fireEvent.click(rowOf("アブラゼミ"));
    await waitFor(() => expect(detail()).not.toBeNull());
    expect(within(detail()).queryByText("触らない")).toBeNull();
    expect(fetchCallAudio).toHaveBeenCalledWith("Graptopsaltria nigrofuscata");
  });

  it("切り替えると、再生していた音を止める", async () => {
    await renderApp();
    await gotoTab(/図鑑/);
    stopAudio.mockClear();
    await switchTo("昆虫");
    expect(stopAudio).toHaveBeenCalled();
  });

  it("クイズは、昆虫の中から出題する", async () => {
    await renderApp();
    await switchTo("昆虫");
    await gotoTab(/クイズ/);
    await userEvent.click(screen.getByRole("button", { name: "名前を見て、写真から選ぶ" }));
    const name = await screen.findByRole("heading", { level: 2 });
    expect(INSECT_NAMES).toContain(name.textContent);
    expect(screen.getByText("この虫の写真をタップしてください")).toBeInTheDocument();
  });

  it("地図には昆虫の記録だけを出し、バトルの入口は出さない", async () => {
    localStorage.setItem("bird-finder:sightings:v1", JSON.stringify([{ id: "a", speciesId: "sparrow", date: "2026-11-01", lat: 35.6, lon: 139.5 }]));
    await renderApp();
    await gotoTab(/地図/);
    expect(screen.getByRole("button", { name: /近くの鳥とバトル/ })).toBeInTheDocument();
    await switchTo("昆虫");
    expect(screen.queryByRole("button", { name: /バトル/ })).toBeNull();
    expect(await screen.findByText(/虫を「見つけた」で記録すると/)).toBeInTheDocument();
  });

  it("使い方と注意は、昆虫の言い方になる", async () => {
    await renderApp();
    await switchTo("昆虫");
    await openHelp();
    const help = screen.getByRole("dialog", { name: "使い方と注意" });
    expect(help.textContent).toContain("虫を「見つけた」で記録すると");
    expect(help.textContent).not.toContain("捕まえ");
    expect(help.textContent).not.toContain("バトル");
  });
});
