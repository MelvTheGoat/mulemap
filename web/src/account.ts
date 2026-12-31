// The page for one account: the map, the timeline, the reasons, and room for the visitor's own view.
import { el, number, plural, PRIVATE } from "./dom";
import * as engine from "./engine";
import { askModel, opinionSpan, pickedBy } from "./list";
import { moneyMap } from "./map";
import { focusMain, isCurrent, newPage, show } from "./page";
import { MARKS, type Mark, markOf, state } from "./state";
import { timeline } from "./timeline";

function table(heads: string[], rows: (Node | string)[][], label: string, first = 20, kind = ""): Node[] {
  const amountAt = heads.length - 1;
  const body = el("tbody");
  const add = (some: (Node | string)[][]) =>
    body.append(...some.map((r) => el("tr", { role: "row" }, ...r.map((c, i) => el("td", { role: "cell", class: i === amountAt ? "amount" : "" }, c)))));
  add(rows.slice(0, first));
  const region = el("div", { class: "table", tabindex: "0", role: "region", "aria-label": label },
    el("table", { role: "table", class: kind }, el("thead", {}, el("tr", { role: "row" }, ...heads.map((h, i) => el("th", { role: "columnheader", scope: "col", class: i === amountAt ? "amount" : "" }, h)))), body));
  if (rows.length <= first) return [region];
  const more = el("button", { type: "button", class: "quiet-button" }, `Show all ${number(rows.length)}`);
  more.addEventListener("click", () => { add(rows.slice(first)); more.remove(); region.focus(); });
  return [region, more];
}

const transferTable = (transfers: engine.Transfer[], account: string) =>
  table(["Row in your file", "Time", "In or out", "From", "To", "Amount"], transfers.map((t) => {
    const way = t.receiver === account ? "in" : t.sender === account ? "out" : "other";
    return [number(t.id), t.time, el("span", { class: `way ${way}` }, way === "other" ? "between others" : way), t.sender, t.receiver, t.amount_text];
  }), "Transfers behind this reason", 20, "moves proof");

export async function accountPage(item: engine.Listed) {
  const page = newPage();
  const { account } = item;
  const [rows, reasons] = await Promise.all([engine.getMap(account), engine.getReasons(account)]);
  if (!isCurrent(page)) return;

  const holder = el("div");
  const currencies = [...new Set(rows.map((r) => r.currency))];
  const draw = async (currency: string) => {
    const [bars, stays] = await Promise.all([engine.getTimeline(account, currency), engine.getStays(account, currency)]);
    if (!isCurrent(page)) return;
    holder.replaceChildren(
      moneyMap(account, rows, currency),
      el("h2", {}, "When money came and went"),
      timeline(bars, currency),
      el("h3", { class: "stay-title" }, "How long money stayed"),
      ...(stays.length ? table(["Came in", "From", "Stayed", "Went out", "To", "Amount"],
        stays.map((s) => [s.came, s.sender, s.stayed || "Still there", s.went, s.receiver ?? "", s.amount_text]), "How long money stayed", 6, "moves stays")
        : [el("p", {}, "No money came in, so there is nothing to follow.")]),
      stays.length > 0 && stays.length % 200 === 0 ? el("p", { class: "small" }, "These are the 200 biggest pieces.") : "",
      el("details", { class: "how" }, el("summary", {}, "How do we know which money went where?"),
        el("p", {}, "No one can know for sure, because payments mix inside an account. We treat it like a queue: the oldest money that came in is the first to go out. If the account sent more than we saw come in, we count the extra as its own money.")));
  };
  await draw(item.main_currency);
  if (!isCurrent(page)) return;
  const picker = el("select", { id: "currency" }, ...currencies.map((c) => el("option", { value: c }, c || "Not given")));
  picker.value = item.main_currency;
  picker.addEventListener("change", () => void draw(picker.value));

  const reasonBlock = (r: engine.Reason) => {
    const inside = el("div");
    const details = el("details", {}, el("summary", {}, "See the transfers"), inside);
    details.addEventListener("toggle", async () => {
      if (details.open && !inside.childElementCount) inside.replaceChildren(...transferTable(await engine.getEvidence(account, r), account));
    });
    return el("article", {}, el("h3", {}, r.title), el("p", {}, r.sentence), el("p", { class: "small" }, r.method === "rules" ? "Found by the rules" : "Found by learned normal"), details);
  };
  const innocent = [...new Map(reasons.map((r) => [r.sign, r.innocent])).values()];

  show(`Account ${item.place} on the list`,
    el("p", { class: "back" }, el("a", { href: "#/list" }, "Back to the list")),
    el("h1", {}, account),
    el("p", { class: "lead" }, item.main_reason),
    currencies.length > 1 && el("p", { class: "field" }, el("label", { for: "currency" }, "This account uses more than one currency. Show:"), picker),
    holder,
    el("section", {}, el("h2", {}, "Why it was picked"),
      el("p", {}, `It is number ${item.place} of ${number(state.list.length)} on the list. It was picked by ${pickedBy(item)}.`),
      ...reasons.map(reasonBlock),
      el("article", {}, el("h3", {}, "The trained model's view"), el("p", {}, opinionSpan(account)),
        el("p", { class: "small" }, "This is only a second opinion, and it does not change the list. The model learned from one set of made-up bank data. In our test on other data it missed almost every mule, so do not lean on it."))),
    el("section", {}, el("h2", {}, "What could make this innocent"),
      el("ul", { class: "innocent" }, ...innocent.map((text) => el("li", {}, text)))),
    yourView(item));
  focusMain();
  void askModel(); // after the page is drawn, because it is slow on a big file
}

