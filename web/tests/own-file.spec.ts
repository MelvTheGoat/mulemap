// A visitor uses their own file. Some files are broken, and some try to do harm.
import { readFileSync } from "node:fs";
import { deflateRawSync } from "node:zlib";
import { expect, type Page, test } from "@playwright/test";

const SITE = "http://localhost:4173";
const HEAD = "date,sender,receiver,amount,currency";
const title = (page: Page) => page.getByRole("heading", { level: 1 });

async function drop(page: Page, text: string | Buffer, name = "file.csv") {
  await page.goto(SITE);
  await page.locator("#file").setInputFiles({ name, mimeType: "text/csv", buffer: Buffer.from(text as string) });
}

/** Twelve people pay one account, and it sends the money on the same day. */
const mule = (name: string) => [
  ...Array.from({ length: 12 }, (_, i) => `2026-03-02 ${String(8 + (i % 4)).padStart(2, "0")}:00,Payer ${i},${name},50000,NGN`),
  `2026-03-02 15:00,${name},Boss,590000,NGN`].join("\n");

/** Build a small Excel file by hand: a zip with one sheet. */
function excel(rows: (string | number)[][]) {
  const cell = (v: string | number, r: number, c: number) => {
    const at = `${String.fromCharCode(65 + c)}${r + 1}`;
    if (typeof v === "string") return `<c r="${at}" t="inlineStr"><is><t>${v.replaceAll("&", "&amp;").replaceAll("<", "&lt;")}</t></is></c>`;
    return `<c r="${at}"${c === 0 ? ' s="1"' : ""}><v>${v}</v></c>`;
  };
  const files: Record<string, string> = {
    "xl/workbook.xml": '<workbook xmlns:r="r"><sheets><sheet name="Transfers" sheetId="1" r:id="rId1"/></sheets></workbook>',
    "xl/_rels/workbook.xml.rels": '<Relationships><Relationship Id="rId1" Type="x/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    "xl/styles.xml": '<styleSheet><cellXfs><xf numFmtId="0"/><xf numFmtId="22"/></cellXfs></styleSheet>',
    "xl/worksheets/sheet1.xml": `<worksheet><sheetData>${rows.map((r, i) => `<row r="${i + 1}">${r.map((v, c) => cell(v, i, c)).join("")}</row>`).join("")}</sheetData></worksheet>`,
  };
  const parts: Buffer[] = [], index: Buffer[] = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const body = deflateRawSync(Buffer.from(text)), path = Buffer.from(name);
    const head = Buffer.alloc(30), entry = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(8, 8); head.writeUInt32LE(body.length, 18); head.writeUInt32LE(text.length, 22); head.writeUInt16LE(path.length, 26);
    entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(8, 10); entry.writeUInt32LE(body.length, 20); entry.writeUInt32LE(text.length, 24); entry.writeUInt16LE(path.length, 28); entry.writeUInt32LE(at, 42);
    parts.push(head, path, body); index.push(entry, path);
    at += 30 + path.length + body.length;
  }
  const list = Buffer.concat(index), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(4, 8); end.writeUInt16LE(4, 10); end.writeUInt32LE(list.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, list, end]);
}

test("bad rows are left out, named and shown", async ({ page }) => {
  await drop(page, `${HEAD}\n${mule("Dayo")}\n,Ada,Bola,5,NGN\n,Ada,Lost row,6,NGN\n2026-03-02 08:00,Payer 0,Dayo,50000,NGN\n`);
  await expect(title(page)).toHaveText("Is this right?");
  await page.getByRole("button", { name: "Find the accounts" }).click();
  await expect(page.getByRole("heading", { name: "2 rows were left out" })).toBeVisible();
  await page.getByText("2 rows have no date. We skipped them.").click();
  await expect(page.locator(".file-notes td", { hasText: "Lost row" })).toBeVisible();
  // A copied row is kept, but the visitor can leave it out.
  await expect(page.locator(".accounts li").first()).toContainText("NGN 650,000");
  await page.getByRole("button", { name: "Leave out the copies" }).click();
  await expect(page.locator(".accounts li").first()).toContainText("NGN 600,000");
});

test("a name that is code is shown as text, and the download is safe in Excel", async ({ page }) => {
  let ran = false;
  page.on("dialog", (d) => { ran = true; void d.dismiss(); });
  const bad = "=HYPERLINK(1)<img src=x onerror=alert(1)><script>alert(2)</script>";
  await drop(page, `${HEAD}\n${mule(bad)}\n`);
  await page.getByRole("button", { name: "Find the accounts" }).click();
  await expect(page.locator(".accounts strong").first()).toHaveText(bad);
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download this list" }).click()]);
  expect(readFileSync(await file.path(), "utf8")).toContain(`1,'${bad},`);
  await page.locator(".accounts a").first().click();
  await expect(title(page)).toHaveText(bad);
  await page.getByText("See the transfers").first().click();
  await page.getByRole("link", { name: "Make a case note" }).click();
  await expect(title(page)).toHaveText("Case note");
  expect(await page.locator("main img, main script").count()).toBe(0);
  expect(ran).toBe(false);
});

