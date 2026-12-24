// How the site looks: words must be easy to read, and buttons must be easy to tap.
import { expect, test, type Page } from "@playwright/test";

const SITE = "http://localhost:4173";

/** Words that are too pale to read, and buttons or links that are too small to tap. */
const faults = (page: Page) => page.evaluate(() => {
  const numbers = (color: string) => (color.match(/[\d.]+/g) ?? []).map(Number);
  const light = (color: number[]) => {
    const [r, g, b] = color.map((c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const behind = (e: Element | null): number[] => {
    for (; e; e = e.parentElement) {
      const color = numbers(getComputedStyle(e).backgroundColor);
      if (color[3] !== 0) return color.slice(0, 3);
    }
    return [255, 255, 255];
  };
  const found: string[] = [];
  for (const e of document.querySelectorAll("body *")) {
    const size = e.getBoundingClientRect();
    if (size.width < 2 || size.height < 2 || e.closest("svg")) continue;
    if ([...e.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())) {
      const both = [light(numbers(getComputedStyle(e).color).slice(0, 3)), light(behind(e))];
      const contrast = (Math.max(...both) + 0.05) / (Math.min(...both) + 0.05);
      if (contrast < 4.5) found.push(`too pale (${contrast.toFixed(1)}): ${e.textContent}`);
    }
    // Links inside a sentence are as tall as the sentence, and that is fine.
    const inSentence = e.matches("p a") && !e.matches(".row a, .back a");
    if (e.matches("a:not(.skip), button, summary, select, label.drop, fieldset label") && !inSentence && size.height < 43.5) {
      found.push(`too small to tap (${Math.round(size.height)} pixels): ${e.textContent}`);
    }
  }
  return found;
});

test("every page is easy to read and easy to tap on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto(SITE);
  await expect(page.getByText("The tools are loaded")).toBeVisible();
  expect(await faults(page)).toEqual([]);
  for (const name of ["How it works", "Results", "Privacy"]) {
    const link = page.locator(".top").getByRole("link", { name });
    await link.click();
    await expect(link).toHaveAttribute("aria-current", "page");
    expect(await faults(page)).toEqual([]);
  }
  await page.locator(".name").click();
  await expect(page.locator("[aria-current]")).toHaveCount(0);
  await page.locator("#file").setInputFiles("public/samples/sample-transfers.csv");
  await expect(page.getByRole("button", { name: "Find the accounts" })).toBeVisible();
  expect(await faults(page)).toEqual([]);
  await page.getByRole("button", { name: "Find the accounts" }).click();
  await expect(page.locator(".accounts")).toBeVisible();
  expect(await faults(page)).toEqual([]);
  await page.locator(".accounts a").first().click();
  await expect(page.locator(".time-bars").first()).toBeVisible();
  expect(await faults(page)).toEqual([]);
  await page.getByLabel("Look further").check();
  await page.getByRole("link", { name: "Make a case note" }).click();
  await expect(page.locator(".note-page")).toBeVisible();
  expect(await faults(page)).toEqual([]);
});
