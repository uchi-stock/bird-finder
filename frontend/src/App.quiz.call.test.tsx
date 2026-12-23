import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchCallAudio, gotoTab, playAudio, renderAppNoWait, setupAppTests, stopAudio, unlockAudio } from "./testApp";
import { answerFirst, nextLabel, openQuiz } from "./quizTestUtils";
import { SPECIES } from "./options";

vi.mock("./callAudio", async () => (await import("./testApp")).callAudioMock);
vi.mock("./location", async () => (await import("./testApp")).locationMock);
vi.mock("./photo", async () => (await import("./testApp")).photoMock);

setupAppTests();

describe("App: クイズ（鳴き声を聞いて、写真から選ぶ）", () => {
  const startCall = async () => {
    await openQuiz();
    await userEvent.click(screen.getByRole("button", { name: /鳴き声を聞いて、写真から選ぶ/ }));
    await screen.findByRole("group", { name: "写真の選択肢" });
  };
  const playButton = () => screen.getByRole("button", { name: /鳴き声を聞く|もう一度聞く|止める|音源を探しています/ });

  beforeEach(() => {
    vi.useRealTimers();
  });

  it("名前は出さず、問題が出たら自動で鳴き声が再生される。解錠はタップの中で、音源を探すより前に行う（#123）", async () => {
    await openQuiz();
    await userEvent.click(screen.getByRole("button", { name: /鳴き声を聞いて、写真から選ぶ/ }));
    expect(unlockAudio).toHaveBeenCalledTimes(1);
    await screen.findByRole("group", { name: "写真の選択肢" });
    expect(unlockAudio.mock.invocationCallOrder[0]).toBeLessThan(fetchCallAudio.mock.invocationCallOrder[0]);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("この鳴き声の鳥は？");
    // ボタンを押さなくても、再生が始まる
    await waitFor(() => expect(playAudio).toHaveBeenCalledWith("https://u/a.mp3", expect.any(Function)));
    expect(playAudio).toHaveBeenCalledTimes(1);
    expect(unlockAudio.mock.invocationCallOrder[0]).toBeLessThan(playAudio.mock.invocationCallOrder[0]);
    // 再生中は「止める」になり、押すと停止する。終わると「もう一度聞く」になり、聞き直せる
    await userEvent.click(screen.getByRole("button", { name: /止める/ }));
    expect(stopAudio).toHaveBeenCalled();
    await waitFor(() => expect(playButton()).toBeEnabled());
    await userEvent.click(playButton());
    expect(playAudio).toHaveBeenCalledTimes(2);
  });

  it("再生が終わると、ボタンは「もう一度聞く」になる。次の問題でも、自動で再生される", async () => {
    await startCall();
    await waitFor(() => expect(playAudio).toHaveBeenCalledTimes(1));
    act(() => (playAudio.mock.calls[0][1] as () => void)()); // 再生の終了
    expect(await screen.findByRole("button", { name: /もう一度聞く/ })).toBeEnabled();
    await answerFirst();
    const unlocks = unlockAudio.mock.calls.length;
    await userEvent.click(screen.getByRole("button", { name: nextLabel(0) }));
    expect(unlockAudio.mock.calls.length).toBeGreaterThan(unlocks); // 「次へ」のタップで解錠する
    await waitFor(() => expect(playAudio).toHaveBeenCalledTimes(2));
  });

  it("音源が見つからない鳥は飛ばして別の問題にし、10問遊べる。回答後に音源の出典が出る", async () => {
    // 最初の問題の音源だけ見つからない（確実に飛ばされる）。以降は、すべて見つかる
    fetchCallAudio.mockReset().mockResolvedValue({ src: "https://u/a.mp3", pageUrl: "https://c/File:a", title: "a.ogg", credit: "録音者A", license: "CC BY 4.0" });
    fetchCallAudio.mockResolvedValueOnce(null);
    await startCall();
    let skipped = false;
    for (let i = 0; i < 10; i++) {
      await waitFor(() => expect(playButton()).toBeEnabled());
      skipped ||= screen.queryByText(/音源が見つからなかったので/) !== null;
      await answerFirst();
      if (i === 0) expect(screen.getByText(/音源: Wikimedia Commons（録音: 録音者A ／ CC BY 4\.0）/)).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: nextLabel(i) }));
    }
    expect(screen.getByText(/\/ 10 問正解/)).toBeInTheDocument();
    // 音源が見つからなかった問題は、実際に飛ばされている
    expect(skipped).toBe(true);
  });

  it("すべての音源が見つからなければ、止まらずに案内を出す", async () => {
    fetchCallAudio.mockResolvedValue(null);
    await openQuiz();
    await userEvent.click(screen.getByRole("button", { name: /鳴き声を聞いて、写真から選ぶ/ }));
    expect(await screen.findByText(/問題を作れませんでした/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /鳴き声を聞いて、写真から選ぶ/ })).toBeInTheDocument();
  });

  it("音源の取得が失敗しても、止まらずに次の問題へ進む", async () => {
    fetchCallAudio.mockRejectedValueOnce(new Error("net")).mockResolvedValue({ src: "https://u/a.mp3", pageUrl: "https://c/File:a", title: "a.ogg" });
    await startCall();
    await waitFor(() => expect(playButton()).toBeEnabled());
    expect(screen.getByRole("group", { name: "写真の選択肢" })).toBeInTheDocument();
  });

  it("自動再生できなかったら、案内を出してボタン再生へ戻す（音量・マナーモード）", async () => {
    playAudio.mockRejectedValueOnce(new Error("NotAllowedError"));
    await startCall();
    expect(await screen.findByText(/自動で再生できませんでした/)).toBeInTheDocument();
    await waitFor(() => expect(playButton()).toBeEnabled());
    expect(playButton()).toHaveTextContent("鳴き声を聞く");
    await userEvent.click(playButton()); // ボタンなら、再生できる
    expect(playAudio).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/自動で再生できませんでした/)).toBeNull();
  });

  it("オフラインでは、鳴き声のクイズを選べず、理由を出す", async () => {
    const onLine = vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    try {
      // オフラインでは環境の判定をしないため、判定を待たずに開く
      await renderAppNoWait();
      await gotoTab(/クイズ/);
      expect(screen.getByRole("button", { name: /鳴き声を聞いて、写真から選ぶ/ })).toBeDisabled();
      expect(screen.getByText(/オフラインでは使えません/)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /名前を見て、写真から選ぶ/ })).toBeEnabled();
    } finally {
      onLine.mockRestore();
    }
  });

  it("鳴き声のクイズの成績は、名前のクイズとは別に保存される", async () => {
    await startCall();
    for (let i = 0; i < 10; i++) {
      await waitFor(() => expect(playButton()).toBeEnabled());
      await answerFirst();
      await userEvent.click(screen.getByRole("button", { name: nextLabel(i) }));
    }
    const stored = JSON.parse(localStorage.getItem("bird-finder:quiz:v1") ?? "{}");
    expect(stored.best).toBe(0);
    expect(typeof stored.bestCall).toBe("number");
  });
});

