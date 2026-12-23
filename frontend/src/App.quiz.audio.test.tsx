import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchCallAudio, playAudio, setupAppTests, stopAudio, unlockAudio, usePhoto } from "./testApp";
import { answerFirst, choices, nextLabel, openQuiz, start } from "./quizTestUtils";
import { SPECIES } from "./options";
import { buildRound, seededRng } from "./domain/quiz";

vi.mock("./callAudio", async () => (await import("./testApp")).callAudioMock);
vi.mock("./location", async () => (await import("./testApp")).locationMock);
vi.mock("./photo", async () => (await import("./testApp")).photoMock);

setupAppTests();

describe("App: クイズで正解したら、鳴き声を再生する（#173）", () => {
  beforeEach(() => {
    vi.useRealTimers();
  });
  // 名前のクイズ・状況のクイズの両方で、同じ動き
  const kinds: [string, RegExp][] = [
    ["名前", /名前を見て、写真から選ぶ/],
    ["状況", /状況を読んで、写真から選ぶ/],
  ];
  for (const [label, button] of kinds) {
    it(`${label}のクイズ: 正解のときだけ、その鳥の鳴き声を再生する。解錠は、回答のタップの中で行う`, async () => {
      await openQuiz();
      await userEvent.click(screen.getByRole("button", { name: button }));
      await screen.findByRole("group", { name: "写真の選択肢" });
      expect(playAudio).not.toHaveBeenCalled(); // 問題が出ただけでは、再生しない（鳴き声のクイズとは違う）
      let correct = 0;
      for (let i = 0; i < 10; i++) {
        const unlocks = unlockAudio.mock.calls.length;
        const plays = playAudio.mock.calls.length;
        const ok = await answerFirst();
        if (ok) {
          correct++;
          expect(unlockAudio.mock.calls).toHaveLength(unlocks + 1); // 正解のタップで解錠する
          await waitFor(() => expect(playAudio.mock.calls).toHaveLength(plays + 1));
          expect(playAudio).toHaveBeenLastCalledWith("https://u/a.mp3", expect.any(Function));
        } else {
          await new Promise((r) => setTimeout(r, 30)); // 不正解では、遅れても再生されないことを確かめる
          expect(playAudio.mock.calls).toHaveLength(plays);
        }
        await userEvent.click(screen.getByRole("button", { name: nextLabel(i) }));
      }
      expect(playAudio).toHaveBeenCalledTimes(correct);
      expect(screen.getByText(/\/ 10 問正解/)).toBeInTheDocument();
    });
  }
  it("回答後に、鳴き声を聞くボタンと出典が出る。不正解でも、聞ける", async () => {
    await openQuiz();
    await userEvent.click(screen.getByRole("button", { name: /名前を見て、写真から選ぶ/ }));
    await screen.findByRole("group", { name: "写真の選択肢" });
    await answerFirst();
    const listen = await screen.findByRole("button", { name: /鳴き声を聞く|もう一度聞く|止める/ });
    expect(screen.getByRole("link", { name: /音源: Wikimedia Commons/ })).toBeInTheDocument();
    stopAudio.mockClear();
    const plays = playAudio.mock.calls.length;
    if (/止める/.test(listen.textContent ?? "")) {
      await userEvent.click(listen); // 再生中なら、止められる
      expect(stopAudio).toHaveBeenCalled();
    } else {
      await userEvent.click(listen); // 再生していなければ、聞ける
      expect(playAudio.mock.calls).toHaveLength(plays + 1);
    }
  });
  it("次へ進むと、再生を止める。次の問題へ、遅れて再生が始まらない", async () => {
    let resolveAudio!: (v: unknown) => void;
    fetchCallAudio.mockReset().mockReturnValue(new Promise((r) => (resolveAudio = r)));
    await openQuiz();
    await userEvent.click(screen.getByRole("button", { name: /名前を見て、写真から選ぶ/ }));
    await screen.findByRole("group", { name: "写真の選択肢" });
    // 正解するまで進める（音源の取得が終わっていない間に、次へ進む）
    for (let i = 0; i < 9; i++) {
      const ok = await answerFirst();
      await userEvent.click(screen.getByRole("button", { name: nextLabel(i) }));
      if (ok) break;
    }
    resolveAudio({ src: "https://u/late.mp3", pageUrl: "https://c/File:late", title: "late.ogg" });
    await new Promise((r) => setTimeout(r, 30));
    expect(playAudio).not.toHaveBeenCalledWith("https://u/late.mp3", expect.any(Function)); // 次の問題へ進んだあとに、遅れて再生されない
  });
  it("音源が見つからなくても、正解の表示と、クイズの進行は崩れない", async () => {
    fetchCallAudio.mockReset().mockResolvedValue(null);
    await openQuiz();
    await userEvent.click(screen.getByRole("button", { name: /名前を見て、写真から選ぶ/ }));
    await screen.findByRole("group", { name: "写真の選択肢" });
    for (let i = 0; i < 10; i++) {
      await answerFirst();
      expect(screen.queryByRole("button", { name: /鳴き声を聞く|もう一度聞く/ })).toBeNull();
      await userEvent.click(screen.getByRole("button", { name: nextLabel(i) }));
    }
    expect(playAudio).not.toHaveBeenCalled();
    expect(screen.getByText(/\/ 10 問正解/)).toBeInTheDocument();
  });
});

