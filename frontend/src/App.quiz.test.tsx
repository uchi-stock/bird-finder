import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchPhoto, openMenu, playAudio, setupAppTests } from "./testApp";
import { answerFirst, choices, nextLabel, openQuiz, shownName, start } from "./quizTestUtils";
import { SPECIES } from "./options";

vi.mock("./callAudio", async () => (await import("./testApp")).callAudioMock);
vi.mock("./location", async () => (await import("./testApp")).locationMock);
vi.mock("./photo", async () => (await import("./testApp")).photoMock);

setupAppTests();

describe("App: クイズ", () => {
  beforeEach(() => {
    vi.useRealTimers();
  });

  it("メニューからクイズを開き、はじめるを押すと、名前と4枚の写真の選択肢が出る", async () => {
    await openQuiz();
    await openMenu();
    expect(within(screen.getByRole("dialog", { name: "メニュー" })).getByRole("button", { name: /クイズ/ })).toHaveAttribute("aria-current", "page");
    await userEvent.click(screen.getByRole("button", { name: "閉じる" }));
    await start();
    expect(SPECIES.map((s) => s.name_ja)).toContain(shownName());
    expect(choices()).toHaveLength(4);
  });

  it("選択肢のラベルに鳥の名前を入れない（読み上げで答えが漏れない）", async () => {
    await openQuiz();
    await start();
    const name = shownName();
    for (const b of choices()) {
      expect(b.getAttribute("aria-label")).toMatch(/^選択肢\d$/);
      expect(b.getAttribute("aria-label")).not.toContain(name);
    }
  });

  it("回答すると、正解・不正解を文字でも示し、正解の鳥の詳細が出る。次へで進む", async () => {
    await openQuiz();
    await start();
    await answerFirst();
    const feedback = screen.getByRole("status");
    expect(feedback.textContent).toMatch(/正解！|ざんねん/);
    expect(choices().some((b) => b.getAttribute("aria-label")?.includes("（正解）"))).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: "次へ" }));
    expect(screen.getByText(/2 \/ 10 問/)).toBeInTheDocument();
  });

  it("10問終わると結果が出て、正答数が保存される。もう一度で最初から遊べる", async () => {
    await openQuiz();
    await start();
    for (let i = 0; i < 10; i++) {
      await answerFirst();
      await userEvent.click(screen.getByRole("button", { name: nextLabel(i) }));
    }
    expect(screen.getByRole("heading", { name: "結果" })).toBeInTheDocument();
    expect(screen.getByText(/\/ 10 問正解/)).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem("bird-finder:quiz:v1") ?? "null")).toMatchObject({ best: expect.any(Number) });
    await userEvent.click(screen.getByRole("button", { name: "もう一度" }));
    await screen.findByRole("group", { name: "写真の選択肢" });
    expect(screen.getByText(/1 \/ 10 問/)).toBeInTheDocument();
  });

  it("写真を取得できない鳥は、正解にも選択肢にも出さない", async () => {
    const failing = new Set(SPECIES.slice(0, 30).map((s) => s.name_ja));
    fetchPhoto.mockImplementation(async (n: string) => (failing.has(n) ? null : { thumbnail: "https://upload.wikimedia.org/x/a.jpg", pageUrl: "https://x" }));
    await openQuiz();
    await start();
    expect(failing.has(shownName())).toBe(false);
  });

  it("写真が1枚も取得できないと、案内を出し、もう一度できる", async () => {
    fetchPhoto.mockResolvedValue(null);
    await openQuiz();
    await userEvent.click(screen.getByRole("button", { name: /名前を見て、写真から選ぶ/ }));
    expect(await screen.findByText(/問題を作れませんでした/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /名前を見て、写真から選ぶ/ })).toBeInTheDocument();
  });

  it("保存できない環境でも、クイズは動く", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    await openQuiz();
    await start();
    for (let i = 0; i < 10; i++) {
      await answerFirst();
      await userEvent.click(screen.getByRole("button", { name: nextLabel(i) }));
    }
    expect(screen.getByRole("heading", { name: "結果" })).toBeInTheDocument();
    vi.restoreAllMocks();
  });

  it("間違えた鳥は成績に記録され、正解した鳥は記録から消える", async () => {
    await openQuiz();
    await start();
    const wrongNames: string[] = [];
    for (let i = 0; i < 10; i++) {
      const name = shownName();
      if (!(await answerFirst())) wrongNames.push(name);
      await userEvent.click(screen.getByRole("button", { name: nextLabel(i) }));
    }
    const stored = JSON.parse(localStorage.getItem("bird-finder:quiz:v1") ?? "{}");
    const ids = wrongNames.map((n) => SPECIES.find((s) => s.name_ja === n)!.species_id).sort();
    expect(Object.keys(stored.wrong).sort()).toEqual(ids);
  });

  it("復習では、間違えた鳥が最初の問題に出る", async () => {
    const wrong = SPECIES.slice(0, 3);
    localStorage.setItem("bird-finder:quiz:v1", JSON.stringify({ best: 4, bestCall: 0, wrong: Object.fromEntries(wrong.map((s) => [s.species_id, 1])) }));
    await openQuiz();
    expect(screen.getByText(/最高: 名前 4問正解/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "間違えた鳥を復習（3種）" }));
    await screen.findByRole("group", { name: "写真の選択肢" });
    const firstThree: string[] = [];
    for (let i = 0; i < 3; i++) {
      firstThree.push(shownName());
      await answerFirst();
      await userEvent.click(screen.getByRole("button", { name: "次へ" }));
    }
    expect(firstThree.sort()).toEqual(wrong.map((s) => s.name_ja).sort());
  });
});

describe("App: クイズ（状況を読んで、写真から選ぶ）（#128）", () => {
  beforeEach(() => {
    vi.useRealTimers();
  });
  const startSituation = async () => {
    await openQuiz();
    await userEvent.click(screen.getByRole("button", { name: /状況を読んで、写真から選ぶ/ }));
    await screen.findByRole("group", { name: "写真の選択肢" });
  };
  it("名前は出さず、手がかり3つと4枚の写真が出る。回答後に決め手と正解が出る。音は使わない", async () => {
    await startSituation();
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("この状況にあてはまる鳥は？");
    expect(document.querySelectorAll(".quiz-clues li")).toHaveLength(3);
    expect(choices()).toHaveLength(4);
    expect(playAudio).not.toHaveBeenCalled();
    await answerFirst();
    expect(screen.getByText(/決め手:/)).toBeInTheDocument();
    expect(screen.getByText(/すべてにあてはまります/)).toBeInTheDocument();
  });
  it("1ラウンド（10問）遊べて、状況の成績が保存される", async () => {
    await startSituation();
    for (let i = 0; i < 10; i++) {
      await answerFirst();
      await userEvent.click(screen.getByRole("button", { name: nextLabel(i) }));
    }
    expect(screen.getByText(/\/ 10 問正解/)).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem("bird-finder:quiz:v1") ?? "{}")).toHaveProperty("bestSituation");
  });
});
