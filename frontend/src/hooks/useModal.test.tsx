import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useModal } from "./useModal";

// モーダルの共通の振る舞い（開いたら中へフォーカス、Escで閉じる、閉じたら戻す）。
// キーボード・スイッチ操作の利用者がモーダルの外へ取り残されないための要のため固定する
function Harness({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useModal(open, onClose);
  return (
    <div>
      <button type="button">開く前</button>
      {open && (
        <div ref={ref} role="dialog">
          <button type="button">閉じる</button>
        </div>
      )}
    </div>
  );
}

describe("useModal", () => {
  it("開くとモーダル内の最初のボタンへフォーカスが移る", () => {
    const { rerender } = render(<Harness open={false} onClose={vi.fn()} />);
    screen.getByRole("button", { name: "開く前" }).focus();
    rerender(<Harness open onClose={vi.fn()} />);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "閉じる" }));
  });

  it("フォーカスを移すときに、スクロールさせない（本文の末尾のボタンで、見出しが隠れるのを防ぐ。#351）", () => {
    const focus = vi.spyOn(HTMLElement.prototype, "focus");
    const { rerender } = render(<Harness open={false} onClose={vi.fn()} />);
    rerender(<Harness open onClose={vi.fn()} />);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    focus.mockRestore();
  });

  it("Escキーでだけ閉じ、閉じると開く前の要素へフォーカスが戻る", () => {
    const onClose = vi.fn();
    const { rerender } = render(<Harness open={false} onClose={onClose} />);
    const before = screen.getByRole("button", { name: "開く前" });
    before.focus();
    rerender(<Harness open onClose={onClose} />);
    fireEvent.keyDown(document, { key: "Enter" });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    rerender(<Harness open={false} onClose={onClose} />);
    expect(document.activeElement).toBe(before);
    // 閉じた後はEscを押しても呼ばれない（リスナーが外れている）
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
