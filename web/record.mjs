// Take the pictures for the 60-second recording in the README. Run it with: npm run record
// It needs the built site (npm run build). tools/make_gif.py then joins the pictures.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import { preview } from "vite";

const ready = "/opt/pw-browsers/chromium";
const folder = "test-results/recording";
mkdirSync(folder, { recursive: true });
const server = await preview({ preview: { port: 4180, strictPort: true } });
const browser = await chromium.launch(existsSync(ready) ? { executablePath: ready } : {});
const page = await browser.newPage({ viewport: { width: 1000, height: 640 }, deviceScaleFactor: 1 });
const captions = [];

async function shot(caption, seconds) {
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${folder}/${String(captions.length).padStart(2, "0")}.png` });
  captions.push({ caption, seconds });
}
const scrollTo = (locator) => locator.evaluate((e) => window.scrollTo(0, e.getBoundingClientRect().top + scrollY - 24));

// The picture that shows when someone shares the link.
await page.setViewportSize({ width: 1200, height: 630 });
await page.goto("http://localhost:4180/");
await page.getByText("The tools are loaded").waitFor();
await page.screenshot({ path: "public/share.png" });
await page.setViewportSize({ width: 1000, height: 640 });
await shot("Open the page. No sign-up, and your file never leaves your computer.", 5);
await page.locator("#file").setInputFiles("public/samples/sample-transfers.csv");
await page.getByRole("button", { name: "Find the accounts" }).waitFor();
await shot("Drop in a file. MuleMap guesses what each column is, and you can correct it.", 6);
await page.getByRole("button", { name: "Find the accounts" }).click();
await page.locator(".accounts").waitFor();
await shot("You get a list of accounts worth checking, with a reason for each one.", 7);
await page.locator(".accounts a").nth(1).click();
await page.locator(".time-bars").waitFor();
await shot("The money map: who paid in, and who got the money.", 7);
await scrollTo(page.getByRole("heading", { name: "When money came and went" }));
await shot("When money came, when it left, and how long it stayed.", 7);
await scrollTo(page.getByRole("heading", { name: "Why it was picked" }));
await page.getByText("See the transfers").first().click();
await page.locator("article td").first().waitFor();
await shot("Each reason shows the exact transfers behind it.", 7);
await scrollTo(page.getByRole("heading", { name: "What could make this innocent" }));
await shot("It also says what could make the account innocent.", 6);
await scrollTo(page.getByRole("heading", { name: "What do you think?" }));
await page.getByLabel("Look further").check();
await page.getByLabel("Note").fill("Ask the branch what this account is for.");
await shot("You decide. Mark the account and add a note.", 6);
await page.getByRole("link", { name: "Make a case note" }).click();
await page.locator(".note-page").waitFor();
await scrollTo(page.locator(".note-page"));
await shot("Print a one-page case note, or save it as a PDF.", 6);
await page.goto("http://localhost:4180/#/results");
await page.getByRole("heading", { level: 1 }).waitFor();
await shot("The results page shows how well it works, with the bad results too.", 5);
writeFileSync(`${folder}/captions.json`, JSON.stringify(captions));
await browser.close();
server.httpServer.close();
