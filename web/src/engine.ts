// Runs DuckDB inside the browser, in its own worker, so the page never freezes.
// The SQL files are the same ones that Python runs.
import * as duckdb from "@duckdb/duckdb-wasm";
import wasmUrl from "@duckdb/duckdb-wasm/dist/duckdb-eh.wasm?url";
import workerUrl from "@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js?url";
import settingsSql from "../../src/mulemap/sql/00_settings.sql?raw";
import cleanSql from "../../src/mulemap/sql/01_clean.sql?raw";
import traceSql from "../../src/mulemap/sql/02_trace.sql?raw";
import signsSql from "../../src/mulemap/sql/03_signs.sql?raw";
import rankSql from "../../src/mulemap/sql/04_rank.sql?raw";
import loadSql from "../../src/mulemap/sql/load_csv.sql?raw";
import mapSql from "../../src/mulemap/sql/view_map.sql?raw";

export type Progress = (message: string, share: number) => void;
export type Row = Record<string, any>;

export interface Listed {
  place: number;
  account: string;
  score: number;
  main_reason: string;
  main_currency: string;
  signs: string[];
}
export interface Summary {
  rows_in_file: number;
  transfers: number;
  rows_skipped: number;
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

let connecting: Promise<duckdb.AsyncDuckDBConnection> | undefined;
let database: duckdb.AsyncDuckDB;

async function connect(progress: Progress) {
  // A worker loaded from a normal address does not follow the page's security policy.
  // A worker started from a blob does, so the "no outside requests" rule covers it too.
  const start = `importScripts(${JSON.stringify(new URL(workerUrl, location.href).href)});`;
  const blobUrl = URL.createObjectURL(new Blob([start], { type: "text/javascript" }));
  const worker = new Worker(blobUrl);
  database = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), worker);
  await database.instantiate(new URL(wasmUrl, location.href).href, null, (p) => {
    if (p.bytesTotal > 0) progress("Getting the tools ready. This is slow only the first time.", 0.6 * Math.min(1, p.bytesLoaded / p.bytesTotal));
  });
  URL.revokeObjectURL(blobUrl);
  const db = await database.connect();
  // Stop DuckDB from asking the internet for add-ons.
  await db.query("SET autoinstall_known_extensions = false");
  await db.query("SET autoload_known_extensions = false");
  return db;
}

function ready(progress: Progress = () => {}) {
  connecting ??= connect(progress).catch((error) => {
    connecting = undefined; // let the visitor try again
    throw error;
  });
  return connecting;
}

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

export async function analyse(text: Uint8Array, progress: Progress) {
  const db = await ready(progress);
  await database.registerFileBuffer("transfers.csv", text);
  const steps: [string, string][] = [
    ["Reading the file", loadSql.replace("FILE_NAME", "transfers.csv")],
    ["Reading the file", settingsSql],
    ["Reading the file", cleanSql],
    ["Following the money through each account", traceSql],
    ["Looking for known signs", signsSql],
    ["Putting the accounts in order", rankSql],
  ];
  for (const [i, [message, sql]] of steps.entries()) {
    progress(message, 0.6 + (0.4 * i) / steps.length);
    await db.query(sql);
  }
  await database.dropFile("transfers.csv");
  progress("Done", 1);
}

export const getSummary = async () =>
  (await ask<Summary>(`SELECT rows_in_file, transfers, rows_skipped, accounts,
    strftime(first_ts, '%-d %B %Y') AS first_day, strftime(last_ts, '%-d %B %Y') AS last_day FROM file_summary`))[0]!;

export const getList = () =>
  ask<Listed>("SELECT place, account, score, main_reason, main_currency, signs FROM ranked ORDER BY place");

export const getMap = (account: string) => ask<MapRow>(mapSql, [account]);

export const getReasons = (account: string) =>
  ask<Reason>(`SELECT r.sign, r.currency, i.title, r.sentence, i.innocent
    FROM reasons r JOIN sign_info i USING (sign) WHERE r.account = ?
    ORDER BY r.points DESC, i.sign_order, r.currency`, [account]);

export const getEvidence = (account: string, reason: Reason) =>
  ask<Transfer>(`SELECT t.id, strftime(t.ts, '%-d %b %Y, %H:%M') AS time, t.sender, t.receiver,
      money_text(t.currency, t.amount) AS amount_text
    FROM evidence e JOIN transfers t ON t.id = e.transfer_id
    WHERE e.account = ? AND e.sign = ? AND e.currency = ? ORDER BY t.ts, t.id`,
    [account, reason.sign, reason.currency]);
