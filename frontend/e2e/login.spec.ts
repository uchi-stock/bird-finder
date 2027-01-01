import { expect, test, type Page } from "@playwright/test";
import { openApp, shoot } from "./helpers";

// 任意ログイン（#372）。Googleは偽物に差し替え、サーバー（GET /me）も模擬にする。外部へは通信しない
const ME = "https://*.execute-api.ap-northeast-1.amazonaws.com/me";
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization" };

/**
 * クライアントIDと、偽のGoogle（ログインのボタン）を、読み込み後の画面へ入れる。
 * どちらも、メニューを開いたときに読まれるため、読み込み後でよい（偽のGoogleマップとの、順番にも依存しない）
 */
async function fakeGoogle(page: Page, clientId: string): Promise<void> {
  await page.evaluate((id) => {
    let callback: (r: { credential: string }) => void = () => undefined;
    const w = window as unknown as { __birdFinderGoogleClientId: string; google: { accounts?: unknown } };
    w.__birdFinderGoogleClientId = id;
    w.google.accounts = {
      id: {
        initialize: (o: { callback: typeof callback }) => {
          callback = o.callback;
        },
        renderButton: (el: HTMLElement) => {
          const button = document.createElement("button");
          button.className = "menu-item";
          button.textContent = "偽のGoogleのボタン";
          button.onclick = () => callback({ credential: "fake.id.token" });
          el.append(button);
        },
        disableAutoSelect: () => undefined,
      },
    };
  }, clientId);
}

const openMenu = async (page: Page) => {
  await page.getByRole("button", { name: "メニュー" }).click();
  return page.getByRole("dialog", { name: "メニュー" });
};

test("クライアントIDが空なら、メニューに、ログインの表示が出ない", async ({ page }) => {
  await openApp(page);
  await fakeGoogle(page, "");
  const menu = await openMenu(page);
  await expect(menu.getByRole("button", { name: "使い方と注意" })).toBeVisible();
  await expect(menu.getByRole("button", { name: "ログイン", exact: true })).toHaveCount(0);
  await expect(menu.getByRole("button", { name: "ログアウト" })).toHaveCount(0);
});

test("クライアントIDがあれば、ログインとログアウトができる。トークンは端末に残さない", async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const tokens: string[] = [];
  await page.route(ME, (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: CORS });
    tokens.push(r.request().headers()["authorization"] ?? "");
    return r.fulfill({ status: 200, contentType: "application/json", headers: CORS, body: JSON.stringify({ loggedIn: true }) });
  });
  await openApp(page);
  await fakeGoogle(page, "test-client");

  let menu = await openMenu(page);
  await menu.getByRole("button", { name: "ログイン", exact: true }).click();
  await menu.getByRole("button", { name: "偽のGoogleのボタン" }).click();
  await expect(menu.getByRole("button", { name: "ログアウト" })).toBeVisible();
  await expect(menu.getByRole("status").filter({ hasText: "ログインしました" })).toBeVisible();
  expect(tokens).toEqual(["Bearer fake.id.token"]);
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }))).not.toContain("fake.id.token");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
  await menu.getByRole("button", { name: "ログアウト" }).scrollIntoViewIfNeeded();
  await shoot(page, testInfo, "login-signed-in", "メニュー（ログイン中）", { fullPage: false });

  // 開き直しても、ログイン中のまま
  await page.reload();
  await page.waitForSelector("h1");
  await fakeGoogle(page, "test-client");
  menu = await openMenu(page);
  await menu.getByRole("button", { name: "ログアウト" }).click();
  await expect(menu.getByRole("button", { name: "ログイン", exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});
