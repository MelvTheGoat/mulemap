// Runs DuckDB inside the browser, in its own worker, so the page never freezes.
// The SQL files are the same ones that Python runs.
import * as duckdb from "@duckdb/duckdb-wasm";
import { tableFromArrays } from "apache-arrow";
import wasmUrl from "@duckdb/duckdb-wasm/dist/duckdb-eh.wasm?url";
import workerUrl from "@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js?url";
import settingsSql from "../../src/mulemap/sql/00_settings.sql?raw";
import cleanSql from "../../src/mulemap/sql/01_clean.sql?raw";
import traceSql from "../../src/mulemap/sql/02_trace.sql?raw";
import signsSql from "../../src/mulemap/sql/03_signs.sql?raw";
import rankSql from "../../src/mulemap/sql/05_rank.sql?raw";
import normalSql from "../../src/mulemap/sql/04_normal.sql?raw";
import loadSql from "../../src/mulemap/sql/load_file.sql?raw";
import columnsSql from "../../src/mulemap/sql/find_columns.sql?raw";
import featuresSql from "../../src/mulemap/sql/06_features.sql?raw";
import opinionSql from "../../src/mulemap/sql/07_second_opinion.sql?raw";
import timelineSql from "../../src/mulemap/sql/view_timeline.sql?raw";
import staysSql from "../../src/mulemap/sql/view_stays.sql?raw";
import modelUrl from "../../src/mulemap/model/trees.json?url";
import mapSql from "../../src/mulemap/sql/view_map.sql?raw";
import type { Trees } from "./model";
import { askHelper, loadHelper, startWorker } from "./worker";

const INPUT = "transfers.csv";

export type Progress = (message: string, share: number) => void;
export type Row = Record<string, any>;

export interface Listed {
  place: number;
  account: string;
  score: number;
  by_rules: boolean;
  by_normal: boolean;
  main_reason: string;
  main_currency: string;
  signs: string[];
}
export interface Summary {
  rows_in_file: number;
  transfers: number;
  rows_skipped: number;
  to_self: number;
  days_only: boolean;
  accounts: number;
  first_day: string;
  last_day: string;
}
export interface MapRow {
  currency: string;
  is_out: number;
  other: string | null;
  accounts: number;
  transfers: number;
  amount: number;
  amount_text: string;
}
export interface Reason {
  sign: string;
  method: "rules" | "normal";
  currency: string;
  title: string;
  sentence: string;
  innocent: string;
}
export interface Transfer {
  id: number;
  time: string;
  sender: string;
  receiver: string;
  amount_text: string;
}

export type Role = "date" | "time" | "sender" | "receiver" | "amount" | "currency";
export type Columns = Partial<Record<Role, string>>;
export interface FileView {
  name: string;
  rows: number;
  columns: { col: string; title: string }[];
  guess: Columns;
  first: string[][];
}
export interface Choices { dayFirst: boolean | null; dropRepeats: boolean; currency: string }
export interface Problem { problem: string; row_count: number; is_skipped: boolean; sentence: string }

/** A problem with the file itself. The message is written for the visitor. */
export class FileProblem extends Error {}

let connecting: Promise<duckdb.AsyncDuckDBConnection> | undefined;
let database: duckdb.AsyncDuckDB;
let tell: Progress = () => {}; // whoever is waiting for the tools right now

async function connect() {
  database = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), startWorker(workerUrl, false));
  await database.instantiate(new URL(wasmUrl, location.href).href, null, (p) => {
    if (p.bytesTotal > 0) tell("Getting the tools ready. This is slow only the first time.", 0.5 * Math.min(1, p.bytesLoaded / p.bytesTotal));
  });
  const db = await database.connect();
  // Stop DuckDB from asking the internet for add-ons.
  await db.query("SET autoinstall_known_extensions = false");
  await db.query("SET autoload_known_extensions = false");
  return db;
}

function ready(progress?: Progress) {
  if (progress) tell = progress;
  connecting ??= connect().catch((error) => {
    connecting = undefined; // let the visitor try again
    throw error;
  });
  return connecting;
}

let trees: Promise<Trees> | undefined;
function loadTrees(): Promise<Trees> {
  trees ??= fetch(new URL(modelUrl, location.href)).then((answer) => {
    if (!answer.ok) throw new Error(`The model did not load (${answer.status})`);
    return answer.json() as Promise<Trees>;
  }).catch((error) => { trees = undefined; throw error; });
  return trees;
}

/** Load everything before the visitor adds a file. After this, MuleMap needs no internet at all. */
export const loadTools = () => Promise.all([ready(), loadTrees(), loadHelper()]);

/** Run one query and turn the answer into plain objects. */
export async function ask<T = Row>(sql: string, values: unknown[] = []): Promise<T[]> {
  const db = await ready();
  const statement = await db.prepare(sql);
  try {
    const table = await statement.query(...values);
    return table.toArray().map((row) => {
      const plain: Row = {};
      for (const [key, value] of Object.entries(row.toJSON())) {
        plain[key] = typeof value === "bigint" ? Number(value)
          : value && typeof value === "object" && "toArray" in value ? Array.from((value as { toArray(): ArrayLike<unknown> }).toArray())
          : value;
      }
      return plain as T;
    });
  } finally {
    await statement.close();
  }
}