describe("App: クイズ（写真を見て、鳴き声から選ぶ）（#175）", () => {
  const AUDIO = { src: "https://u/a.mp3", pageUrl: "https://c/File:a", title: "a.ogg", credit: "録音者A", license: "CC BY 4.0" };
  const startPhotoCall = async () => {
    await openQuiz();
    await userEvent.click(screen.getByRole("button", { name: /写真を見て、鳴き声から選ぶ/ }));
    await screen.findByRole("list", { name: "鳴き声の選択肢" });
  };
  const rows = () => within(screen.getByRole("list", { name: "鳴き声の選択肢" })).getAllByRole("listitem");
  const ready = () => waitFor(() => expect(within(rows()[0]).getByRole("button", { name: /鳴き声1を聞く/ })).toBeEnabled());

  beforeEach(() => {
    vi.useRealTimers();
    fetchCallAudio.mockReset().mockResolvedValue(AUDIO);
  });

  it("写真と4つの鳴き声の選択肢が出る。回答前は、鳥の名前が出ない", async () => {
    await startPhotoCall();
    await ready();
    expect(rows()).toHaveLength(4);
    for (const s of SPECIES) expect(within(screen.getByRole("list", { name: "鳴き声の選択肢" })).queryByText(s.name_ja)).toBeNull();
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("この鳥の鳴き声は？");
  });

  it("鳴き声を押すと再生し、解錠はタップの中で行う。もう一度押すと止める。自動では再生しない", async () => {
    await startPhotoCall();
    await ready();
    expect(playAudio).not.toHaveBeenCalled();
    await userEvent.click(within(rows()[1]).getByRole("button", { name: /鳴き声2を聞く/ }));
    expect(unlockAudio).toHaveBeenCalled();
    expect(playAudio).toHaveBeenCalledWith(AUDIO.src, expect.any(Function));
    stopAudio.mockClear();
    await userEvent.click(within(rows()[1]).getByRole("button", { name: /鳴き声2を止める/ }));
    expect(stopAudio).toHaveBeenCalled();
  });

  it("選ぶと、正解・不正解と、各鳴き声の鳥の名前、音源の出典が出る。次へで進む", async () => {
    await startPhotoCall();
    await ready();
    await userEvent.click(within(rows()[0]).getByRole("button", { name: /鳴き声1を選ぶ/ }));
    expect(screen.getByText(/正解！|ざんねん/)).toBeInTheDocument();
    expect(screen.getAllByText(/の音源: Wikimedia Commons（録音: 録音者A ／ CC BY 4\.0）/)).toHaveLength(4);
    expect(within(screen.getByRole("list", { name: "鳴き声の選択肢" })).getAllByText(/./).length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole("button", { name: "次へ" }));
    expect(screen.getByText(/2 \/ 10 問/)).toBeInTheDocument();
  });

  it("1つでも音源が見つからない問題は飛ばして別の問題にし、10問遊べる。成績は別に保存される", async () => {
    fetchCallAudio.mockResolvedValueOnce(null);
    await startPhotoCall();
    for (let i = 0; i < 10; i++) {
      await ready();
      await userEvent.click(within(rows()[0]).getByRole("button", { name: /鳴き声1を選ぶ/ }));
      await userEvent.click(screen.getByRole("button", { name: nextLabel(i) }));
    }
    expect(screen.getByText(/\/ 10 問正解/)).toBeInTheDocument();
    const stored = JSON.parse(localStorage.getItem("bird-finder:quiz:v1") ?? "{}");
    expect(stored.best).toBe(0);
    expect(typeof stored.bestPhotoCall).toBe("number");
  });

  it("すべての音源が見つからなければ、止まらずに案内を出す", async () => {
    fetchCallAudio.mockResolvedValue(null);
    await openQuiz();
    await userEvent.click(screen.getByRole("button", { name: /写真を見て、鳴き声から選ぶ/ }));
    expect(await screen.findByText(/問題を作れませんでした/, undefined, { timeout: 4000 })).toBeInTheDocument();
  });

  it("オフラインでは選べない", async () => {
    const onLine = vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    try {
      await renderAppNoWait();
      await gotoTab(/クイズ/);
      expect(screen.getByRole("button", { name: /写真を見て、鳴き声から選ぶ/ })).toBeDisabled();
    } finally {
      onLine.mockRestore();
    }
  });
});
