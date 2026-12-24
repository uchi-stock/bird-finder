import { expect, test, type Page } from "@playwright/test";
import { gotoTab, openApp, shoot } from "./helpers";

// 地図タブの「近くの鳥とバトル」（#366）。現在地と、記録の取得は、模擬にする
const HERE = { latitude: 35.66, longitude: 139.54 };
const API = "https://*.execute-api.ap-northeast-1.amazonaws.com/**";
const record = (speciesId: string, lat: number) => ({ speciesId, date: "2026-11-15", lat, lon: 139.54 });

/** 記録の取得を模擬し、呼ばれたURLを集める */
async function mockRecords(page: Page, items: object[]): Promise<string[]> {
  const requested: string[] = [];
  await page.route(API, (r) => {
    requested.push(r.request().url());
    return r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ items }) });
  });
  return requested;
}

/** スズメを捕まえた状態で、地図タブを開き、「近くの鳥とバトル」を押す。画面のエラーを集めて返す */
async function pressNearby(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem("bird-finder:collection:v1", JSON.stringify({ sparrow: { firstAt: "2026-11-01T00:00:00.000Z", count: 1 } })));
  await openApp(page);
  await gotoTab(page, /地図/);
  const button = page.getByRole("button", { name: "近くの鳥とバトル" });
  await expect(button).toBeVisible();
  const box = await button.boundingBox();
  expect(box && box.height >= 44).toBe(true);
  await button.click();
  return errors;
}

/** 鳥を選んで、物語を最後まで進め、地図へ戻る */
async function playToEnd(page: Page): Promise<void> {
  await page.getByRole("button", { name: "スズメ" }).click();
  await page.getByRole("button", { name: "はじめる" }).click();
  await expect(page.getByRole("heading", { name: /1\/6 出会い/ })).toBeVisible();
  for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "つぎへ" }).click();
  await expect(page.getByRole("status").filter({ hasText: "勝ち負けなく" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
  await page.getByRole("button", { name: "地図へもどる" }).click();
  await expect(page.getByRole("button", { name: "近くの鳥とバトル" })).toBeVisible();
}

test.describe("近くの鳥とバトル（現在地を許可）", () => {
  test.use({ geolocation: HERE, permissions: ["geolocation"] });

  test("近くの記録が相手になり、「みんなの観察の記録」と表示され、最後まで進められる。遠い記録は選ばれない", async ({ page }, testInfo) => {
    // アオサギは約100m、マガモは約3km離れている。約1km以内にあるときは、そこからだけ選ぶ
    const requested = await mockRecords(page, [record("mallard", 35.687), record("grey_heron", 35.661)]);
    const errors = await pressNearby(page);
    await expect(page.getByText(/相手は「みんなの観察の記録」のアオサギです/)).toBeVisible();
    // 取得は、1回だけ。9区画の番号だけを送る
    expect(requested).toHaveLength(1);
    expect(new URL(requested[0]).searchParams.get("tiles")?.split(",")).toHaveLength(9);
    await expect(page.getByText(/ダミー/)).toHaveCount(0);
    await shoot(page, testInfo, "nearby-battle-shared", "近くの鳥とバトル（みんなの観察の記録）", { fullPage: false });
    await playToEnd(page);
    expect(errors).toEqual([]);
  });

  test("近くに記録が無ければ、案内を出し、ダミーで始まる", async ({ page }, testInfo) => {
    await mockRecords(page, []);
    const errors = await pressNearby(page);
    await expect(page.getByText(/この近くには、まだ記録がありません/)).toBeVisible();
    await expect(page.getByText(/相手は「ダミー」の.*です（実際の観察ではありません）/)).toBeVisible();
    await shoot(page, testInfo, "nearby-battle-dummy", "近くの鳥とバトル（ダミー）", { fullPage: false });
    await playToEnd(page);
    expect(errors).toEqual([]);
  });

  test("通信に失敗しても、例外なく、案内を出し、ダミーで始まる", async ({ page }) => {
    await page.route(API, (r) => r.abort());
    const errors = await pressNearby(page);
    await expect(page.getByText(/みんなの観察を取得できませんでした.*ダミーの鳥が、相手になります/)).toBeVisible();
    await expect(page.getByText(/相手は「ダミー」の/)).toBeVisible();
    expect(errors).toEqual([]);
  });
});

test("近くの鳥とバトル: 現在地が許可されていなくても、例外なく、案内を出し、ダミーで始まる", async ({ page }) => {
  const requested = await mockRecords(page, []);
  const errors = await pressNearby(page);
  await expect(page.getByText(/位置情報が許可されていません。ダミーの鳥が、相手になります/)).toBeVisible();
  await expect(page.getByText(/相手は「ダミー」の/)).toBeVisible();
  expect(requested).toHaveLength(0);
  expect(errors).toEqual([]);
});
