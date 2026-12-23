import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { usePhoto, section, chips, chip, firstCard, tapTarget, renderApp, setupAppTests, openMenu } from "./testApp";

vi.mock("./callAudio", async () => (await import("./testApp")).callAudioMock);
vi.mock("./location", async () => (await import("./testApp")).locationMock);
vi.mock("./photo", async () => (await import("./testApp")).photoMock);

setupAppTests();

describe("App: 基本表示", () => {
  it("タイトルを表示し、バージョン・更新日時はメニューの中にある", async () => {
    await renderApp();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("とりのめ");
    expect(screen.queryByText(/v0\.0\.0-test/)).toBeNull();
    await openMenu();
    expect(screen.getByText(/v0\.0\.0-test/)).toBeInTheDocument();
  });
  it("開いた直後は、現在の時間帯（朝）に合う鳥を最大4件出す", async () => {
    await renderApp();
    expect(within(screen.getByRole("list")).getAllByRole("listitem").length).toBeLessThanOrEqual(4);
    expect(chip("時間帯", "朝")).toHaveClass("on");
  });
  it("入力を全て外すと案内を出し、候補は出さない", async () => {
    await renderApp();
    await userEvent.click(chip("時間帯", "朝"));
    expect(screen.getByText(/1つ以上入力すると/)).toBeInTheDocument();
  });
  it("入力の順序は 環境 → 時間帯 → 場所 → 行動 → 大きさ → 羽の色 → 鳴き声（#186）", async () => {
    await renderApp();
    const order = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    const titles = ["周辺の環境（複数可）", "時間帯", "どこで見たか", "行動（複数可）", "大きさ", "羽の色（複数可）", "鳴き声（オノマトペ）"];
    expect(titles.map((t) => order.indexOf(t))).toEqual([...titles.keys()].map((i) => order.indexOf(titles[0]) + i));
  });
});

describe("App: 候補の表示", () => {
  it("大きさを選ぶと最大4件の候補を出し、検索結果は画像と近さの段階だけを表示する（詳細・理由は出さない）", async () => {
    await renderApp();
    await userEvent.click(within(section("大きさ")).getByRole("button", { name: "2" }));
    const items = within(screen.getByRole("list")).queryAllByRole("listitem");
    expect(items.length).toBeLessThanOrEqual(4);
    expect(items.length).toBeGreaterThan(0);
    for (const li of items) {
      expect(li.querySelector(".badge")).toHaveTextContent(/かなり近い|近い|候補のひとつ/);
      expect(within(li).queryByText(/一致:/)).toBeNull();
      expect(within(li).queryByText(/鳴き声:/)).toBeNull();
      expect(li.textContent).not.toMatch(/[%％]/); // 確率（パーセント）としては表示しない
    }
    expect(screen.queryByText(/確率ではありません/)).toBeNull(); // 注意文言は「ⓘ」のモーダルへ移した
  });
  it("写真がある鳥は画像だけ（名前は出さない）。写真が無い鳥は、枠に名前を出して見分けられるようにする", async () => {
    usePhoto.mockReturnValue({ thumbnail: "https://u/330px-a.jpg", pageUrl: "https://w/x" });
    await renderApp();
    await userEvent.click(within(section("大きさ")).getByRole("button", { name: "2" }));
    const withPhoto = within(screen.getByRole("list")).getAllByRole("listitem")[0];
    expect(withPhoto.querySelector(".photo img")).not.toBeNull();
    expect(withPhoto.querySelector(".empty-name")).toBeNull();
    usePhoto.mockReturnValue(null);
    await userEvent.click(within(section("大きさ")).getByRole("button", { name: "3" })); // 再描画
    const noPhoto = within(screen.getByRole("list")).getAllByRole("listitem")[0];
    expect(noPhoto.querySelector(".empty-name")).toHaveTextContent(/.+/);
  });
  it("詳細は拡大表示に出る: 名前・近さ・説明・鳴き声・一致／不一致／未入力の理由", async () => {
    await renderApp();
    await userEvent.click(within(section("大きさ")).getByRole("button", { name: "2" }));
    fireEvent.click(firstCard());
    const box = document.querySelector(".lightbox") as HTMLElement;
    expect(box.querySelector(".lightbox-name")).toHaveTextContent(/.+/);
    expect(box.querySelector(".badge")).toHaveTextContent(/かなり近い|近い|候補のひとつ/);
    expect(within(box).getAllByText(/鳴き声:/).length).toBeGreaterThan(0);
    expect(within(box).getByText(/一致:/)).toBeInTheDocument();
    expect(within(box).getByText(/未入力:/)).toBeInTheDocument();
  });
  it("鳴き声が一致する鳥が無ければ、無理に出さず案内する", async () => {
    await renderApp();
    await userEvent.type(screen.getByPlaceholderText(/ホーホケキョ/), "ゾゾゾゾ");
    expect(screen.getByText(/近い鳥が見つかりませんでした/)).toBeInTheDocument();
  });
  it("オノマトペで鳥が出る（ホーホケキョ → ウグイス）", async () => {
    await renderApp();
    await userEvent.type(screen.getByPlaceholderText(/ホーホケキョ/), "ホーホケキョ");
    expect(screen.getByText("ウグイス")).toBeInTheDocument();
  });
  it("入力をクリアすると候補が消える", async () => {
    await renderApp();
    await userEvent.type(screen.getByPlaceholderText(/ホーホケキョ/), "ホーホケキョ");
    await userEvent.click(screen.getByRole("button", { name: "入力をクリア" }));
    expect(screen.queryByText("ウグイス")).toBeNull();
  });
});

