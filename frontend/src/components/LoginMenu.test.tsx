import { act, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LoginMenu } from "./LoginMenu";

// Googleは偽物（window.google.accounts.id）に差し替える。外部へは通信しない
type Callback = (r: { credential?: string }) => void;
const globals = globalThis as unknown as { __birdFinderGoogleClientId?: string; google: Record<string, unknown> };
let callback: Callback;
const disableAutoSelect = vi.fn();
const fetchMock = vi.fn();

function fakeGoogle() {
  return {
    id: {
      initialize: (o: { client_id: string; callback: Callback }) => {
        callback = o.callback;
      },
      renderButton: (el: HTMLElement) => {
        const button = document.createElement("button");
        button.textContent = "偽物のGoogleボタン";
        el.append(button);
      },
      disableAutoSelect,
    },
  };
}

beforeEach(() => {
  localStorage.clear();
  globals.__birdFinderGoogleClientId = "test-client";
  globals.google.accounts = fakeGoogle();
  disableAutoSelect.mockReset();
  fetchMock.mockReset().mockResolvedValue({ status: 200 });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  delete globals.__birdFinderGoogleClientId;
  delete globals.google.accounts;
  vi.unstubAllGlobals();
});

const openGoogleButton = async () => {
  fireEvent.click(screen.getByRole("button", { name: "ログイン" }));
  await act(async () => {});
};
const signIn = async (credential?: string) => {
  await act(async () => callback({ credential }));
};

describe("LoginMenu", () => {
  it("クライアントIDが空なら、何も出さない", () => {
    globals.__birdFinderGoogleClientId = "";
    const { container } = render(<LoginMenu />);
    expect(container.innerHTML).toBe("");
  });

  it("差し替えが無ければ、設定の値（未設定＝空）が使われ、何も出さない", () => {
    delete globals.__birdFinderGoogleClientId;
    const { container } = render(<LoginMenu />);
    expect(container.innerHTML).toBe("");
  });

  it("ログインできて、トークンは端末に保存せず、開き直してもログイン中。ログアウトで戻る", async () => {
    const view = render(<LoginMenu />);
    await openGoogleButton();
    expect(screen.getByRole("button", { name: "偽物のGoogleボタン" })).toBeTruthy();
    await signIn("header.payload.sig");
    expect(screen.getByRole("button", { name: "ログアウト" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("ログインしました");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/me$/);
    expect(init.headers).toEqual({ Authorization: "Bearer header.payload.sig" });
    expect(Object.values({ ...localStorage }).join()).not.toContain("header.payload.sig");

    view.unmount();
    render(<LoginMenu />);
    fireEvent.click(screen.getByRole("button", { name: "ログアウト" }));
    expect(disableAutoSelect).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "ログイン" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("ログアウトしました");
  });

  it("Googleのスクリプトが無い状態でログアウトしても、例外にしない", async () => {
    localStorage.setItem("bird-finder:signed-in:v1", "1");
    delete globals.google.accounts;
    render(<LoginMenu />);
    fireEvent.click(screen.getByRole("button", { name: "ログアウト" }));
    expect(screen.getByRole("button", { name: "ログイン" })).toBeTruthy();
  });

  it("サーバーが拒否したら、ログインせず、理由を出して、やり直せる", async () => {
    fetchMock.mockResolvedValue({ status: 401 });
    render(<LoginMenu />);
    await openGoogleButton();
    await signIn("bad");
    expect(screen.getByRole("status").textContent).toBe("ログインできませんでした");
    expect(screen.getByRole("button", { name: "ログイン" })).toBeTruthy();
    expect(localStorage.getItem("bird-finder:signed-in:v1")).toBeNull();
  });

  it("通信に失敗したら、通信の確認を促す", async () => {
    fetchMock.mockRejectedValue(new TypeError("offline"));
    render(<LoginMenu />);
    await openGoogleButton();
    await signIn("x");
    expect(screen.getByRole("status").textContent).toBe("ログインできませんでした（通信を確認してください）");
  });

  it("Googleから値が返らなければ、サーバーへ送らない", async () => {
    render(<LoginMenu />);
    await openGoogleButton();
    await signIn(undefined);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toBe("ログインできませんでした");
  });

  it("Googleのスクリプトを読み込めなければ、理由を出して、「ログイン」に戻る", async () => {
    delete globals.google.accounts;
    let script: HTMLScriptElement | undefined;
    render(<LoginMenu />);
    const append = vi.spyOn(document.head, "append").mockImplementation((...nodes) => {
      script = nodes[0] as HTMLScriptElement;
    });
    await openGoogleButton();
    await act(async () => script?.onerror?.(new Event("error")));
    expect(screen.getByRole("status").textContent).toBe("Googleのログインを読み込めませんでした");
    expect(screen.getByRole("button", { name: "ログイン" })).toBeTruthy();
    append.mockRestore();
  });

  it("StrictMode（効果が2回動く）でも、Googleのボタンは1つ", async () => {
    render(
      <StrictMode>
        <LoginMenu />
      </StrictMode>,
    );
    await openGoogleButton();
    expect(screen.getAllByRole("button", { name: "偽物のGoogleボタン" })).toHaveLength(1);
  });
});
