import { describe, expect, it } from "vitest";
import { stripTags } from "./html";

describe("stripTags", () => {
  it("タグを取り除く。置き換える文字も指定できる", () => {
    expect(stripTags("<a href='x'>名前</a>")).toBe("名前");
    expect(stripTags("a<br>b<i>c</i>", " ")).toBe("a b c ");
  });
  it("タグが無ければ、そのまま返す", () => {
    expect(stripTags("")).toBe("");
    expect(stripTags("撮影者 A")).toBe("撮影者 A");
  });
  it("閉じる「>」が無い「<」は、そのまま残す（正規表現のときと同じ）", () => {
    expect(stripTags("a < b")).toBe("a < b");
    expect(stripTags("x<y>z<w")).toBe("xz<w");
  });
  it("「<」の中の「<」も、最初の「>」までを1つのタグとして取り除く（正規表現のときと同じ）", () => {
    expect(stripTags("<a <b>c")).toBe("c");
  });
  it("「>」が無い長い入力でも、すぐ終わる（線形）", () => {
    const long = "<".repeat(50000);
    const t0 = performance.now();
    expect(stripTags(long)).toBe(long);
    expect(performance.now() - t0).toBeLessThan(1000);
  });
});