describe("App: 前の回答で後続の選択肢を絞る", () => {
  it("住宅街を選ぶと、場所に水辺・草むらが出ない", async () => {
    await renderApp();
    await userEvent.click(chip("周辺の環境", "住宅街"));
    const places = chips("どこで見たか").join(",");
    expect(places).not.toMatch(/水辺・水面/);
    expect(places).not.toMatch(/草むら/);
    expect(places).toMatch(/建物や屋根/);
  });
  it("空を選ぶと飛ぶが自動で選ばれ、選択肢は飛ぶ・鳴くのみ", async () => {
    await renderApp();
    await userEvent.click(chip("どこで見たか", "空"));
    expect(chips("行動")).toEqual(["飛ぶ・滑空する", "鳴く・歌う"]);
    expect(chip("行動", "飛ぶ")).toHaveClass("on");
  });
  it("空から地面へ変えると、自動で入った飛ぶが外れる", async () => {
    await renderApp();
    await userEvent.click(chip("どこで見たか", "空"));
    await userEvent.click(chip("どこで見たか", "地面の上"));
    expect(chips("行動")).not.toContain("飛ぶ・滑空する");
  });
  it("環境を変えて選べなくなった場所は自動で解除される", async () => {
    await renderApp();
    await userEvent.click(chip("どこで見たか", "水辺・水面"));
    await userEvent.click(chip("周辺の環境", "住宅街"));
    await waitFor(() => expect(chip("どこで見たか", "地面の上")).not.toHaveClass("on"));
    expect(chips("どこで見たか").join(",")).not.toMatch(/水辺・水面/);
  });
  it("時間帯は現在時刻から自動で選ばれ、もう一度押すと解除できる", async () => {
    await renderApp();
    const on = within(section("時間帯")).getAllByRole("button").filter((b) => b.classList.contains("on"));
    expect(on).toHaveLength(1);
    await userEvent.click(on[0]);
    expect(within(section("時間帯")).queryAllByRole("button").filter((b) => b.classList.contains("on"))).toHaveLength(0);
  });
});

describe("App: 鳴き声が聞こえなかった", () => {
  it("選ぶとオノマトペ欄が無効になり、入力済みの文字は消える。聞こえない種が出る", async () => {
    await renderApp();
    await userEvent.type(screen.getByPlaceholderText(/ホーホケキョ/), "チチチ");
    await userEvent.click(screen.getByRole("button", { name: "鳴き声は聞こえなかった" }));
    const input = screen.getByPlaceholderText(/ホーホケキョ/);
    expect(input).toBeDisabled();
    expect(input).toHaveValue("");
    fireEvent.click(firstCard()); // 理由は拡大表示（詳細）に出る
    expect(within(document.querySelector(".lightbox") as HTMLElement).getAllByText(/鳴き声（聞こえない）/).length).toBeGreaterThan(0);
  });
  it("もう一度押すと解除できる", async () => {
    await renderApp();
    const btn = screen.getByRole("button", { name: "鳴き声は聞こえなかった" });
    await userEvent.click(btn);
    await userEvent.click(btn);
    expect(screen.getByPlaceholderText(/ホーホケキョ/)).toBeEnabled();
  });
  it("夕方に空を飛ぶ小さな影で、鳴き声が聞こえなければコウモリが出る", async () => {
    vi.setSystemTime(new Date(2026, 5, 15, 18, 0, 0));
    await renderApp();
    await userEvent.click(chip("どこで見たか", "空"));
    await userEvent.click(within(section("大きさ")).getByRole("button", { name: "1" }));
    await userEvent.click(screen.getByRole("button", { name: "鳴き声は聞こえなかった" }));
    expect(screen.getByText("アブラコウモリ")).toBeInTheDocument();
    fireEvent.click(tapTarget(screen.getByText("アブラコウモリ").closest("li") as HTMLElement)); // 説明は拡大表示（詳細）に出る
    expect(within(document.querySelector(".lightbox") as HTMLElement).getByText(/鳥ではなくコウモリ/)).toBeInTheDocument();
  });
});
