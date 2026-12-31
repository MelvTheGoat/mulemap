// The list of accounts worth checking, and what was wrong with the file.
import { el, number, plural } from "./dom";
import * as engine from "./engine";
import { again } from "./first";
import { focusMain, isCurrent, newPage, show } from "./page";
import { MARKS, markOf, state } from "./state";

const AT_A_TIME = 100;

export const pickedBy = (item: engine.Listed) =>
  item.by_rules && item.by_normal ? "the rules and learned normal" : item.by_rules ? "the rules" : "learned normal";

let asked: { list: engine.Listed[]; answer: Promise<void> } | undefined;

/** Ask the trained model, once for each file. It is slow on a big file, so nothing on the screen waits for it. */
export function askModel() {
  if (asked?.list !== state.list) asked = { list: state.list, answer: runModel(state.list) };
  return asked.answer;
}

async function runModel(list: engine.Listed[]) {
  const answer = await engine.getSecondOpinion().catch((error) => { console.error(error); return "failed" as const; });
  if (state.list !== list) return; // the visitor has moved on to another file
  state.secondOpinion = answer;
  for (const place of document.querySelectorAll<HTMLElement>("[data-opinion]")) place.textContent = opinion(place.dataset.opinion!);
}

export const opinionSpan = (account: string) => el("span", { "data-opinion": account }, opinion(account));

function opinion(account: string): string {
  if (state.secondOpinion === "failed") return "The trained model could not run in this browser.";
  if (!state.secondOpinion) return "The trained model is still working.";
  const place = state.secondOpinion.get(account);
  return place ? `Second opinion: the trained model puts it at ${number(place)} of ${number(state.secondOpinion.size)}.` : "The trained model has no view on this one.";
}

export async function listPage() {
  const page = newPage();
  const { list, isSample } = state;
  const s = state.summary!;
  const problems = await engine.getProblems();
  if (!isCurrent(page)) return;

  const items = el("ol", { class: "accounts" });
  const addTo = (from: number) => items.append(...list.slice(from, from + AT_A_TIME).map(row));
  addTo(0);
  const more = el("button", { type: "button", class: "quiet-button" }, "Show more");
  let shown = AT_A_TIME;
  more.addEventListener("click", () => {
    addTo(shown);
    (items.children[shown]?.querySelector("a") as HTMLElement | null)?.focus();
    shown += AT_A_TIME;
    more.hidden = shown >= list.length;
  });
  more.hidden = shown >= list.length;

  const save = el("button", { type: "button", class: "quiet-button" }, "Download this list as CSV");
  save.addEventListener("click", async () => {
    save.disabled = true;
    save.textContent = "Getting the list ready";
    await askModel();
    if (isCurrent(page)) await downloadList();
    save.disabled = false;
    save.textContent = "Download this list as CSV";
  });

  const clear = el("button", { type: "button", class: "quiet-button" }, "Clear this file");
  clear.addEventListener("click", () => {
    history.replaceState(null, "", location.pathname);
    location.reload(); // a fresh page holds nothing of the old one
  });

  show("Accounts worth checking",
    el("h1", {}, list.length ? `${plural(list.length, "account", "accounts")} worth checking` : "No account stands out"),
    el("p", { class: "lead" }, `We read ${plural(s.transfers, "transfer", "transfers")} between ${number(s.accounts)} accounts, ${s.first_day === s.last_day ? `on ${s.first_day}` : `from ${s.first_day} to ${s.last_day}`}.`),
    el("p", {}, list.length
      ? "The ones to look at first are at the top. Being here is not proof of anything. Open an account to see why it was picked."
      : "None of the accounts showed enough of the signs we look for. That does not prove they are all fine."),
    isSample && el("p", { class: "notice" }, "This is the sample, so we know the answer. We hid mule accounts in it, and they are all here. But one account in this list is innocent: it belongs to a savings group, where friends pay in and take turns to get the whole sum. Can you find it?"),
    s.days_only && el("p", { class: "notice" }, "This file has dates but no times. If money came in and went out on the same day, we cannot tell which was first. We take it that it came in first, so some accounts may look faster than they were."),
    fileNotes(problems, s),
    list.length > 0 && items, more,
    el("p", { class: "row" }, list.length > 0 && save, clear),
    el("p", { class: "small" }, "Your file is only in this tab. Closing the tab clears it too."));
  focusMain();
}