/** Most files are UTF-8. Some Excel exports are not. Python has the same check. */
async function findEncoding(file: Blob) {
  const start = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  if ((start[0] === 0xff && start[1] === 0xfe) || (start[0] === 0xfe && start[1] === 0xff)) return "utf-16";
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const reader = file.stream().getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      decoder.decode(value, { stream: !done });
      if (done) return "utf-8";
    }
  } catch {
    await reader.cancel();
    return "latin-1";
  }
}

/** Read the file as text, and guess which column is which. */
export async function openFile(file: File, progress: Progress): Promise<FileView> {
  if (!file.size) throw new FileProblem("This file is empty.");
  let source: Blob = file;
  const start = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if (start[0] === 0x50 && start[1] === 0x4b) {
    progress("Opening the Excel file", 0);
    const bytes = new Uint8Array(await file.arrayBuffer());
    try {
      source = new Blob([await askHelper<BlobPart>({ job: "excel", bytes }, [bytes.buffer])]);
    } catch {
      throw new FileProblem("We could not open this Excel file. In Excel, use Save As, pick CSV, and drop that file here.");
    }
  } else if ((start[0] === 0xd0 && start[1] === 0xcf) || /\.(xls|pdf|docx?|png|jpe?g)$/i.test(file.name)) {
    throw new FileProblem("MuleMap reads CSV and .xlsx files. If this is an older Excel file, use Save As in Excel and pick CSV.");
  }
  const encoding = await findEncoding(source);
  const db = await ready(progress);
  progress("Reading the file", 0.5);
  await database.dropFile(INPUT).catch(() => null);
  await database.registerFileHandle(INPUT, new File([source], INPUT), duckdb.DuckDBDataProtocol.BROWSER_FILEREADER, true);
  try {
    await db.query(loadSql.replace("FILE_NAME", INPUT).replace("FILE_ENCODING", encoding));
    await db.query(columnsSql);
  } catch (error) {
    console.error(error);
    throw new FileProblem("We could not read this file as a table. Check that it is a CSV, with one transfer on each row.");
  } finally {
    await database.dropFile(INPUT).catch(() => null);
  }
  const columns = await ask<{ col: string; title: string }>("SELECT col, title FROM file_columns ORDER BY position");
  const rows = (await ask<{ n: number }>("SELECT count(*) AS n FROM file_rows WHERE row_no > (SELECT row_no FROM names_row)"))[0]!.n;
  if (!rows) throw new FileProblem("This file has no rows under the column names.");
  const guess: Columns = {};
  for (const g of await ask<{ role: Role; col: string }>("SELECT role, col FROM column_guess")) guess[g.role] = g.col;
  const first = await ask("SELECT * FROM file_rows WHERE row_no > (SELECT row_no FROM names_row) ORDER BY row_no LIMIT 5");
  return { name: file.name, rows, columns, guess, first: first.map((r) => columns.map((c) => r[c.col] ?? "")) };
}

/** Check the chosen columns. Returns true if dates like 03/04/2026 can be read in two ways. */
export async function cleanFile(columns: Columns, choices: Choices): Promise<boolean> {
  const db = await ready();
  const pick = (role: Role) => (columns[role] ? `"${columns[role].replaceAll('"', '""')}"` : "NULL::VARCHAR");
  await db.query(settingsSql);
  // Python builds the same text, in engine.py.
  await db.query(`CREATE OR REPLACE TABLE raw_rows AS
    SELECT row_no, concat_ws(' ', ${pick("date")}, ${pick("time")}) AS date, ${pick("sender")} AS sender,
      ${pick("receiver")} AS receiver, ${pick("amount")} AS amount, ${pick("currency")} AS currency
    FROM file_rows WHERE row_no > (SELECT row_no FROM names_row)`);
  const statement = await db.prepare("CREATE OR REPLACE TABLE choices AS SELECT ?::BOOLEAN AS day_first, ?::BOOLEAN AS drop_repeats, ?::VARCHAR AS currency");
  await statement.query(choices.dayFirst, choices.dropRepeats, choices.currency);
  await statement.close();
  await db.query(cleanSql);
  return (await ask<{ is_unclear: boolean }>("SELECT is_unclear FROM date_style"))[0]!.is_unclear;
}

/** Follow the money and make the list. */
export async function findAccounts(progress: Progress) {
  const db = await ready();
  const steps: [string, string][] = [
    ["Following the money through each account", traceSql],
    ["Looking for known signs", signsSql],
    ["Learning what is normal in this file", normalSql],
    ["Putting the accounts in order", rankSql],
  ];
  for (const [i, [message, sql]] of steps.entries()) {
    progress(message, 0.6 + (0.4 * i) / steps.length);
    await db.query(sql);
  }
  progress("Done", 1);
}

