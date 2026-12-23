import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MapView from "./MapView";
import { AUTH_FAILURE_EVENT } from "../googleMaps";
import type { MapPoint } from "../domain/sightings";
import type { DummyPoint } from "../domain/dummySpots";

const label = (id: string) => ({ name: id === "bat" ? "アブラコウモリ" : "スズメ", emoji: id === "bat" ? "🦇" : "🐦" });
const pt = (over: Partial<MapPoint> = {}): MapPoint => ({ key: "k", speciesId: "sparrow", date: "2026-11-15", lat: 35.65, lon: 139.54, count: 1, ...over });
const sharedOf = (over = {}) => ({ points: [] as MapPoint[], message: "", loading: false, load: vi.fn(), ...over });
let locate = vi.fn();
const pins = (c: HTMLElement, sel = ".bird-pin") => c.querySelectorAll(sel);
// 偽のGoogleマップは、読み込みの後に地図を作る。地図の画面が出ても、状態が更新されるまで「現在地へ」は押せない
// （準備前に押せると、取得した位置が黙って捨てられる）。押せるようになるまで待つ
const ready = (c: HTMLElement) =>
  waitFor(() => {
    expect(c.querySelector(".fake-gmap")).not.toBeNull();
    expect(screen.getByRole("button", { name: "現在地へ" })).toBeEnabled();
  });

