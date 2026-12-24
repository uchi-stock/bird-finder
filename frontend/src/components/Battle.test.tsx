import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { BattleOpponent } from "../domain/nearbyBattle";
import { Battle } from "./Battle";

vi.mock("../photo", async () => (await import("../testApp")).photoMock);

const entry = { firstAt: "2026-11-01T00:00:00.000Z", count: 1 };
const dummyHeron: BattleOpponent = { speciesId: "grey_heron", source: "dummy" };

describe("Battle: みんなの観察の記録の鳥が相手（#366）", () => {
  it("「みんなの観察の記録」と分かる表示を出し、「ダミー」とは出さない", async () => {
    render(<Battle opponent={{ speciesId: "grey_heron", source: "shared", date: "2026-11-15" }} collection={{ sparrow: entry }} onBack={() => {}} />);
    expect(screen.getByText(/相手は「みんなの観察の記録」のアオサギです（2026-11-15の記録。場所は、約1kmにぼかしています）。勝ち負けはありません/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "スズメ" }));
    await userEvent.click(screen.getByRole("button", { name: "はじめる" }));
    expect(screen.getByText("（みんなの観察の記録）アオサギ")).toBeInTheDocument();
    expect(screen.queryByText(/ダミー/)).toBeNull();
  });

  it("ダミーが相手になった理由があれば、案内を出す", () => {
    render(<Battle opponent={{ ...dummyHeron, notice: "この近くには、まだ記録がありません。" }} collection={{}} onBack={() => {}} />);
    expect(screen.getByText("この近くには、まだ記録がありません。")).toBeInTheDocument();
    expect(screen.getByText(/相手は「ダミー」のアオサギです/)).toBeInTheDocument();
  });
});

describe("Battle: ダミーの鳥との、勝ち負けの無い物語", () => {
  it("ダミーである旨と、勝ち負けが無い旨を、常に出す", () => {
    render(<Battle opponent={dummyHeron} collection={{ sparrow: entry }} onBack={() => {}} />);
    expect(screen.getByText(/相手は「ダミー」のアオサギです（実際の観察ではありません）。勝ち負けはありません/)).toBeInTheDocument();
  });

  it("鳥を捕まえていないときは、バトルできない旨を出す（はじめるは出ない）", () => {
    render(<Battle opponent={dummyHeron} collection={{}} onBack={() => {}} />);
    expect(screen.getByText(/まだ鳥を捕まえていません/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "はじめる" })).toBeNull();
  });

  it("捕まえた鳥から選ぶと、はじめられ、場面を進めて、おわりまで見られる。選びなおせる", async () => {
    render(<Battle opponent={dummyHeron} collection={{ sparrow: entry }} onBack={() => {}} />);
    expect(screen.getByRole("button", { name: "はじめる" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "スズメ" }));
    await userEvent.click(screen.getByRole("button", { name: "はじめる" }));
    expect(screen.getByRole("heading", { name: /1\/6 出会い/ })).toBeInTheDocument();
    for (const title of ["大きさ", "めずらしさ", "動き", "声"]) {
      await userEvent.click(screen.getByRole("button", { name: "つぎへ" }));
      expect(screen.getByRole("heading", { name: new RegExp(title) })).toBeInTheDocument();
    }
    await userEvent.click(screen.getByRole("button", { name: "つぎへ" }));
    expect(screen.getByRole("status")).toHaveTextContent("勝ち負けなく");
    expect(screen.queryByRole("button", { name: "つぎへ" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "鳥を選びなおす" }));
    expect(screen.getByRole("button", { name: "はじめる" })).toBeInTheDocument();
  });

  it("相手の名前に「ダミー」を付けて出す。「地図へもどる」で、戻る", async () => {
    const onBack = vi.fn();
    render(<Battle opponent={dummyHeron} collection={{ sparrow: entry }} onBack={onBack} />);
    await userEvent.click(screen.getByRole("button", { name: "スズメ" }));
    await userEvent.click(screen.getByRole("button", { name: "はじめる" }));
    expect(screen.getByText("（ダミー）アオサギ")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "地図へもどる" }));
    expect(onBack).toHaveBeenCalled();
  });

  it("相手の種IDが不明なら、見つからない旨を出して、戻れる", async () => {
    const onBack = vi.fn();
    render(<Battle opponent={{ speciesId: "nobody", source: "dummy" }} collection={{}} onBack={onBack} />);
    expect(screen.getByText("相手が見つかりませんでした。")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "もどる" }));
    expect(onBack).toHaveBeenCalled();
  });
});
