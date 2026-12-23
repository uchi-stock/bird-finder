import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { VOICE_MAX_LENGTH } from "./options";
import { detectHabitats, section, labelOf, chips, chip, renderApp, setupAppTests, openHelp, openMenu } from "./testApp";

vi.mock("./callAudio", async () => (await import("./testApp")).callAudioMock);
vi.mock("./location", async () => (await import("./testApp")).locationMock);
vi.mock("./photo", async () => (await import("./testApp")).photoMock);

setupAppTests();

describe("App: 行動の選択肢と絵文字", () => {
  it("行動は6つ（飛ぶは空のときだけ）: 泳ぐ／水の中に立つ・歩く／止まる・立つ・歩く／鳴く／採食／羽繕い", async () => {
    await renderApp();
    expect(chips("行動")).toEqual(["泳ぐ", "水の中に立つ・歩く", "止まる・立つ・歩く", "鳴く・歌う", "採食する・つつく", "羽繕いする"]);
  });
  it("見えない（声だけ）を選ぶと、行動の欄は出さない。戻すと出る（#186）", async () => {
    await renderApp();
    await userEvent.click(chip("どこで見たか", "見えない（声だけ）"));
    expect(screen.queryByRole("heading", { name: /^行動/ })).toBeNull();
    await userEvent.click(chip("どこで見たか", "見えない（声だけ）")); // もう一度押して解除
    expect(screen.getByRole("heading", { name: /^行動/ })).toBeInTheDocument();
    expect(chip("行動", "鳴く")).not.toHaveClass("on");
  });
  it("地面の上では、泳ぐ・水の中に立つ・歩くを出さない", async () => {
    await renderApp();
    await userEvent.click(chip("どこで見たか", "地面の上"));
    const behaviors = chips("行動");
    expect(behaviors).not.toContain("泳ぐ");
    expect(behaviors).not.toContain("水の中に立つ・歩く");
    expect(behaviors).toContain("止まる・立つ・歩く");
  });
  it("水辺・水面では、泳ぐと水の中に立つ・歩くを選べる", async () => {
    await renderApp();
    await userEvent.click(chip("どこで見たか", "水辺・水面"));
    expect(chips("行動")).toEqual(expect.arrayContaining(["泳ぐ", "水の中に立つ・歩く"]));
  });
  it("絵文字は読み上げ対象外（aria-hidden）で、各ボタンに付いている", async () => {
    await renderApp();
    for (const title of ["周辺の環境", "どこで見たか", "行動", "鳴き声", "大きさ", "時間帯"]) {
      for (const b of within(section(title)).getAllByRole("button")) {
        expect(b.querySelector('.emoji[aria-hidden="true"]'), `${title}: ${labelOf(b)}`).not.toBeNull();
      }
    }
    expect(screen.getByRole("button", { name: /現在地から判定する/ }).querySelector(".emoji")).not.toBeNull();
    await openMenu();
    const menu = within(screen.getByRole("dialog", { name: "メニュー" }));
    expect(menu.getByRole("button", { name: "探す" }).querySelector(".emoji")).not.toBeNull();
    expect(menu.getByRole("button", { name: /図鑑 0\/44/ }).querySelector(".emoji")).not.toBeNull();
  });
});

