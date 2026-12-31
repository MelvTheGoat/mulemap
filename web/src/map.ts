// The money map: money in on the left, the account in the middle, money out on the right.
// Thicker bands mean more money. Both sides use the same scale.
import { el, plural, svg } from "./dom";
import type { MapRow } from "./engine";

const ROW = 60; // height of one name, in pixels
const THICKEST = 44;

function band(fromY: number, fromHalf: number, toY: number, toHalf: number) {
  return `M0 ${fromY - fromHalf}C50 ${fromY - fromHalf} 50 ${toY - toHalf} 100 ${toY - toHalf}` +
    `V${toY + toHalf}C50 ${toY + toHalf} 50 ${fromY + fromHalf} 0 ${fromY + fromHalf}Z`;
}

function side(rows: MapRow[], direction: "in" | "out", height: number, scale: number) {
  const names = el("ul", { class: `names ${direction}` });
  const bands = svg("svg", { class: `bands ${direction}`, viewBox: `0 0 100 ${height}`, preserveAspectRatio: "none", "aria-hidden": "true" });
  const total = rows.reduce((sum, r) => sum + r.amount * scale, 0);
  const top = (height - rows.length * ROW) / 2;
  let stacked = (height - total) / 2;
  rows.forEach((row, i) => {
    const size = row.amount * scale;
    const nameY = top + i * ROW + ROW / 2;
    const middleY = stacked + size / 2;
    stacked += size;
    const half = Math.max(size / 2, 0.75); // very small amounts still show as a thin line
    bands.append(svg("path", { d: direction === "in" ? band(nameY, half, middleY, half) : band(middleY, half, nameY, half) }));
    names.append(el("li", {},
      el("span", { class: "who", title: row.other ?? "" }, row.other ?? `and ${plural(row.accounts, "other", "others")}`),
      el("span", { class: "sum" }, row.amount_text),
      el("span", { class: "count" }, plural(row.transfers, "transfer", "transfers"))));
  });
  if (!rows.length) names.append(el("li", { class: "none" }, direction === "in" ? "No money came in" : "No money went out"));
  return { names, bands };
}

export function moneyMap(account: string, all: MapRow[], currency: string) {
  const rows = all.filter((r) => r.currency === currency);
  const into = rows.filter((r) => r.is_out === 0);
  const out = rows.filter((r) => r.is_out === 1);
  const height = Math.max(into.length, out.length, 2) * ROW;
  const sum = (list: MapRow[]) => list.reduce((total, r) => total + r.amount, 0);
  const scale = Math.min((height * 0.8) / Math.max(sum(into), sum(out)), THICKEST / Math.max(...rows.map((r) => r.amount)));
  const left = side(into, "in", height, scale);
  const right = side(out, "out", height, scale);
  const middle = el("div", { class: "middle" });
  middle.style.setProperty("--middle", `${Math.max(sum(into), sum(out)) * scale + 16}px`);
  const map = el("div", { class: "map" }, left.names, left.bands, middle, right.bands, right.names);
  map.style.setProperty("--height", `${height}px`);
  return el("figure", { class: "money-map" },
    el("div", { class: "map-heads" },
      el("strong", { class: "head-in" }, "Money in"),
      el("strong", { class: "head-middle" }, account),
      el("strong", { class: "head-out" }, "Money out")),
    map,
    el("figcaption", {}, `All ${currency} transfers in the file, read from left to right. A thicker band means more money.`));
}
