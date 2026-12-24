import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { NowPlaying } from "../hooks/useCallPlayer";
import { PlayStatus } from "./PlayStatus";

// 鳴き声再生の状態表示。useCallPlayerの状態遷移は別テストで検証済みで、
// ここでは状態ごとの文言と、再生中に出典・ライセンスを必ず出すことを固定する
const base: NowPlaying = { id: "sp1", name: "ツグミ", status: "loading" };

describe("PlayStatus: 鳴き声再生の状態表示", () => {
  it("取得中・オフライン・音源なし・失敗で、それぞれ理由が分かる文言を出す", () => {
    const cases: [NowPlaying["status"], RegExp][] = [
      ["loading", /ツグミの音源を探しています/],
      ["offline", /オフラインのため、ツグミの鳴き声は再生できません/],
      ["none", /ツグミの音源は見つかりませんでした/],
      ["error", /ツグミの鳴き声を再生できませんでした（音量・マナーモードを確認してください）/],
    ];
    for (const [status, text] of cases) {
      const { unmount } = render(<PlayStatus now={{ ...base, status }} />);
      expect(screen.getByText(text)).toBeTruthy();
      unmount();
    }
  });

  it("再生中は再タップ停止の案内と出典リンク（別タブ・noreferrer）を出す", () => {
    render(
      <PlayStatus
        now={{
          ...base,
          status: "playing",
          info: { src: "https://example.com/call.ogg", pageUrl: "https://commons.wikimedia.org/wiki/File:Call.ogg", title: "Call.ogg", credit: "撮影者A", license: "CC BY 4.0" },
        }}
      />
    );
    expect(screen.getByText(/もう一度タップで停止/)).toBeTruthy();
    expect(screen.getByText(/音源: 撮影者A ／ CC BY 4\.0/)).toBeTruthy();
    const link = screen.getByRole("link", { name: "出典(Commons)" }) as HTMLAnchorElement;
    expect(link.href).toBe("https://commons.wikimedia.org/wiki/File:Call.ogg");
    expect(link.target).toBe("_blank");
    expect(link.rel).toContain("noreferrer");
  });

  it("iNaturalistの音源は、出典をCommonsと表示しない（#230）", () => {
    const info = { src: "https://static.inaturalist.org/sounds/1.mp3", pageUrl: "https://www.inaturalist.org/observations/1", title: "観察 1", credit: "録音者A", license: "CC BY 4.0" };
    render(<PlayStatus now={{ ...base, status: "playing", info }} />);
    expect(screen.getByRole("link", { name: "出典(iNaturalist)" })).toHaveAttribute("href", info.pageUrl);
  });

  it("出典者・ライセンスが不明な音源でも、空欄にせず不明であることを出す", () => {
    render(
      <PlayStatus
        now={{
          ...base,
          status: "playing",
          info: { src: "https://example.com/call.ogg", pageUrl: "https://commons.wikimedia.org/wiki/File:Call.ogg", title: "Call.ogg" },
        }}
      />
    );
    expect(screen.getByText(/音源: 不明 ／ ライセンスはリンク先/)).toBeTruthy();
  });
});