export const getProblems = () =>
  ask<Problem>("SELECT problem, row_count, is_skipped, sentence FROM problem_summary WHERE problem <> 'empty' ORDER BY problem_order");

/** The rows behind one problem, just as they are in the file. */
export async function getProblemRows(problem: string, limit: number): Promise<{ row_no: number; cells: string[] }[]> {
  const columns = await ask<{ col: string }>("SELECT col FROM file_columns ORDER BY position");
  const rows = await ask(`SELECT f.* FROM file_rows f JOIN row_problems p USING (row_no) WHERE p.problem = ? ORDER BY row_no LIMIT ${limit}`, [problem]);
  return rows.map((r) => ({ row_no: r.row_no, cells: columns.map((c) => r[c.col] ?? "") }));
}

export const getSummary = async () =>
  (await ask<Summary>(`SELECT rows_in_file, transfers, rows_skipped, to_self, days_only, accounts,
    strftime(first_ts, '%-d %B %Y') AS first_day, strftime(last_ts, '%-d %B %Y') AS last_day FROM file_summary`))[0]!;

export const getList = () =>
  ask<Listed>("SELECT place, account, score, by_rules, by_normal, main_reason, main_currency, signs FROM ranked ORDER BY place");

export const getMap = (account: string) => ask<MapRow>(mapSql, [account]);

export const getReasons = (account: string) =>
  ask<Reason>(`SELECT r.sign, i.method, r.currency, i.title, r.sentence, i.innocent
    FROM reasons r JOIN sign_info i USING (sign) WHERE r.account = ?
    ORDER BY i.sign_order, r.currency`, [account]);

export const getEvidence = (account: string, reason: Reason) =>
  ask<Transfer>(`SELECT t.id, strftime(t.ts, '%-d %b %Y, %H:%M') AS time, t.sender, t.receiver,
      money_text(t.currency, t.amount) AS amount_text
    FROM evidence e JOIN transfers t ON t.id = e.transfer_id
    WHERE e.account = ? AND e.sign = ? AND e.currency = ? ORDER BY t.ts, t.id`,
    [account, reason.sign, reason.currency]);

export interface Bar { start_ms: number; seconds: number; is_out: number; transfers: number; amount: number; amount_text: string }
export const getTimeline = (account: string, currency: string) => ask<Bar>(timelineSql, [account, currency]);

export interface Stay { came: string; sender: string; went: string; receiver: string | null; amount_text: string; stayed: string }
export const getStays = (account: string, currency: string) => ask<Stay>(staysSql, [account, currency]);

/** The trained model's view: a place for each account. This runs after the list is on the screen. */
export async function getSecondOpinion(): Promise<Map<string, number>> {
  const trees = await loadTrees();
  const db = await ready();
  await db.query(featuresSql);
  const table = await db.query(`SELECT id::DOUBLE AS id, ${trees.features.map((f) => `coalesce(${f}, 'NaN'::FLOAT)::FLOAT AS ${f}`).join(", ")} FROM features ORDER BY id`);
  // Copy the numbers out of DuckDB's answer. It may come in several parts.
  const take = <T extends Float32Array | Float64Array>(name: string, into: T) => {
    let at = 0;
    for (const part of table.getChild(name)!.data) {
      into.set((part.values as T).subarray(0, part.length), at);
      at += part.length;
    }
    return into;
  };
  const rows = table.numRows;
  const columns = trees.features.map((f) => take(f, new Float32Array(rows)));
  const ids = take("id", new Float64Array(rows));
  const scores = await askHelper<Float64Array>({ job: "model", trees, columns, rows }, columns.map((c) => c.buffer));
  await db.query("DROP TABLE IF EXISTS model_scores");
  await db.insertArrowTable(tableFromArrays({ id: ids, score: scores }), { name: "model_scores" });
  await db.query(opinionSql);
  return new Map((await ask<{ account: string; place: number }>("SELECT account, place FROM model_view")).map((r) => [r.account, r.place]));
}

export const getTitles = async () => (await ask<{ title: string }>("SELECT title FROM file_columns ORDER BY position")).map((r) => r.title);

export const getAllReasons = async () => new Map((await ask<{ account: string; text: string }>(
  `SELECT r.account, string_agg(r.sentence, ' ' ORDER BY i.sign_order, r.currency) AS text
   FROM reasons r JOIN ranked USING (account) JOIN sign_info i USING (sign) GROUP BY r.account`)).map((r) => [r.account, r.text]));

/** One plain sentence for each currency the account used. */
export const getMoney = (account: string) => ask<{ sentence: string }>(`
  SELECT money_text(currency, money_in) || ' came in through ' || count_text(transfers_in, 'transfer', 'transfers') || '. '
    || money_text(currency, money_out) || ' went out through ' || count_text(transfers_out, 'transfer', 'transfers') || '.' AS sentence
  FROM account_money WHERE account = ? ORDER BY transfers_in + transfers_out DESC, currency`, [account]);
