// Nothing may leave the visitor's computer. These tests use the built site, as visitors get it.
import { expect, test } from "@playwright/test";

const SITE = "http://localhost:4173";
const OTHER = "http://localhost:5173"; // a different website, as far as the browser knows

test("no request goes to any other website while a file is used", async ({ page, context }) => {
  const asked: string[] = [];
  context.on("request", (r) => asked.push(`${r.method()} ${r.url()}`));

  await page.goto(SITE);
  await page.getByRole("button", { name: "Try a sample" }).click();
  await page.locator(".accounts a").first().click();
  await expect(page.locator(".money-map").first()).toBeVisible();
  await page.getByText("See the transfers").first().click();
  await expect(page.getByText(/trained model puts it at/)).toBeVisible({ timeout: 30_000 });
  await page.getByRole("link", { name: "Make a case note" }).click();
  await page.getByRole("link", { name: "How it works" }).click();

  // And once more with a file of the visitor's own.
  await page.goto(SITE);
  await page.locator("#file").setInputFiles("public/samples/sample-transfers.csv");
  await page.getByRole("button", { name: "Find the accounts" }).click();
  await expect(page.locator(".accounts li").first()).toContainText("trained model puts it at", { timeout: 30_000 });
  await page.waitForTimeout(1000);

  // We can see what the worker asks for too. If not, this test would prove nothing.
  expect(asked.some((r) => r.includes(".wasm"))).toBe(true);
  expect(asked.filter((r) => !r.startsWith(`GET ${SITE}/`) && !r.startsWith(`GET blob:${SITE}/`))).toEqual([]);
});

test("the browser blocks outside requests from the page and from the worker", async ({ page }) => {
  await page.goto(SITE);
  await page.getByRole("button", { name: "Try a sample" }).click();
  await expect(page.locator(".accounts")).toBeVisible();

  const tryToLeak = (address: string) =>
    new Promise<string>((done) => {
      addEventListener("securitypolicyviolation", (e) => done(`blocked by ${(e as SecurityPolicyViolationEvent).effectiveDirective}`));
      fetch(address, { mode: "no-cors" }).then(() => done("it got out"), () => setTimeout(() => done("failed for another reason"), 1000));
    });

  expect(await page.evaluate(tryToLeak, OTHER)).toBe("blocked by connect-src");
  expect(page.workers().length).toBe(1);
  expect(await page.workers()[0]!.evaluate(tryToLeak, OTHER)).toBe("blocked by connect-src");
});
