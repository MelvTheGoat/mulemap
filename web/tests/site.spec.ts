// What a visitor does, from the first screen to one account.
import { expect, test } from "@playwright/test";

const SITE = "http://localhost:4173";

test("a visitor can go from the sample to a reason, using only the keyboard", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));

  await page.goto(SITE);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Drop in your transfers");
  await page.getByRole("button", { name: "Try a sample" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("accounts worth checking");

  await page.keyboard.press("Tab");
  await expect(page.locator(".accounts a").first()).toBeFocused();
  const name = await page.locator(".accounts strong").first().innerText();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
  await expect(page.locator(".names.in li").last()).toContainText("others");
  await expect(page.getByRole("heading", { name: "What could make this innocent" })).toBeVisible();

  // The address must not hold the account name, because browsers keep a history.
  expect(page.url()).not.toContain(name.split(" ")[0]!);
  await page.goBack();
  await expect(page.locator(".accounts")).toBeVisible();
  expect(problems).toEqual([]);
});

// A very small phone, a common one, a very big one, and a small one turned sideways.
for (const width of [320, 390, 430, 667]) test(`every page fits a phone that is ${width} pixels wide`, async ({ page }) => {
  await page.setViewportSize({ width, height: 844 });
  const extra = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  await page.goto(SITE);
  expect(await extra()).toBe(0);
  await page.getByRole("button", { name: "Try a sample" }).click();
  await expect(page.locator(".accounts")).toBeVisible();
  expect(await extra()).toBe(0);
  const count = await page.locator(".accounts a").count();
  for (let i = 0; i < count; i++) {
    await page.locator(".accounts a").nth(i).click();
    await expect(page.locator(".money-map").first()).toBeVisible();
    expect(await extra()).toBe(0);
    await page.goBack();
  }
  for (const [link, title] of [["How it works", "How it works"], ["Results", "Results, with the bad ones"], ["Privacy", "Your file stays with you"]] as const) {
    await page.locator(".top").getByRole("link", { name: link }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    expect(await extra()).toBe(0);
  }
});

test("the trained model answers after the list, and a mark and a note reach the case note", async ({ page }) => {
  await page.goto(SITE);
  await page.getByRole("button", { name: "Try a sample" }).click();
  await page.locator(".accounts a").first().click();
  await expect(page.getByText(/trained model puts it at \d+ of \d+/)).toBeVisible();
  await page.getByLabel("Look further").check();
  await page.getByLabel("Note").fill("Asked the branch.");
  await page.getByRole("link", { name: "Make a case note" }).click();
  await expect(page.locator(".note-page")).toContainText("Look further. Asked the branch.");
  await expect(page.getByRole("heading", { name: "Decision, written by a person" })).toBeVisible();
  // It must fit on one sheet of paper.
  await page.emulateMedia({ media: "print" });
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString("latin1");
  expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
  await page.emulateMedia({ media: "screen" });
  await page.goBack();
  await page.goBack();
  await expect(page.locator(".accounts .mark")).toHaveText("Look further");
});

test("opening an old link with no file loaded shows the first screen", async ({ page }) => {
  await page.goto(`${SITE}/#/account/3`);
  await expect(page.getByRole("button", { name: "Try a sample" })).toBeVisible();
});

test("a visitor can find who to email about a problem", async ({ page }) => {
  await page.goto(SITE);
  await expect(page.locator("footer").getByRole("link", { name: "mlvyn.t@gmail.com" })).toHaveAttribute("href", /^mailto:/);
  await page.goto(`${SITE}/#/privacy`);
  await expect(page.locator("main").getByRole("link", { name: "mlvyn.t@gmail.com" })).toBeVisible();
});
