// The timeline: bars above the line are money in, bars below are money out.
import { el, plural, svg } from "./dom";
import type { Bar } from "./engine";

const HALF = 80; // height of each side, in pixels
const PERIOD: Record<number, string> = { 3600: "hour", 21600: "six hours", 86400: "day", 604800: "week", 2592000: "30 days" };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (ms: number, withTime: boolean) => {
  const d = new Date(ms);
  const time = withTime ? `, ${d.toISOString().slice(11, 16)}` : "";
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}${time}`;
};

export function timeline(bars: Bar[], currency: string) {
  const step = bars[0]!.seconds * 1000;
  const first = bars[0]!.start_ms;
  const slots = Math.round((bars.at(-1)!.start_ms - first) / step) + 1;
  const most = Math.max(...bars.map((b) => b.amount));
  const wide = 1000, slot = wide / Math.max(slots, 12);
  const width = Math.min(slot * 0.8, 24);
  const chart = svg("svg", { viewBox: `0 0 ${wide} ${HALF * 2 + 4}`, preserveAspectRatio: "none", class: "time-bars", role: "img",
    "aria-label": `Money in and out over time. The table below has the same facts.` });
  for (const b of bars) {
    const height = Math.max(2, (b.amount / most) * (HALF - 4));
    const x = Math.round((b.start_ms - first) / step) * slot + (slot - width) / 2;
    const y = b.is_out ? HALF + 3 : HALF + 1 - height;
    const text = `${day(b.start_ms, step < 86_400_000)}: ${b.amount_text} ${b.is_out ? "out" : "in"}, ${plural(b.transfers, "transfer", "transfers")}`;
    chart.append(
      svg("rect", { x: String(x), y: String(y), width: String(width), height: String(height), class: b.is_out ? "out" : "in" }),
      // A taller see-through bar is easier to point at.
      svg("rect", { x: String(x - (slot - width) / 2), y: String(b.is_out ? HALF + 2 : 0), width: String(slot), height: String(HALF), class: "hit" }, svg("title", {}, text)));
  }
  chart.append(svg("line", { x1: "0", x2: String(wide), y1: String(HALF + 2), y2: String(HALF + 2) }));
  return el("figure", { class: "money-map" },
    el("p", { class: "legend" }, el("span", { class: "way in" }, "Money in, above the line"), el("span", { class: "way out" }, "Money out, below the line")),
    chart,
    el("p", { class: "ends" }, el("span", {}, day(first, false)), el("span", {}, day(bars.at(-1)!.start_ms, false))),
    el("figcaption", {}, `Each bar is one ${PERIOD[bars[0]!.seconds]} of ${currency || "money"}. A longer bar means more money.`));
}
