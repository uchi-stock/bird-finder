import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AppHeader } from "./AppHeader";

// formatBuildTimeはdev-standardsへのsymlinkで、submodule未取得の環境では
// 実体を読めないため、表示形式だけを代用品で固定する
vi.mock("../shared/formatBuildTime.js", () => ({
  default: (iso: string) => `整形済み(${iso})`,
}));

// 全画面共通ヘッダー（issue #199）。画面移動はメニューから行い、
// 図鑑には捕まえた種数を添える。ヘルプはメニューから開く
describe("AppHeader", () => {
  it("メニューを開くと4画面が並び、現在の画面にaria-current、図鑑に種数が付く", () => {
    render(<AppHeader tab="dex" onTab={() => undefined} caught={3} total={120} />);
    expect(screen.getByRole("heading", { name: "とりのめ" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "メニュー" }));
    expect(screen.getByRole("dialog", { name: "メニュー" })).toBeTruthy();
    for (const label of ["探す", "クイズ", "地図"]) {
      expect(screen.getByRole("button", { name: new RegExp(label) })).toBeTruthy();
    }
    const dex = screen.getByRole("button", { name: /図鑑 3\/120/ });
    expect(dex.getAttribute("aria-current")).toBe("page");
    expect(screen.getByText(/v0\.0\.0-test ・ 更新: 整形済み\(2026-01-01T00:00:00\.000Z\)/)).toBeTruthy();
  });

  it("メニューで画面を選ぶとonTabへ渡り、メニューが閉じる", () => {
    const onTab = vi.fn();
    render(<AppHeader tab="search" onTab={onTab} caught={0} total={120} />);
    fireEvent.click(screen.getByRole("button", { name: "メニュー" }));
    fireEvent.click(screen.getByRole("button", { name: /クイズ/ }));
    expect(onTab).toHaveBeenCalledWith("quiz");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("使い方と注意を開くと注意文言が出て、閉じるで戻る", () => {
    render(<AppHeader tab="search" onTab={() => undefined} caught={0} total={120} />);
    fireEvent.click(screen.getByRole("button", { name: "メニュー" }));
    fireEvent.click(screen.getByRole("button", { name: "使い方と注意" }));
    expect(screen.getByRole("dialog", { name: "使い方と注意" })).toBeTruthy();
    expect(screen.getByText(/候補は点数順の目安です。確率ではありません。/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