describe("MapView（Googleマップ。#257）", () => {
  // 呼び出し回数を数えるテストが、前のテストに引きずられないよう、テストごとに新しいモックを使う
  beforeEach(() => {
    locate = vi.fn();
  });
  it("記録が無ければ案内を出し、周辺環境の判定の出典（OpenStreetMap）を表示する", async () => {
    const { container } = render(<MapView points={[]} speciesLabel={label} withoutLocation={0} locate={locate} />);
    await ready(container);
    expect(screen.getByRole("status")).toHaveTextContent("見つけた場所つきの記録がありません");
    expect(container.querySelector(".map-credit")).toHaveTextContent("© OpenStreetMap contributors");
  });
  it("点ごとにピンを出し、件数が複数なら件数を付ける", async () => {
    const { container } = render(<MapView points={[pt(), pt({ key: "k2", speciesId: "bat", lat: 35.7, lon: 139.6, count: 3 })]} speciesLabel={label} withoutLocation={0} locate={locate} />);
    await waitFor(() => expect(pins(container)).toHaveLength(2));
    expect(container.querySelector(".pin-count")).toHaveTextContent("3");
    expect(container.textContent).toContain("🦇");
    expect(screen.queryByRole("status")).toBeNull();
  });
  it("ピンをタップすると、鳥の名前・日付・件数・ぼかしの範囲を表示する", async () => {
    const { container } = render(<MapView points={[pt({ count: 2 })]} speciesLabel={label} withoutLocation={0} locate={locate} />);
    await waitFor(() => expect(pins(container)).toHaveLength(1));
    fireEvent.click(container.querySelector(".bird-pin") as HTMLElement);
    await waitFor(() => expect(container.querySelector(".gm-style-iw-d")).not.toBeNull());
    expect(container.querySelector(".gm-style-iw-d .map-popup")).not.toBeNull(); // 吹き出しの中は、専用のクラスで、文字色を明示する（#259）
    expect(container.querySelector(".gm-style-iw-d")).toHaveTextContent("スズメ");
    expect(container.querySelector(".gm-style-iw-d")).toHaveTextContent("2026-11-15・2件（約1kmの範囲）");
  });
  it("点が変わると、ピンが入れ替わる", async () => {
    const { container, rerender } = render(<MapView points={[pt()]} speciesLabel={label} withoutLocation={0} locate={locate} />);
    await waitFor(() => expect(pins(container)).toHaveLength(1));
    rerender(<MapView points={[pt(), pt({ key: "b", lat: 35.8 }), pt({ key: "c", lat: 35.9 })]} speciesLabel={label} withoutLocation={0} locate={locate} />);
    await waitFor(() => expect(pins(container)).toHaveLength(3));
  });
  it("位置の無い記録がある場合は、件数と理由を案内する", () => {
    render(<MapView points={[pt()]} speciesLabel={label} withoutLocation={2} locate={locate} />);
    expect(screen.getByText(/位置が取れなかった記録が2件あります/)).toBeInTheDocument();
  });
  it("地図の準備ができるまで「現在地へ」は押せない。押せるようになったら、取得した位置が印になる", async () => {
    locate.mockResolvedValue({ lat: 35.66, lon: 139.55 });
    const { container } = render(<MapView points={[]} speciesLabel={label} withoutLocation={0} locate={locate} />);
    // 準備前に押せると、取得した位置が黙って捨てられる
    expect(screen.getByRole("button", { name: "現在地へ" })).toBeDisabled();
    await ready(container);
    fireEvent.click(screen.getByRole("button", { name: "現在地へ" }));
    await waitFor(() => expect(pins(container, ".map-me")).toHaveLength(1));
  });
  it("現在地へ移動でき、青い印が出る。2回目は印を置き換える", async () => {
    locate.mockResolvedValue({ lat: 35.66, lon: 139.55 });
    const { container } = render(<MapView points={[]} speciesLabel={label} withoutLocation={0} locate={locate} />);
    await ready(container);
    fireEvent.click(screen.getByRole("button", { name: "現在地へ" }));
    await waitFor(() => expect(pins(container, ".map-me")).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: "現在地へ" }));
    await waitFor(() => expect(locate).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(pins(container, ".map-me")).toHaveLength(1));
  });
  it("取得中は押せず、失敗したら理由を表示する", async () => {
    let reject!: (e: unknown) => void;
    locate.mockReturnValue(new Promise((_, r) => (reject = r)));
    const { container } = render(<MapView points={[]} speciesLabel={label} withoutLocation={0} locate={locate} />);
    await ready(container);
    fireEvent.click(screen.getByRole("button", { name: "現在地へ" }));
    expect(await screen.findByRole("button", { name: "取得中…" })).toBeDisabled();
    reject(new Error("位置情報の利用が許可されていません"));
    expect(await screen.findByText("位置情報の利用が許可されていません")).toBeInTheDocument();
  });
  it("Error以外が投げられても既定の文言を表示する", async () => {
    locate.mockRejectedValue("x");
    const { container } = render(<MapView points={[]} speciesLabel={label} withoutLocation={0} locate={locate} />);
    await ready(container);
    fireEvent.click(screen.getByRole("button", { name: "現在地へ" }));
    expect(await screen.findByText("現在地を取得できませんでした")).toBeInTheDocument();
  });

  describe("Googleマップを使えないとき（キーが無い・認証の失敗）", () => {
    it("キーが無く、Googleマップが読み込まれていなければ、地図を出せない旨を案内する（アプリは壊れない）", async () => {
      const saved = (globalThis as { google?: unknown }).google;
      delete (globalThis as { google?: unknown }).google;
      try {
        render(<MapView points={[pt()]} speciesLabel={label} withoutLocation={0} locate={locate} />);
        expect(await screen.findByRole("status")).toHaveTextContent("API キーが設定されていないため、地図を表示できません");
        expect(screen.getByRole("button", { name: "現在地へ" })).toBeInTheDocument();
      } finally {
        (globalThis as { google?: unknown }).google = saved;
      }
    });
    it("認証の失敗（キーの制限・無効など）が通知されたら、案内を出す", async () => {
      const { container } = render(<MapView points={[]} speciesLabel={label} withoutLocation={0} locate={locate} />);
      await ready(container);
      act(() => {
        globalThis.dispatchEvent(new Event(AUTH_FAILURE_EVENT));
      });
      expect(screen.getByRole("status")).toHaveTextContent("API キーが使えません");
    });
  });

  describe("みんなの観察（#46）", () => {
    it("共有の機能が無ければ、切り替えを出さない", () => {
      render(<MapView points={[]} speciesLabel={label} withoutLocation={0} locate={locate} />);
      expect(screen.queryByRole("button", { name: "みんなの観察" })).toBeNull();
    });
    it("切り替えを出し、初期は自分の記録。みんなの観察を選ぶと、表示範囲で取得を依頼する", async () => {
      const shared = sharedOf();
      const { container } = render(<MapView points={[pt()]} speciesLabel={label} withoutLocation={0} locate={locate} shared={shared} />);
      await ready(container);
      expect(screen.getByRole("button", { name: "自分の記録" })).toHaveAttribute("aria-pressed", "true");
      expect(shared.load).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "みんなの観察" }));
      await waitFor(() => expect(shared.load).toHaveBeenCalled());
      // 偽の地図の表示範囲は、決まった大きさ。4辺の数値が渡ることを確かめる
      const b = shared.load.mock.calls[0][0];
      expect(Object.keys(b).sort()).toEqual(["east", "north", "south", "west"]);
      expect(Object.values(b).every((v) => typeof v === "number" && Number.isFinite(v))).toBe(true);
    });
    it("みんなの観察を選ぶと、取得できる縮尺（12）まで寄せ、寄せた後に、あらためて取得を依頼する", async () => {
      const shared = sharedOf();
      const { container } = render(<MapView points={[]} speciesLabel={label} withoutLocation={0} locate={locate} shared={shared} />);
      await ready(container);
      fireEvent.click(screen.getByRole("button", { name: "みんなの観察" }));
      await waitFor(() => expect(shared.load).toHaveBeenCalled());
      // 寄せた後の表示範囲は、狭い（11→12へ拡大）。寄せた後のidleで、もう一度、取得を依頼する
      await waitFor(() => expect(shared.load.mock.calls.length).toBeGreaterThanOrEqual(2), { timeout: 3000 });
      const [first, last] = [shared.load.mock.calls[0][0], shared.load.mock.calls.at(-1)![0]];
      expect(last.north - last.south).toBeLessThan(first.north - first.south);
    });
    it("みんなの観察を選ぶと、共有されたピンを出し、自分の記録のピンは隠す。戻すと逆になる", async () => {
      const shared = sharedOf({ points: [pt({ key: "s1", speciesId: "bat", count: 4 })] });
      const { container } = render(<MapView points={[pt()]} speciesLabel={label} withoutLocation={0} locate={locate} shared={shared} />);
      await waitFor(() => expect(pins(container, ".bird-pin:not(.shared)")).toHaveLength(1));
      fireEvent.click(screen.getByRole("button", { name: "みんなの観察" }));
      await waitFor(() => expect(pins(container, ".bird-pin.shared")).toHaveLength(1));
      expect(pins(container, ".bird-pin:not(.shared)")).toHaveLength(0);
      expect(container.querySelector(".pin-count")).toHaveTextContent("4");
      fireEvent.click(screen.getByRole("button", { name: "自分の記録" }));
      await waitFor(() => expect(pins(container, ".bird-pin.shared")).toHaveLength(0));
      expect(pins(container, ".bird-pin:not(.shared)")).toHaveLength(1);
    });
    it("取得中・失敗・空の案内を出す。自分の記録に切り替えると出さない", async () => {
      const { container, rerender } = render(<MapView points={[]} speciesLabel={label} withoutLocation={0} locate={locate} shared={sharedOf({ loading: true })} />);
      await ready(container);
      fireEvent.click(screen.getByRole("button", { name: "みんなの観察" }));
      expect(screen.getByRole("status")).toHaveTextContent("みんなの観察を取得しています");
      rerender(<MapView points={[]} speciesLabel={label} withoutLocation={0} locate={locate} shared={sharedOf({ message: "オフラインのため、みんなの観察を取得できません" })} />);
      expect(screen.getByRole("status")).toHaveTextContent("オフラインのため");
      fireEvent.click(screen.getByRole("button", { name: "自分の記録" }));
      expect(screen.getByRole("status")).toHaveTextContent("見つけた場所つきの記録がありません");
    });
  });

  describe("ダミー（みんなの観察に混ぜる）", () => {
    const dp = (over: Partial<DummyPoint> = {}): DummyPoint => ({ key: "d1", spotId: "dummy-a", spotLabel: "ダミー地点A（水辺）", speciesId: "sparrow", lat: 35.64, lon: 139.5, likelihood: "高", ...over });
    const withDummy = (dummy: DummyPoint[], points: MapPoint[] = []) => (
      <MapView points={points} speciesLabel={label} withoutLocation={0} locate={locate} shared={sharedOf({ points: [pt({ key: "s1" })] })} dummy={dummy} />
    );

    it("「ダミー（バトル用）」の切り替えは無い", () => {
      render(withDummy([dp()]));
      expect(screen.queryByRole("button", { name: /ダミー/ })).toBeNull();
    });

    it("dummyを渡さなければ、ダミーの表示は出ない（既存の表示は変わらない）", async () => {
      const { container } = render(<MapView points={[]} speciesLabel={label} withoutLocation={0} locate={locate} shared={sharedOf({ points: [pt()] })} />);
      await ready(container);
      fireEvent.click(screen.getByRole("button", { name: "みんなの観察" }));
      expect(pins(container, ".bird-pin.dummy")).toHaveLength(0);
      expect(screen.queryByText(/ダミー/)).toBeNull();
    });

    it("「みんなの観察」に、本物の記録と並べて、ダミーのピンと注記が出る。自分の記録には出ない", async () => {
      const { container } = render(withDummy([dp(), dp({ key: "d2", lat: 35.65 })]));
      await ready(container);
      expect(pins(container, ".bird-pin.dummy")).toHaveLength(0);
      fireEvent.click(screen.getByRole("button", { name: "みんなの観察" }));
      await waitFor(() => expect(pins(container, ".bird-pin.dummy")).toHaveLength(2));
      expect(pins(container, ".bird-pin.shared")).toHaveLength(1);
      expect(screen.getByRole("status")).toHaveTextContent("「ダミー」の札つきのピンは、実際の観察ではありません");
      fireEvent.click(screen.getByRole("button", { name: "自分の記録" }));
      await waitFor(() => expect(pins(container, ".bird-pin.dummy")).toHaveLength(0));
      expect(screen.queryByText(/実際の観察ではありません/)).toBeNull();
    });

    it("ダミーのピンには「ダミー」の札があり、タップすると、ダミーである旨・地点・いる可能性を表示する", async () => {
      const { container } = render(withDummy([dp({ likelihood: "中" })]));
      await ready(container);
      fireEvent.click(screen.getByRole("button", { name: "みんなの観察" }));
      await waitFor(() => expect(container.querySelector(".pin-dummy")).not.toBeNull());
      expect(container.querySelector(".pin-dummy")).toHaveTextContent("ダミー");
      fireEvent.click(container.querySelector(".bird-pin.dummy") as HTMLElement);
      await waitFor(() => expect(container.querySelector(".gm-style-iw-d")).not.toBeNull());
      const popup = container.querySelector(".gm-style-iw-d");
      expect(popup?.querySelector(".map-popup")).not.toBeNull();
      expect(popup).toHaveTextContent("（ダミー）スズメ");
      expect(popup).toHaveTextContent("ダミーデータ（実際の観察ではありません）");
      expect(popup).toHaveTextContent("ダミー地点A（水辺）・いる可能性: 中");
    });

    it("ダミーのピンのポップアップに「バトルする」があり、押すと、その種IDで呼ぶ。onBattleが無ければ出さない", async () => {
      const onBattle = vi.fn();
      const { container, unmount } = render(<MapView points={[]} speciesLabel={label} withoutLocation={0} locate={locate} shared={sharedOf({})} dummy={[dp()]} onBattle={onBattle} />);
      await ready(container);
      fireEvent.click(screen.getByRole("button", { name: "みんなの観察" }));
      await waitFor(() => expect(pins(container, ".bird-pin.dummy")).toHaveLength(1));
      fireEvent.click(container.querySelector(".bird-pin.dummy") as HTMLElement);
      await waitFor(() => expect(container.querySelector(".popup-battle")).not.toBeNull());
      fireEvent.click(container.querySelector(".popup-battle") as HTMLElement);
      expect(onBattle).toHaveBeenCalledWith("sparrow");
      unmount();
      const r = render(<MapView points={[]} speciesLabel={label} withoutLocation={0} locate={locate} shared={sharedOf({})} dummy={[dp()]} />);
      await ready(r.container);
      fireEvent.click(screen.getByRole("button", { name: "みんなの観察" }));
      await waitFor(() => expect(pins(r.container, ".bird-pin.dummy")).toHaveLength(1));
      fireEvent.click(r.container.querySelector(".bird-pin.dummy") as HTMLElement);
      await waitFor(() => expect(r.container.querySelector(".gm-style-iw-d")).not.toBeNull());
      expect(r.container.querySelector(".popup-battle")).toBeNull();
    });

    it("取得中・失敗の案内とダミーの注記は、同じ枠に並べて出す（重ならない）", async () => {
      const { container } = render(<MapView points={[]} speciesLabel={label} withoutLocation={0} locate={locate} shared={sharedOf({ loading: true })} dummy={[dp()]} />);
      await ready(container);
      fireEvent.click(screen.getByRole("button", { name: "みんなの観察" }));
      expect(screen.getAllByRole("status")).toHaveLength(1);
      expect(screen.getByRole("status")).toHaveTextContent(/取得しています.*ダミー/);
    });
  });
});
