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
  await expect(page.getByText(/trained model puts it at/)).toBeVisible();
  await page.getByRole("link", { name: "Make a case note" }).click();
  await page.getByRole("link", { name: "How it works" }).click();

  // And once more with a file of the visitor's own.
  await page.goto(SITE);
  await page.locator("#file").setInputFiles("public/samples/sample-transfers.csv");
  await page.getByRole("button", { name: "Find the accounts" }).click();
  await page.locator(".accounts a").first().click();
  await expect(page.getByText(/trained model puts it at/)).toBeVisible();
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

const TOOLS = "The tools are loaded.";

test("with the internet turned off, a visitor can still use a file", async ({ page, context }) => {
  await page.goto(SITE);
  await expect(page.getByText(TOOLS)).toBeVisible();
  await context.setOffline(true);

  await page.locator("#file").setInputFiles("public/samples/sample-transfers.csv");
  await page.getByRole("button", { name: "Find the accounts" }).click();
  await page.locator(".accounts a").first().click();
  await expect(page.getByText(/trained model puts it at/)).toBeVisible();
  await page.getByRole("link", { name: "Make a case note" }).click();
  await expect(page.locator(".note-page")).toBeVisible();
});

test("nothing is saved, and no account name reaches the browser's history", async ({ page, context }) => {
  await page.goto(SITE);
  await page.evaluate(() => {
    const seen: string[] = ((window as any).seen = []);
    new MutationObserver(() => seen.push(document.title)).observe(document.head, { subtree: true, childList: true, characterData: true });
  });
  await page.locator("#file").setInputFiles("public/samples/sample-transfers.csv");
  await page.getByRole("button", { name: "Find the accounts" }).click();
  await page.locator(".accounts").waitFor();
  const names = await page.locator(".accounts strong").allTextContents();
  expect(names.length).toBeGreaterThan(3);
  await page.locator(".accounts a").first().click();
  await page.getByLabel("Note").fill("Private words");
  await page.getByRole("link", { name: "Make a case note" }).click();
  await expect(page.locator(".note-page")).toContainText(names[0]!);

  const titles = await page.evaluate(() => (window as any).seen as string[]);
  expect(titles.length).toBeGreaterThan(2);
  for (const text of [...titles, page.url()]) for (const name of [...names, "sample-transfers", "Private words"]) expect(text).not.toContain(name);

  expect(await context.cookies()).toEqual([]);
  expect(await page.evaluate(async () => ({
    local: localStorage.length, session: sessionStorage.length, databases: (await indexedDB.databases()).length,
    caches: (await caches.keys()).length, workers: (await navigator.serviceWorker.getRegistrations()).length,
    files: await navigator.storage.getDirectory().then(async (d) => { let n = 0; for await (const _ of (d as any).keys()) n++; return n; }),
  }))).toEqual({ local: 0, session: 0, databases: 0, caches: 0, workers: 0, files: 0 });
});

test("the visitor can clear the file, and is asked first if there are notes", async ({ page }) => {
  await page.goto(SITE);
  await page.locator("#file").setInputFiles("public/samples/sample-transfers.csv");
  await page.getByRole("button", { name: "Find the accounts" }).click();
  await page.locator(".accounts a").first().click();
  await page.getByLabel("Look further").check();
  await page.getByRole("link", { name: "Back to the list" }).click();
  let asked = 0;
  page.on("dialog", (d) => { asked++; void d.accept(); });
  await page.getByRole("button", { name: "Clear this file" }).click();
  await expect(page.locator(".drop")).toBeVisible();
  expect(asked).toBe(1);
  await page.goBack().catch(() => null);
  await expect(page.locator(".accounts")).toHaveCount(0);
});

test("the browser is asked not to check spelling or translate, because both can send words away", async ({ page }) => {
  await page.goto(SITE);
  await expect(page.locator("html")).toHaveAttribute("translate", "no");
  await expect(page.locator('meta[name="google"]')).toHaveAttribute("content", "notranslate");
  await page.getByRole("button", { name: "Try a sample" }).click();
  await page.locator(".accounts a").first().click();
  await expect(page.getByLabel("Note")).toHaveAttribute("spellcheck", "false");
});

test("the site refuses to work inside another website", async ({ page }) => {
  await page.setContent(`<iframe src="${SITE}" width="900" height="600"></iframe>`);
  const inside = page.frameLocator("iframe");
  await expect(inside.getByRole("heading", { name: "Open MuleMap in its own tab" })).toBeVisible();
  await expect(inside.locator("#file")).toHaveCount(0);
});