describe("App: クイズで正解したら、詳細を開いて捕まえられる（#213）", () => {
  const AUDIO = { src: "https://u/a.mp3", pageUrl: "https://c/File:a", title: "a.ogg", credit: "録音者A", license: "CC BY 4.0" };
  // 出題の乱数の種（開始時刻）を固定して、最初の問題を、テストの側でも計算し、正解の選択肢を知る
  const firstQuestion = (kind: "name" | "photoCall") => buildRound(SPECIES, { rng: seededRng(1), count: 10, kind })[0];
  const withFixedSeed = async (fn: () => Promise<void>) => {
    const spy = vi.spyOn(Date, "now").mockReturnValue(1);
    try {
      await fn();
    } finally {
      spy.mockRestore();
    }
  };
  const nameOf = (id: string) => SPECIES.find((s) => s.species_id === id)!.name_ja;

  beforeEach(() => {
    vi.useRealTimers();
    fetchCallAudio.mockReset().mockResolvedValue(AUDIO);
    usePhoto.mockReturnValue({ thumbnail: "https://u/330px-a.jpg", pageUrl: "https://w/x" }); // 詳細を開く🔍は、写真があるときに出る
  });

  it("名前のクイズで正解すると、詳細に、捕まえるボタンが出て、捕まえると図鑑に載る", async () => {
    await openQuiz();
    const q = firstQuestion("name");
    await withFixedSeed(start);
    await userEvent.click(choices()[q.choiceIds.indexOf(q.answerId)]);
    expect(screen.getByText(/写真をタップして詳細を開くと、捕まえられます/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: `${nameOf(q.answerId)}の写真を拡大` }));
    const dialog = await screen.findByRole("dialog", { name: `${nameOf(q.answerId)}の詳細` });
    await userEvent.click(within(dialog).getByRole("button", { name: "捕まえる" }));
    await waitFor(() => expect(localStorage.getItem("bird-finder:collection:v1") ?? "").toContain(q.answerId), { timeout: 4000 });
  });

  it("名前のクイズで不正解のときは、詳細は開けるが、捕まえるボタンは出ない", async () => {
    await openQuiz();
    const q = firstQuestion("name");
    await withFixedSeed(start);
    const wrong = q.choiceIds.findIndex((id) => id !== q.answerId);
    await userEvent.click(choices()[wrong]);
    expect(screen.queryByText(/写真をタップして詳細を開くと、捕まえられます/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: `${nameOf(q.answerId)}の写真を拡大` }));
    const dialog = await screen.findByRole("dialog", { name: `${nameOf(q.answerId)}の詳細` });
    expect(within(dialog).queryByRole("button", { name: /捕まえる/ })).toBeNull();
  });

  it("写真→鳴き声のクイズでも、正解すると、詳細に、捕まえるボタンが出る。不正解では出ない", async () => {
    await openQuiz();
    const q = firstQuestion("photoCall");
    await withFixedSeed(async () => {
      await userEvent.click(screen.getByRole("button", { name: /写真を見て、鳴き声から選ぶ/ }));
      await screen.findByRole("list", { name: "鳴き声の選択肢" });
    });
    await waitFor(() => expect(screen.getByRole("button", { name: /鳴き声1を聞く/ })).toBeEnabled());
    await userEvent.click(screen.getByRole("button", { name: `鳴き声${q.choiceIds.indexOf(q.answerId) + 1}を選ぶ` }));
    await userEvent.click(screen.getByRole("button", { name: `${nameOf(q.answerId)}の写真を拡大` }));
    const dialog = await screen.findByRole("dialog", { name: `${nameOf(q.answerId)}の詳細` });
    expect(within(dialog).getByRole("button", { name: "捕まえる" })).toBeInTheDocument();
  });
});
