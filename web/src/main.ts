import "@fontsource-variable/atkinson-hyperlegible-next";
import "./style.css";
import { el, number, plural, svg } from "./dom";
import * as engine from "./engine";
import { moneyMap } from "./map";

const main = document.querySelector("main")!;
let summary: engine.Summary | undefined;
let list: engine.Listed[] = [];
let drawing = 0; // goes up each time a page is drawn, so a slow old page cannot replace a new one

function show(title: string, ...nodes: (Node | string)[]) {
  document.title = title === "MuleMap" ? title : `${title} | MuleMap`;
  main.replaceChildren(...nodes);
  window.scrollTo(0, 0);
}

function firstPage(message?: string) {
  const sample = el("button", { type: "button", class: "main-button" }, "Try a sample");
  sample.addEventListener("click", runSample);
  // The box sits in the middle of a small money map, so the first screen shows the idea.
  const lines = (direction: string, paths: string[]) =>
    svg("svg", { class: `bands ${direction}`, viewBox: "0 0 100 200", preserveAspectRatio: "none", "aria-hidden": "true" },
      ...paths.map((d) => svg("path", { d })));
  show("MuleMap",
    el("div", { class: "first" },
      el("h1", {}, "Drop in your transfers. See who is moving money for someone else."),
      el("p", { class: "lead" }, "Nothing leaves your computer. No sign-up, and it is free."),
      message ? el("p", { class: "problem", role: "alert" }, message) : "",
      el("div", { class: "gate" },
        lines("in", ["M0 8C50 8 50 66 100 66V80C50 80 50 22 0 22Z", "M0 58C50 58 50 82 100 82V90C50 90 50 66 0 66Z",
          "M0 104C50 104 50 92 100 92V112C50 112 50 124 0 124Z", "M0 170C50 170 50 114 100 114V124C50 124 50 180 0 180Z"]),
        el("div", { class: "box" },
          el("p", {}, el("strong", {}, "See it work first")),
          el("p", {}, "The sample has three months of made-up transfers, with a few mule accounts hidden in it."),
          sample,
          el("p", { class: "soon" }, "Dropping in your own file comes in the next version.")),
        lines("out", ["M0 70C50 70 50 34 100 34V62C50 62 50 98 0 98Z", "M0 100C50 100 50 130 100 130V150C50 150 50 120 0 120Z"])),
      el("section", { class: "explain" },
        el("h2", {}, "What is a mule account?"),
        el("p", {}, "It is an account that takes in money and passes it on for someone else, often to hide where stolen money went. The owner may be part of it, or may have been tricked."),
        el("p", {}, "MuleMap looks for signs of this, such as money that comes in and leaves again within hours. It gives you a list of accounts worth checking, and the reason for each one."))));
}

async function runSample() {
  const bar = el("progress", { max: "1", value: "0", "aria-label": "Progress" });
  const text = el("p", { role: "status" }, "Getting the tools ready");
  show("Working", el("div", { class: "working" }, el("h1", {}, "Working on it"), text, bar));
  try {
    const answer = await fetch(new URL("samples/sample-transfers.csv", document.baseURI));
    if (!answer.ok) throw new Error(`The sample did not load (${answer.status})`);
    await engine.analyse(new Uint8Array(await answer.arrayBuffer()), (message, share) => {
      if (text.textContent !== message) text.textContent = message;
      bar.value = share;
    });
    [summary, list] = await Promise.all([engine.getSummary(), engine.getList()]);
    location.hash = "#/list";
  } catch (error) {
    console.error(error);
    summary = undefined;
    firstPage("Something went wrong and we could not finish. Check your connection and try again. If it still fails, try a newer browser.");
  }
}

function listPage() {
  const s = summary!;
  show("Accounts worth checking",
    el("h1", {}, list.length ? `${plural(list.length, "account", "accounts")} worth checking` : "No account stands out"),
    el("p", { class: "lead" }, `We read ${number(s.transfers)} transfers between ${number(s.accounts)} accounts, from ${s.first_day} to ${s.last_day}.` +
      (s.rows_skipped ? ` We skipped ${plural(s.rows_skipped, "row", "rows")} that we could not read.` : "")),
    el("p", {}, list.length
      ? "The ones to look at first are at the top. Being here is not proof of anything. Open an account to see why it was picked."
      : "None of the accounts showed enough of the signs we look for. That does not prove they are all fine."),
    el("p", {}, "This is the sample, so we know the answer. We hid mule accounts in it, and they are all here. But one account in this list is innocent: it belongs to a savings group, where friends pay in and take turns to get the whole sum. Can you find it?"),
    el("ol", { class: "accounts" }, ...list.map((item) =>
      el("li", {}, el("a", { href: `#/account/${item.place}` },
        el("span", { class: "place", "aria-hidden": "true" }, String(item.place)),
        el("span", { class: "about" },
          el("strong", {}, item.account),
          el("span", {}, item.main_reason),
          el("span", { class: "signs" }, `${item.signs.length > 1 ? "Signs" : "Sign"}: ${item.signs.join(", ").toLowerCase()}`)))))));
}

