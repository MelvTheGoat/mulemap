// Python and the browser must give the same answer for the same file, down to the last digit.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

const run = (...args: string[]) => execFileSync("uv", ["run", "--no-sync", "python", ...args], { cwd: "..", encoding: "utf8", maxBuffer: 1e9 });

const MESSY = [
  "Transaction Date;From Account;To Account;Value;Currency",
  "03/04/2026 09:00;Zoë;0012;1.250,50;eur", "25/04/2026 10:00;0012;Bola;900,00;EUR", "25/04/2026 10:00;0012;Bola;900,00;EUR",
  ";A;B;5,00;EUR", "26/04/2026;A;A;5,00;EUR", "27/04/2026 08:30;Bola;Zoë;-3,00;USD", "28/04/2026 08:30;Bola;Zoë;300,10;USD",
  ...Array.from({ length: 12 }, (_, i) => `29/04/2026 0${i % 9}:15;Payer ${i};Collector;${100 + i},25;NGN`),
  "29/04/2026 20:15;Collector;Boss;1.200,00;NGN", "nonsense;A;B;1,00;NGN",
].join("\r\n");

const messyFile = join(mkdtempSync(join(tmpdir(), "mulemap-")), "messy.csv");
writeFileSync(messyFile, MESSY);

for (const [name, path] of [["the sample", join("..", "web/public/samples/sample-transfers.csv")], ["a messy file", messyFile]] as const) {
  test(`the browser and Python agree on every table for ${name}`, async ({ page }) => {
    const python: Record<string, string[]> = JSON.parse(run("-m", "mulemap.dump", path.startsWith("..") ? path.slice(3) : path));
    await page.goto("http://localhost:5173/");
    const browser = await page.evaluate(async ({ tables, text }) => {
      const address = "/src/engine.ts";
      const engine = await import(/* @vite-ignore */ address);
      const view = await engine.openFile(new File([text], "file.csv"), () => {});
      await engine.cleanFile(view.guess, { dayFirst: null, dropRepeats: false, currency: "" });
      await engine.findAccounts(() => {});
      await engine.getSecondOpinion();
      const result: Record<string, string[]> = {};
      for (const table of tables) {
        const rows = await engine.ask(`SELECT x::VARCHAR AS line FROM ${table} x ORDER BY line`);
        result[table] = rows.map((r: { line: string }) => r.line);
      }
      return result;
    }, { tables: Object.keys(python), text: readFileSync(path, "utf8") });

    for (const table of Object.keys(python)) {
      if (table !== "problem_summary") expect(python[table]!.length, table).toBeGreaterThan(0);
      expect(browser[table], table).toEqual(python[table]);
    }
  });
}

test("both use the same DuckDB version", async ({ page }) => {
  const python = run("-c", "import duckdb; print('v' + duckdb.__version__)").trim();
  await page.goto("http://localhost:5173/");
  const browser = await page.evaluate(async () => {
    const address = "/src/engine.ts";
    const engine = await import(/* @vite-ignore */ address);
    return (await engine.ask("SELECT version() AS v"))[0].v;
  });
  expect(browser).toBe(python);
});