describe("App: 現在地から周辺環境", () => {
  it("現在地から環境を判定できたら、環境と時間帯の次（3枚目）から始まる（#186）", async () => {
    detectHabitats.mockResolvedValue(["waterside"]);
    await renderApp();
    expect(screen.getByRole("button", { name: "3. どこで見たか" })).toHaveClass("cur");
    expect(screen.getByText(/3\/7 どこで見たか/)).toBeInTheDocument();
  });
  it("現在地を判定できなければ、1枚目から始まる", async () => {
    detectHabitats.mockResolvedValue([]);
    await renderApp();
    expect(screen.getByRole("button", { name: "1. 周辺の環境" })).toHaveClass("cur");
  });
  it("起動時に現在地から環境を判定して初期値にする", async () => {
    detectHabitats.mockResolvedValue(["waterside"]);
    await renderApp();
    expect(chip("周辺の環境", "川辺")).toHaveClass("on");
    // 判定できたときの案内は画面に出さない（ⓘのモーダルに載せた）
    expect(screen.queryByText(/違う場合はタップで修正/)).toBeNull();
  });
  it("判定できなければ手動選択を促す", async () => {
    detectHabitats.mockResolvedValue([]);
    await renderApp();
    expect(screen.getByText(/判定できませんでした/)).toBeInTheDocument();
  });
  it("失敗時は原因を表示し、ボタンで再試行できる", async () => {
    detectHabitats.mockRejectedValueOnce(new Error("位置情報の利用が許可されていません"));
    await renderApp();
    expect(screen.getByText("位置情報の利用が許可されていません")).toBeInTheDocument();
    detectHabitats.mockResolvedValue(["urban"]);
    await userEvent.click(screen.getByRole("button", { name: /現在地から判定する/ }));
    await waitFor(() => expect(chip("周辺の環境", "住宅街")).toHaveClass("on"));
  });
  it("Error以外が投げられても既定の文言を表示する", async () => {
    detectHabitats.mockRejectedValueOnce("x");
    await renderApp();
    expect(screen.getByText("現在地を取得できませんでした")).toBeInTheDocument();
  });
});

describe("App: 見えない（声だけ）のとき、行動・大きさ・羽の色は回答不要（#88・#99・#186）", () => {
  const dots = () => screen.getAllByRole("button", { name: /^\d\. / }).map((b) => b.getAttribute("aria-label"));
  it("選ぶと、行動・大きさ・羽の色のカードを出さず（4枚になる）、入力済みの値は消える。別の場所へ変えると戻る", async () => {
    await renderApp();
    await userEvent.click(chip("大きさ", "2"));
    await userEvent.click(chip("羽の色", "茶"));
    expect(chip("大きさ", "2")).toHaveAttribute("aria-pressed", "true");
    expect(dots()).toHaveLength(7);
    await userEvent.click(chip("どこで見たか", "見えない（声だけ）"));
    expect(dots()).toEqual(["1. 周辺の環境", "2. 時間帯", "3. どこで見たか", "4. 鳴き声"]);
    expect(screen.queryByRole("heading", { name: /^大きさ/ })).toBeNull();
    expect(screen.queryByRole("heading", { name: /^羽の色/ })).toBeNull();
    expect(screen.queryByText(/不明として扱います/)).toBeNull(); // 案内も不要（カード自体が無い）
    await userEvent.click(chip("どこで見たか", "見えない（声だけ）")); // もう一度押して解除
    expect(dots()).toHaveLength(7);
    expect(chip("大きさ", "2")).toHaveAttribute("aria-pressed", "false");
    expect(chip("羽の色", "茶")).toHaveAttribute("aria-pressed", "false");
  });
  it("見えない（声だけ）を選ぶと、大きさ・羽の色のカードが減り、枚数が合う", async () => {
    await renderApp();
    await userEvent.click(chip("どこで見たか", "見えない（声だけ）"));
    expect(dots()).toEqual(["1. 周辺の環境", "2. 時間帯", "3. どこで見たか", "4. 鳴き声"]);
  });
  it("現在位置の表示は、カードの枚数を超えない", async () => {
    await renderApp();
    await userEvent.click(screen.getByRole("button", { name: "7. 鳴き声" })); // 7枚目へ
    await userEvent.click(screen.getByRole("button", { name: "3. どこで見たか" }));
    await userEvent.click(chip("どこで見たか", "見えない（声だけ）"));
    expect(screen.getByText(/\d\/4 /)).toBeInTheDocument();
  });
});

describe("App: 補足の案内はモーダルにまとめる", () => {
  it("環境の判定結果・場所の絞り込み・自動選択の案内は画面に出さず、ⓘのモーダルにある", async () => {
    detectHabitats.mockResolvedValue(["waterside"]);
    await renderApp();
    await userEvent.click(chip("どこで見たか", "空"));
    expect(screen.queryByText(/選んだ環境にある場所だけ/)).toBeNull();
    expect(screen.queryByText(/自動で選んでいます/)).toBeNull();
    await openHelp();
    const dialog = screen.getByRole("dialog", { name: "使い方と注意" });
    expect(within(dialog).getByText(/違う場合はタップで修正できます/)).toBeInTheDocument();
    expect(within(dialog).getByText(/その環境にある場所だけ/)).toBeInTheDocument();
    expect(within(dialog).getByText(/自動で選ばれます/)).toBeInTheDocument();
  });
});

