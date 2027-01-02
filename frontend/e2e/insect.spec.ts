import { expect, test, type Page } from "@playwright/test";
import { gotoTab, openApp, shoot } from "./helpers";

// 生きものの種別（鳥・昆虫）の切り替え（#378）

const SIZES = [
  { name: "iphone14", width: 390, height: 844 },
  { name: "iphoneSE", width: 375, height: 667 },
];
const INSECT_NAMES = /アブラゼミ|ミンミンゼミ|ツクツクボウシ|エンマコオロギ|オオスズメバチ/;

const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
const kindButton = (page: Page, name: "鳥" | "昆虫") => page.getByRole("group", { name: "生きものの切り替え" }).getByRole("button", { name, exact: true });
const switchTo = async (page: Page, name: "鳥" | "昆虫") => {
  await page.getByRole("button", { name: "メニュー" }).click();
  await kindButton(page, name).click();
};
const step = (page: Page, title: string) => page.locator("section.step", { has: page.getByRole("heading", { name: title }) });

for (const size of SIZES) {
  test.describe(`鳥と昆虫の切り替え ${size.name}`, () => {
    test.use({ viewport: { width: size.width, height: size.height }, serviceWorkers: "block" });

    test.beforeEach(async ({ page }) => {
      // 見本の昆虫は、冬には出ないため、月を8月に固定する
      await page.addInitScript(() => {
        Date.prototype.getMonth = () => 7;
      });
      await openApp(page);
    });

    test("切り替えると、探すは昆虫だけになり、毒のある種に「触らない」が出て、「見つけた」で記録できる", async ({ page }, testInfo) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.getByRole("button", { name: "メニュー" }).click();
      await shoot(page, testInfo, `${size.name}-insect-1-menu`, `生きものの切り替え（${size.name}）`, { fullPage: false });
      await kindButton(page, "昆虫").click();
      await expect(page.locator(".kind-badge")).toHaveText(/昆虫/);
      expect(await page.locator(".dots button").count()).toBe(6);
      const header = await page.locator(".app-header").boundingBox();
      expect(header && header.height <= 60).toBe(true);

      await page.click("button[aria-label='4. 大きさ']");
      await step(page, "大きさ").getByRole("button", { name: "4" }).click();
      await page.click("button[aria-label='5. 色']");
      await step(page, "色（複数可）").getByRole("button", { name: "黄" }).click();
      const wasp = page.locator(".results li .photo img[alt='オオスズメバチ']");
      await expect(wasp).toBeVisible();
      await noSideScroll(page);
      await shoot(page, testInfo, `${size.name}-insect-2-results`, `昆虫の候補（${size.name}）`, { fullPage: false });

      await wasp.click();
      const detail = page.getByRole("dialog", { name: "オオスズメバチの詳細" });
      await expect(detail.getByText("触らない")).toBeVisible();
      await detail.getByText("触らない").scrollIntoViewIfNeeded();
      await shoot(page, testInfo, `${size.name}-insect-3-detail`, `毒のある虫の詳細（${size.name}）`, { fullPage: false });
      await detail.getByRole("button", { name: "見つけた", exact: true }).click();
      await expect(detail.getByText("見つけた！")).toBeVisible();
      await expect(detail.getByRole("button", { name: "また見つけた" })).toBeVisible();
      expect(errors).toEqual([]);
    });

    test("図鑑とクイズは昆虫だけになり、開き直しても昆虫のままで、鳥へ戻せる", async ({ page }, testInfo) => {
      await switchTo(page, "昆虫");
      await gotoTab(page, /図鑑/);
      await expect(page.getByText("0 / 5 種を見つけた")).toBeVisible();
      await page.getByRole("button", { name: "全種の一覧" }).click();
      await expect(page.locator(".sp-row")).toHaveCount(5);
      await expect(page.locator(".sp-row .photo img").first()).toBeVisible();
      await noSideScroll(page);
      await shoot(page, testInfo, `${size.name}-insect-4-dex`, `昆虫の一覧（${size.name}）`, { fullPage: false });

      await page.reload();
      await expect(page.locator(".kind-badge")).toBeVisible();
      await gotoTab(page, /クイズ/);
      await page.getByRole("button", { name: "名前を見て、写真から選ぶ" }).click();
      await expect(page.locator(".quiz-name")).toHaveText(INSECT_NAMES);
      await expect(page.locator(".quiz-choice")).toHaveCount(4);
      await noSideScroll(page);

      await switchTo(page, "鳥");
      await expect(page.locator(".kind-badge")).toHaveCount(0);
      await gotoTab(page, /図鑑/);
      await expect(page.getByText("0 / 44 種を捕まえた")).toBeVisible();
    });
  });
}
