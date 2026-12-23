import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HELP_NOTES, HelpNotes } from "./HelpNotes";

// 使い方と注意のモーダル。注意文言そのものの要点はApp.share.test.tsxで
// 検証済みのため、ここでは開閉・全件表示・背景クリックの配線を見る
describe("HelpNotes", () => {
  it("閉じているときは何も表示しない", () => {
    render(<HelpNotes open={false} onClose={vi.fn()} />);
    expect(screen.queryByRole("dialog", { name: "使い方と注意" })).not.toBeInTheDocument();
  });

  it("開くと注意文言を重複なく全件、箇条書きで表示する", () => {
    render(<HelpNotes open onClose={vi.fn()} />);
    const dialog = screen.getByRole("dialog", { name: "使い方と注意" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    const items = screen.getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual(HELP_NOTES);
    expect(new Set(HELP_NOTES).size).toBe(HELP_NOTES.length);
  });

  it("閉じるボタンと背景クリックで閉じ、本文クリックでは閉じない", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<HelpNotes open onClose={onClose} />);

    await user.click(screen.getByRole("heading", { name: "使い方と注意" }));
    expect(onClose).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "閉じる" }));
    expect(onClose).toHaveBeenCalledTimes(1);

    await user.click(document.querySelector(".help-modal") as HTMLElement); // 背景（presentation）
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