function transferTable(transfers: engine.Transfer[], account: string) {
  const body = el("tbody");
  const add = (rows: engine.Transfer[]) => body.append(...rows.map((t) => {
    const way = t.receiver === account ? "in" : t.sender === account ? "out" : "between others";
    return el("tr", {}, el("td", {}, t.time), el("td", {}, el("span", { class: `way ${way === "between others" ? "other" : way}` }, way)),
      el("td", {}, t.sender), el("td", {}, t.receiver), el("td", { class: "amount" }, t.amount_text));
  }));
  add(transfers.slice(0, 20));
  const table = el("div", { class: "table", tabindex: "0", role: "region", "aria-label": "Transfers behind this reason" },
    el("table", {}, el("thead", {}, el("tr", {}, ...["Time", "In or out", "From", "To", "Amount"].map((h) => el("th", { scope: "col" }, h)))), body));
  if (transfers.length <= 20) return [table];
  const more = el("button", { type: "button", class: "quiet-button" }, `Show all ${number(transfers.length)}`);
  more.addEventListener("click", () => { add(transfers.slice(20)); more.remove(); });
  return [table, more];
}

async function accountPage(item: engine.Listed) {
  const mine = ++drawing;
  const [rows, reasons] = await Promise.all([engine.getMap(item.account), engine.getReasons(item.account)]);
  const evidence = await Promise.all(reasons.map((r) => engine.getEvidence(item.account, r)));
  if (mine !== drawing) return;

  const holder = el("div");
  const currencies = [...new Set(rows.map((r) => r.currency))];
  const draw = (currency: string) => holder.replaceChildren(moneyMap(item.account, rows, currency));
  draw(item.main_currency);
  const picker = el("select", { id: "currency" }, ...currencies.map((c) => el("option", { value: c }, c)));
  picker.value = item.main_currency;
  picker.addEventListener("change", () => draw(picker.value));

  const innocent = [...new Map(reasons.map((r) => [r.sign, r])).values()];
  show(item.account,
    el("p", { class: "back" }, el("a", { href: "#/list" }, "Back to the list")),
    el("h1", {}, item.account),
    el("p", { class: "lead" }, item.main_reason),
    currencies.length > 1 ? el("p", {}, el("label", { for: "currency" }, "Currency "), picker) : "",
    holder,
    el("section", {}, el("h2", {}, "Why it was picked"),
      ...reasons.map((r, i) => el("article", {}, el("h3", {}, r.title), el("p", {}, r.sentence),
        el("details", {}, el("summary", {}, `See the ${plural(evidence[i]!.length, "transfer", "transfers")}`), ...transferTable(evidence[i]!, item.account))))),
    el("section", {}, el("h2", {}, "What could make this innocent"),
      el("ul", { class: "innocent" }, ...innocent.map((r) => el("li", {}, r.innocent)))),
    el("section", {}, el("h2", {}, "How we follow the money"),
      el("p", {}, "Payments mix inside an account, so no one can say for sure which money went where. We treat it like a queue: the oldest money that came in is the first to go out. If the account sent more than we saw come in, we count the extra as its own money.")));
}

function route() {
  drawing++;
  const [, page, place] = location.hash.split("/");
  // The address holds only a place in the list, never an account name, so browser history stays clean.
  if (!summary || !page) return firstPage();
  const item = page === "account" ? list[Number(place) - 1] : undefined;
  if (item) void accountPage(item).then(() => main.focus());
  else { listPage(); main.focus(); }
}

window.addEventListener("hashchange", route);
// A file dropped on the page would make the browser leave the site. Stop that.
for (const type of ["dragover", "drop"]) window.addEventListener(type, (event) => event.preventDefault());
route();