function yourView(item: engine.Listed) {
  const now = markOf(item.account);
  const save = () => {
    const mark = (box.querySelector<HTMLInputElement>("input:checked")?.value ?? "") as Mark;
    state.marks.set(item.account, { mark, note: note.value.trim() });
  };
  const note = el("textarea", { id: "note", rows: "3", maxlength: "2000", ...PRIVATE });
  note.value = now.note;
  note.addEventListener("input", save);
  const choice = (value: Mark, label: string) => {
    const input = el("input", { type: "radio", name: "mark", value });
    input.checked = now.mark === value;
    input.addEventListener("change", save);
    return el("label", {}, input, ` ${label}`);
  };
  const box = el("fieldset", {}, el("legend", {}, "Your view of this account"),
    choice("fine", MARKS.fine), choice("look", MARKS.look), choice("", "Not decided"));
  const next = state.list[item.place]; // places start at 1, so this is the next one
  return el("section", { class: "your-view" }, el("h2", {}, "What do you think?"), box,
    el("p", { class: "field" }, el("label", { for: "note" }, "Note"), note),
    el("p", { class: "small" }, "Marks and notes stay in this tab. They are gone when you close it, so download the list or save the case note."),
    el("p", { class: "row" }, el("a", { class: "main-button", href: `#/note/${item.place}` }, "Make a case note"),
      next && el("a", { href: `#/account/${next.place}` }, "Next account")));
}

/** One page to print or save as PDF. Facts only, and room for the person's own decision. */
export async function notePage(item: engine.Listed) {
  const page = newPage();
  const { account } = item;
  const [rows, reasons, money] = await Promise.all([engine.getMap(account), engine.getReasons(account), engine.getMoney(account)]);
  if (!isCurrent(page)) return;
  const { mark, note } = markOf(account);
  const print = el("button", { type: "button", class: "main-button" }, "Print or save as PDF");
  print.addEventListener("click", () => window.print());
  const side = (isOut: number) => rows.filter((r) => r.is_out === isOut)
    .map((r) => [r.other ?? `${plural(r.accounts, "other account", "other accounts")}`, number(r.transfers), r.amount_text]);
  const s = state.summary!;
  show(`Case note ${item.place}`,
    el("p", { class: "back no-print" }, el("a", { href: `#/account/${item.place}` }, "Back to the account")),
    el("p", { class: "no-print row" }, print),
    el("article", { class: "note-page" },
      el("h1", {}, "Case note"),
      el("dl", {},
        ...[["Account", account], ["File", `${state.fileName}, ${number(s.transfers)} transfers, ${s.first_day} to ${s.last_day}`],
          ["Made on", new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })],
          ["Made with", "MuleMap. It lists accounts worth checking. It does not say anyone did wrong."]]
          .flatMap(([k, v]) => [el("dt", {}, k!), el("dd", {}, v!)])),
      el("h2", {}, "Money"),
      el("ul", {}, ...money.map((m) => el("li", {}, m.sentence))),
      el("h2", {}, "Why it was picked"),
      el("ul", {}, ...reasons.map((r) => el("li", {}, el("strong", {}, `${r.title}. `), r.sentence))),
      el("div", { class: "two" },
        el("div", {}, el("h3", {}, "Money in"), ...table(["From", "Transfers", "Amount"], side(0), "Money in")),
        el("div", {}, el("h3", {}, "Money out"), ...table(["To", "Transfers", "Amount"], side(1), "Money out"))),
      el("h2", {}, "What could make this innocent"),
      el("ul", {}, ...[...new Set(reasons.map((r) => r.innocent))].slice(0, 4).map((t) => el("li", {}, t))),
      (mark || note) && el("div", {}, el("h2", {}, "Mark and note"), el("p", {}, [mark && MARKS[mark], note].filter(Boolean).join(". "))),
      el("h2", {}, "Decision, written by a person"),
      el("div", { class: "decision" }),
      el("p", { class: "sign" }, el("span", {}, "Name"), el("span", {}, "Date"), el("span", {}, "Signature"))));
  focusMain();
}
