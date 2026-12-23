// Python and the browser must give the same answer for the same file, down to the last digit.
import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";

const SAMPLE = "web/public/samples/sample-transfers.csv";

test("the browser and Python agree on every table", async ({ page }) => {
  const python: Record<string, string[]> = JSON.parse(
    execFileSync("uv", ["run", "python", "-m", "mulemap.dump", SAMPLE], { cwd: "..", encoding: "utf8", maxBuffer: 1e9 }));

  await page.goto("http://localhost:5173/");
  const browser = await page.evaluate(async (tables) => {
    const address = "/src/engine.ts";
    const engine = await import(/* @vite-ignore */ address);
    const file = await fetch("/samples/sample-transfers.csv");
    await engine.analyse(new Uint8Array(await file.arrayBuffer()), () => {});
    const result: Record<string, string[]> = {};
    for (const table of tables) {
      const rows = await engine.ask(`SELECT x::VARCHAR AS line FROM ${table} x ORDER BY line`);
      result[table] = rows.map((r: { line: string }) => r.line);
    }
    return result;
  }, Object.keys(python));

  for (const table of Object.keys(python)) {
    expect(python[table]!.length, table).toBeGreaterThan(0);
    expect(browser[table], table).toEqual(python[table]);
  }
});

test("both use the same DuckDB version", async ({ page }) => {
  const python = execFileSync("uv", ["run", "python", "-c", "import duckdb; print('v' + duckdb.__version__)"], { cwd: "..", encoding: "utf8" }).trim();
  await page.goto("http://localhost:5173/");
  const browser = await page.evaluate(async () => {
    const address = "/src/engine.ts";
    const engine = await import(/* @vite-ignore */ address);
    return (await engine.ask("SELECT version() AS v"))[0].v;
  });
  expect(browser).toBe(python);
});
