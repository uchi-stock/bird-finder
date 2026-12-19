import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CatchButton } from "./CatchButton";

// 捕獲演出はタイマーで進み、完了時にだけ図鑑へ記録・共有する。
// 演出中の二重タップで二重記録されたり、共有結果が表示されなかったり
// しないことを固定する（共有は選択制を廃止し必ず行う。#160）
describe("CatchButton", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("初めて捕まえると演出後にNEW!表示となり、演出中はボタンを押せない", () => {
    const onCatch = vi.fn(() => ({ isNew: true, count: 1 }));
    render(<CatchButton speciesId="suzume" collection={{}} onCatch={onCatch} />);

    fireEvent.click(screen.getByRole("button", { name: /捕まえる/ }));
    expect(screen.getByRole("button")).toBeDisabled();
    expect(onCatch).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1900);
    });
    expect(onCatch).toHaveBeenCalledTimes(1);
    expect(onCatch).toHaveBeenCalledWith("suzume");
    expect(screen.getByText(/NEW!/)).toBeInTheDocument();
    expect(screen.getByText(/ゲット！/)).toBeInTheDocument();
  });

  it("所持済みの鳥は「もう一度捕まえる」表示で、完了後に回数と共有結果を出す", async () => {
    const onCatch = vi.fn(() => ({ isNew: false, count: 3 }));
    const onShare = vi.fn(async () => "みんなに共有しました");
    render(
      <CatchButton
        speciesId="suzume"
        collection={{ suzume: { firstAt: "2026-12-19T00:00:00.000Z", count: 2 } }}
        onCatch={onCatch}
        onShare={onShare}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /もう一度捕まえる/ }));
    await act(async () => {
      vi.advanceTimersByTime(1900);
    });

    expect(onShare).toHaveBeenCalledWith("suzume");
    expect(screen.getByText(/（3回目）/)).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("みんなに共有しました");
    expect(screen.queryByText(/NEW!/)).not.toBeInTheDocument();
  });
});