function row(item: engine.Listed) {
  const { mark } = markOf(item.account);
  return el("li", {}, el("a", { href: `#/account/${item.place}` },
    el("span", { class: "place", "aria-hidden": "true" }, String(item.place)),
    el("span", { class: "about" },
      el("strong", {}, item.account),
      el("span", {}, item.main_reason),
      el("span", { class: "small wide-only" }, `Picked by ${pickedBy(item)}.`),
      mark && el("span", { class: `mark ${mark}` }, MARKS[mark]))));
}

/** What was wrong with the file, with the rows themselves. */
function fileNotes(problems: engine.Problem[], s: engine.Summary) {
  if (!problems.length && !s.to_self) return false;
  const skipped = problems.filter((p) => p.is_skipped).reduce((sum, p) => sum + p.row_count, 0);
  const notes = problems.map((p) => {
    const holder = el("div");
    const details = el("details", {}, el("summary", {}, p.sentence), holder);
    details.addEventListener("toggle", () => { if (details.open && !holder.childElementCount) void fillRows(holder, p); });
    return el("li", {}, details, p.problem === "repeat" && again && repeatButton());
  });
  if (s.to_self) notes.push(el("li", {}, `${plural(s.to_self, "transfer goes", "transfers go")} from an account to itself. We read them, but they do not count as moving money.`));
  return el("section", { class: "file-notes" },
    el("h2", {}, skipped ? `${plural(skipped, "row was", "rows were")} left out` : "About your file"),
    el("ul", {}, ...notes));
}

function repeatButton() {
  const button = el("button", { type: "button", class: "quiet-button" }, "Leave out the copies and run again");
  button.addEventListener("click", () => void again?.());
  return button;
}

async function fillRows(holder: HTMLElement, p: engine.Problem) {
  const LIMIT = 50;
  const [columns, rows] = await Promise.all([engine.getTitles(), engine.getProblemRows(p.problem, LIMIT)]);
  holder.replaceChildren(
    el("div", { class: "table", tabindex: "0", role: "region", "aria-label": "Rows with this problem" },
      el("table", {},
        el("thead", {}, el("tr", {}, ...["Row", ...columns].map((h) => el("th", { scope: "col" }, h)))),
        el("tbody", {}, ...rows.map((r) => el("tr", {}, ...[number(r.row_no), ...r.cells].map((c) => el("td", {}, c))))))),
    p.row_count > LIMIT ? el("p", { class: "small" }, `These are the first ${LIMIT} of ${number(p.row_count)}.`) : "");
}

/** Excel runs a cell that starts with one of these as a formula. A quote mark in front makes it plain text. */
export function safeCell(value: string): string {
  const text = /^[\s]*[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

async function downloadList() {
  const reasons = await engine.getAllReasons();
  const lines = [["place", "account", "picked_by", "reasons", "trained_model_place", "your_mark", "your_note"]];
  for (const item of state.list) {
    const { mark, note } = markOf(item.account);
    const place = state.secondOpinion instanceof Map ? state.secondOpinion.get(item.account) : undefined;
    lines.push([String(item.place), item.account, pickedBy(item), reasons.get(item.account) ?? "", place ? String(place) : "", mark && MARKS[mark], note]);
  }
  // The first character tells Excel that this is UTF-8, so names with accents stay right.
  const text = "\uFEFF" + lines.map((l) => l.map(safeCell).join(",")).join("\r\n") + "\r\n";
  const address = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  el("a", { href: address, download: "accounts-worth-checking.csv" }).click();
  setTimeout(() => URL.revokeObjectURL(address), 10_000);
}
