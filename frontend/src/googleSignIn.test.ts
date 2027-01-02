import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// スクリプトは実際には読み込まず、追加された要素のonload・onerrorを、テストから呼ぶ
const globals = globalThis as unknown as { google: Record<string, unknown> };
const added: HTMLScriptElement[] = [];
// 読み込みの状態は、モジュールが持つため、テストごとに読み込み直す
let loadGoogleId: typeof import("./googleSignIn").loadGoogleId;

beforeEach(async () => {
  vi.resetModules();
  ({ loadGoogleId } = await import("./googleSignIn"));
});

function interceptScripts() {
  vi.spyOn(document.head, "append").mockImplementation((...nodes) => {
    added.push(nodes[0] as HTMLScriptElement);
  });
}

afterEach(() => {
  added.length = 0;
  delete globals.google.accounts;
  vi.restoreAllMocks();
});

const fakeId = { initialize: () => undefined, renderButton: () => undefined };

describe("loadGoogleId", () => {
  it("読み込みに失敗したら理由つきで失敗し、次は読み込み直せる", async () => {
    interceptScripts();
    const first = loadGoogleId();
    added[0].onerror?.(new Event("error"));
    await expect(first).rejects.toThrow("Googleのログインを読み込めませんでした");

    // 読み込めたが、必要な機能が無い
    const second = loadGoogleId();
    added[1].onload?.(new Event("load"));
    await expect(second).rejects.toThrow("この端末では、Googleのログインを使えません");

    const third = loadGoogleId();
    expect(added[2].src).toBe("https://accounts.google.com/gsi/client");
    globals.google.accounts = { id: fakeId };
    added[2].onload?.(new Event("load"));
    await expect(third).resolves.toBe(fakeId);
  });

  it("読み込み中にもう一度呼ばれても、スクリプトは1つだけ", async () => {
    interceptScripts();
    const first = loadGoogleId();
    const second = loadGoogleId();
    expect(added).toHaveLength(1);
    globals.google.accounts = { id: fakeId };
    added[0].onload?.(new Event("load"));
    await expect(Promise.all([first, second])).resolves.toEqual([fakeId, fakeId]);
  });

  it("すでに読み込まれていれば、スクリプトを追加しない", async () => {
    interceptScripts();
    globals.google.accounts = { id: fakeId };
    await expect(loadGoogleId()).resolves.toBe(fakeId);
    expect(added).toHaveLength(0);
  });
});