describe("App: 検索は常に今をもとにする（#100）", () => {
  it("「季節を判定に使う」のチェックと観察日の入力は無い", async () => {
    await renderApp();
    expect(screen.queryByLabelText(/季節を判定に使う/)).toBeNull();
    expect(screen.queryByText("観察日")).toBeNull();
    expect(document.querySelector('input[type="date"]')).toBeNull();
    expect(screen.getByRole("heading", { name: "時間帯" })).toBeInTheDocument();
  });
});

describe("App: 入口の切替ボタンは出さない（#125）", () => {
  it("「鳴き声から／姿から／両方」のボタンが無く、常に7枚のカードが出る", async () => {
    await renderApp();
    expect(screen.queryByRole("group", { name: "何をもとに探すか" })).toBeNull();
    expect(screen.queryByRole("button", { name: /鳴き声から|姿から/ })).toBeNull();
    expect(screen.getAllByRole("button", { name: /^\d\. / })).toHaveLength(7);
    expect(screen.getByRole("heading", { name: /鳴き声（オノマトペ）/ })).toBeInTheDocument();
  });
  it("オノマトペで探せる", async () => {
    await renderApp();
    fireEvent.change(screen.getByPlaceholderText(/ホーホケキョ/), { target: { value: "ホーホケキョ" } });
    expect(await screen.findByText("ウグイス")).toBeInTheDocument();
  });
});

describe("App: 条件の横スライド", () => {
  it("条件が7枚のカードに分かれ、現在位置と回答済みが分かる", async () => {
    await renderApp();
    const dots = screen.getAllByRole("button", { name: /^\d\. / });
    expect(dots).toHaveLength(7);
    expect(dots[0]).toHaveClass("cur");
    expect(dots[1]).toHaveClass("done"); // 時間帯（2枚目）は現在時刻で回答済み
    await userEvent.click(chip("大きさ", "2"));
    expect(screen.getByRole("button", { name: "5. 大きさ" })).toHaveClass("done");
  });
  it("点をタップするとそのカードへ移動し、現在位置の表示が変わる", async () => {
    await renderApp();
    await userEvent.click(screen.getByRole("button", { name: "4. 行動" }));
    expect(screen.getByRole("button", { name: "4. 行動" })).toHaveClass("cur");
    expect(screen.getByText(/4\/7 行動/)).toBeInTheDocument();
  });
  it("スライドしたら、スクロール位置に応じて現在位置が変わる", async () => {
    await renderApp();
    const steps = document.querySelector(".steps") as HTMLElement;
    Object.defineProperty(steps, "scrollWidth", { configurable: true, value: 700 });
    Object.defineProperty(steps, "scrollLeft", { configurable: true, value: 200 });
    fireEvent.scroll(steps);
    expect(screen.getByRole("button", { name: "3. どこで見たか" })).toHaveClass("cur");
  });
  it("幅が取れない環境ではスクロールしても現在位置を変えない", async () => {
    await renderApp();
    fireEvent.scroll(document.querySelector(".steps") as HTMLElement);
    expect(screen.getByRole("button", { name: "1. 周辺の環境" })).toHaveClass("cur");
  });
});

describe("App: 鳴き声の入力欄の長さの上限（#353）", () => {
  it("長い文字列を貼り付けても、上限（100文字）で切られる。上限までの入力は、そのまま入る", async () => {
    await renderApp();
    const input = screen.getByPlaceholderText(/ホーホケキョ/) as HTMLInputElement;
    await userEvent.click(input);
    await userEvent.paste("ホ".repeat(5000));
    expect(input.value).toHaveLength(VOICE_MAX_LENGTH);
    await userEvent.clear(input);
    await userEvent.paste("ホーホケキョ ケキョケキョ");
    expect(input.value).toBe("ホーホケキョ ケキョケキョ");
  });
});