test("a very long name does not break the page on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await drop(page, `${HEAD}\n${mule("Long".repeat(300))}\n`);
  const extra = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  await expect(title(page)).toHaveText("Is this right?");
  expect(await extra()).toBe(0);
  await page.getByRole("button", { name: "Find the accounts" }).click();
  await expect(page.locator(".accounts")).toBeVisible();
  expect(await extra()).toBe(0);
  await page.locator(".accounts a").first().click();
  await expect(page.locator(".money-map").first()).toBeVisible();
  expect(await extra()).toBe(0);
  await page.getByRole("link", { name: "Make a case note" }).click();
  expect(await extra()).toBe(0);
});

test("an Excel file works", async ({ page }) => {
  const rows = mule("Dayo & Sons").split("\n").map((l) => l.split(","));
  // Excel keeps a date as the number of days since 30 December 1899.
  const day = (text: string) => Date.parse(`${text.replace(" ", "T")}:00Z`) / 86_400_000 + 25569;
  await drop(page, excel([HEAD.split(","), ...rows.map(([d, s, r, a, c]) => [day(d!), s!, r!, Number(a), c!])]), "book.xlsx");
  await expect(title(page)).toHaveText("Is this right?");
  await page.getByRole("button", { name: "Find the accounts" }).click();
  await expect(page.locator(".accounts strong").first()).toHaveText("Dayo & Sons");
  await page.locator(".accounts a").first().click();
  await expect(page.locator(".table td", { hasText: "2 Mar" }).first()).toBeVisible();
});

test("a wrong guess can be corrected, and unclear dates lead to a question", async ({ page }) => {
  await drop(page, "when,x1,x2,n\n03/04/2026,Ada,Bola,5\n04/04/2026,Bola,Chidi,5\n");
  await expect(page.getByText("We could not find both a sender and a receiver.")).toBeVisible();
  await page.getByRole("button", { name: "Find the accounts" }).click();
  await expect(page.getByRole("alert")).toContainText("Choose a column for");
  await page.getByLabel("Date", { exact: true }).selectOption({ label: "when" });
  await page.getByLabel("Sender").selectOption({ label: "x1" });
  await page.getByLabel("Receiver").selectOption({ label: "x2" });
  await page.getByLabel("Amount").selectOption({ label: "n" });
  await page.getByRole("button", { name: "Find the accounts" }).click();
  await expect(title(page)).toHaveText("One question about the dates");
  await page.getByLabel("March 4").check();
  await page.getByRole("button", { name: "Find the accounts" }).click();
  await expect(page.locator(".lead")).toContainText("4 March 2026");
});

for (const [name, text, answer] of [
  ["an empty file", "", "empty"],
  ["a picture", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 1, 2, 3]), ""],
  ["a file with only titles", `${HEAD}\n`, ""],
  ["a broken Excel file", Buffer.from("PK\x03\x04 this is not a real one"), "Excel"],
] as const) {
  test(`${name} gets a clear answer`, async ({ page }) => {
    await drop(page, text as string, name.includes("Excel") ? "a.xlsx" : "a.csv");
    const go = page.getByRole("button", { name: "Find the accounts" });
    const alert = page.getByRole("alert");
    await expect(go.or(alert).first()).toBeVisible();
    if (await go.isVisible()) {
      await go.click();
      await expect(page.getByRole("alert")).toBeVisible();
    }
    await expect(alert).toContainText(answer);
    await expect(alert).not.toContainText("Something went wrong");
  });
}

test("a file can be dropped anywhere on the first screen", async ({ page }) => {
  await page.goto(SITE);
  const data = await page.evaluateHandle((text) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([text], "mine.csv", { type: "text/csv" }));
    return transfer;
  }, `${HEAD}\n${mule("Dayo")}\n`);
  await page.dispatchEvent("h1", "drop", { dataTransfer: data });
  await expect(page.locator(".lead")).toContainText("mine.csv has 13 rows");
});

test("a statement for one account gets a clear answer and an example", async ({ page }) => {
  await drop(page, "Date,Details,Debit,Credit,Balance\n2026-01-02,POS shop,500,,9500\n2026-01-03,Transfer,,2000,11500\n");
  await expect(page.getByText("This may be a statement for one account.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Example of a file that works" })).toBeVisible();
});
