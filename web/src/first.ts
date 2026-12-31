// The first screen, the "check your columns" screen, and the work in between.
import { el, number, plural, PRIVATE, svg } from "./dom";
import * as engine from "./engine";
import { newPage, show, focusMain } from "./page";
import { state } from "./state";

const MOST_ROWS = 1_000_000;

export function firstPage(message?: string) {
  newPage();
  const picker = el("input", { type: "file", id: "file", accept: ".csv,.txt,.tsv,.xlsx,text/csv" });
  picker.addEventListener("change", () => picker.files?.[0] && void open(picker.files[0]));
  const sample = el("button", { type: "button", class: "main-button" }, "Try a sample");
  sample.addEventListener("click", () => void openSample());
  // The box sits in the middle of a small money map, so the first screen shows the idea.
  const lines = (direction: string, paths: string[]) =>
    svg("svg", { class: `bands ${direction}`, viewBox: "0 0 100 200", preserveAspectRatio: "none", "aria-hidden": "true" },
      ...paths.map((d) => svg("path", { d })));
  const tools = el("p", { class: "tools", role: "status" }, "Loading the tools");
  engine.loadTools().then(() => { tools.textContent = "The tools are loaded. You can turn off your internet now, then add your file."; })
    .catch(() => { tools.textContent = ""; }); // they load again when a file is added, and that shows any problem
  show("MuleMap",
    el("div", { class: "first" },
      el("div", { class: "hero" },
        el("h1", {}, "Drop in your transfers. See who is moving money for ", el("em", {}, "someone else.")),
        el("p", { class: "lead" }, "Nothing leaves your computer. No sign-up, and it is free. ", el("a", { href: "#/privacy" }, "How we keep your file safe")),
        message && el("p", { class: "problem", role: "alert" }, message),
        el("div", { class: "gate" },
          lines("in", ["M0 8C50 8 50 66 100 66V80C50 80 50 22 0 22Z", "M0 58C50 58 50 82 100 82V90C50 90 50 66 0 66Z",
            "M0 104C50 104 50 92 100 92V112C50 112 50 124 0 124Z", "M0 170C50 170 50 114 100 114V124C50 124 50 180 0 180Z"]),
          el("div", { class: "box" },
            el("label", { class: "drop", for: "file" }, el("strong", { class: "wide-only" }, "Drop a CSV or Excel file here"), el("span", { class: "wide-only" }, "or choose a file"),
              el("strong", { class: "phone-only" }, "Choose a CSV or Excel file")),
            picker,
            tools,
            el("p", { class: "or" }, "No file? The sample has three months of made-up transfers, with mule accounts hidden in it."),
            sample),
          lines("out", ["M0 70C50 70 50 34 100 34V62C50 62 50 98 0 98Z", "M0 100C50 100 50 130 100 130V150C50 150 50 120 0 120Z"]))),
      el("section", {},
        el("h2", {}, "What is a mule account?"),
        el("p", {}, "It is an account that takes in money and passes it on for someone else, often to hide where stolen money went. The owner may be part of it, or may have been tricked."),
        el("p", {}, "MuleMap looks for signs of this, such as money that comes in and leaves again within hours. It gives you a list of accounts worth checking, and the reason for each one.")),
      el("section", {},
        el("h2", {}, "What your file needs"),
        el("p", {}, "One transfer on each row, with a date, a sender, a receiver and an amount. A time helps a lot, because speed is the main sign. Any currency works."),
        example(),
        el("p", {}, "A normal statement for one account often does not name the other account. MuleMap cannot use that, because it needs to see both sides."))));
}

const example = () =>
  el("div", { class: "table example", tabindex: "0", role: "region", "aria-label": "Example of a file that works" },
    el("table", {},
      el("thead", {}, el("tr", {}, ...["Date", "Sender", "Receiver", "Amount", "Currency"].map((h, i) => el("th", { scope: "col", class: i === 3 ? "amount" : "" }, h)))),
      el("tbody", {}, ...[["2026-03-02 09:14", "0123456789", "0987654321", "150,000", "NGN"], ["2026-03-02 11:40", "0987654321", "Corner Shop", "145,000", "NGN"]]
        .map((r) => el("tr", {}, ...r.map((c, i) => el("td", { class: i === 3 ? "amount" : "" }, ...(i ? [c] : [el("span", {}, c.slice(0, 10)), " ", el("span", {}, c.slice(11))]))))))));

function working() {
  const page = newPage();
  const bar = el("progress", { max: "1", value: "0", "aria-label": "Progress" });
  const text = el("p", { role: "status" }, "Getting ready");
  show("Working", el("div", { class: "working" }, el("h1", {}, "Working on it"), text, bar,
    el("p", { class: "lead" }, "All of this happens on your computer.")));
  const progress: engine.Progress = (message, share) => {
    if (text.textContent !== message) text.textContent = message;
    bar.value = share;
  };
  return { page, progress };
}

function failed(error: unknown) {
  console.error(error);
  firstPage(error instanceof engine.FileProblem ? error.message
    : "Something went wrong and we could not finish. The file may be too big for this browser, or the connection dropped. Try again, or try a newer browser.");
  focusMain();
}

async function openSample() {
  const { progress } = working();
  try {
    progress("Getting the sample", 0);
    const answer = await fetch(new URL("samples/sample-transfers.csv", document.baseURI));
    if (!answer.ok) throw new Error(`The sample did not load (${answer.status})`);
    const view = await engine.openFile(new File([await answer.blob()], "sample-transfers.csv"), progress);
    await engine.cleanFile(view.guess, { dayFirst: null, dropRepeats: false, currency: "" });
    again = undefined;
    await finish(view, true, progress);
  } catch (error) { failed(error); }
}

export async function open(file: File) {
  const { progress } = working();
  try {
    const view = await engine.openFile(file, progress);
    if (view.rows > MOST_ROWS) tooManyRows(view);
    else columnsPage(view, view.guess);
  } catch (error) { failed(error); }
}

function tooManyRows(view: engine.FileView) {
  newPage();
  const anyway = el("button", { type: "button", class: "quiet-button" }, "Try it here anyway");
  anyway.addEventListener("click", () => columnsPage(view, view.guess));
  show("A very big file",
    el("h1", {}, "This file is very big for a browser"),
    el("p", { class: "lead" }, `It has ${number(view.rows)} rows. A browser works well up to about ${number(MOST_ROWS)}.`),
    el("p", {}, "The command line tool gives the same answers and can take much bigger files. It is free, and it also runs only on your computer."),
    el("p", {}, el("a", { href: "https://github.com/MelvTheGoat/mulemap#big-files" }, "How to use the command line tool")),
    anyway);
  focusMain();
}

const ROLES: [engine.Role, string, boolean][] = [
  ["date", "Date", true], ["time", "Time, if it has its own column", false], ["sender", "Sender (money from)", true],
  ["receiver", "Receiver (money to)", true], ["amount", "Amount", true], ["currency", "Currency", false],
];
const SHORT: Record<engine.Role, string> = { date: "Date", time: "Time", sender: "Sender", receiver: "Receiver", amount: "Amount", currency: "Currency" };

function columnsPage(view: engine.FileView, start: engine.Columns, askDates = false) {
  newPage();
  const chosen: engine.Columns = { ...start };
  const table = el("div", { class: "table preview", tabindex: "0", role: "region", "aria-label": "The first rows of your file" });
  const problem = el("p", { class: "problem", role: "alert", hidden: "" });
  const currency = el("input", { id: "currency", type: "text", maxlength: "12", placeholder: "NGN", ...PRIVATE });
  const currencyRow = el("p", { class: "field" }, el("label", { for: "currency" }, "Your file has no currency column. Which currency is it? You can leave this empty."), currency);

  const draw = () => {
    const roleOf = new Map(Object.entries(chosen).filter(([, col]) => col).map(([role, col]) => [col, role as engine.Role]));
    table.replaceChildren(el("table", {},
      el("thead", {}, el("tr", {}, ...view.columns.map((c) => {
        const role = roleOf.get(c.col);
        return el("th", { scope: "col", class: role ? "used" : "" }, el("span", { class: "role" }, role ? SHORT[role] : "Not used"), c.title);
      }))),
      el("tbody", {}, ...view.first.map((row) => el("tr", {}, ...row.map((cell, i) => el("td", { class: roleOf.has(view.columns[i]!.col) ? "used" : "" }, cell)))))));
    currencyRow.hidden = !!chosen.currency;
  };
  const isTwin = (title: string) => view.columns.filter((c) => c.title === title).length > 1;
  const fields = ROLES.map(([role, label, needed]) => {
    const select = el("select", { id: `role-${role}` }, el("option", { value: "" }, needed ? "Choose a column" : "None"),
      ...view.columns.map((c, i) => el("option", { value: c.col }, isTwin(c.title) ? `${c.title} (column ${i + 1})` : c.title)));
    select.value = chosen[role] ?? "";
    select.addEventListener("change", () => {
      if (select.value) chosen[role] = select.value; else delete chosen[role];
      draw();
    });
    return el("p", { class: "field" }, el("label", { for: `role-${role}` }, label), select);
  });

  const radio = (value: string, label: string) =>
    el("label", {}, el("input", { type: "radio", name: "dates", value }), ` ${label}`);
  const dates = askDates && el("fieldset", {}, el("legend", {}, "Your dates can be read in two ways. What does 03/04/2026 mean in this file?"),
    radio("day", "3 April"), radio("month", "March 4"));

  const go = el("button", { type: "submit", class: "main-button" }, "Find the accounts");
  const form = el("form", {}, el("div", { class: "fields" }, ...fields), currencyRow, dates, problem, go);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const missing = ROLES.filter(([role, , needed]) => needed && !chosen[role]).map(([role]) => SHORT[role].toLowerCase());
    const answer = form.querySelector<HTMLInputElement>("input[name=dates]:checked")?.value;
    const say = (text: string) => { problem.textContent = text; problem.hidden = false; };
    if (missing.length) return say(`Choose a column for: ${missing.join(", ")}.`);
    if (chosen.sender === chosen.receiver) return say("The sender and the receiver cannot be the same column.");
    if (askDates && !answer) return say("Tell us how to read the dates.");
    void run(view, chosen, { dayFirst: answer ? answer === "day" : null, dropRepeats: false, currency: currency.value }, !askDates);
  });
  draw();

  const oneSided = !start.sender || !start.receiver;
  show("Check your columns",
    el("h1", {}, askDates ? "One question about the dates" : "Is this right?"),
    el("p", { class: "lead" }, `${view.name} has ${plural(view.rows, "row", "rows")}. We guessed what each column is. Change anything that is wrong.`),
    oneSided && el("div", { class: "notice" },
      el("p", {}, el("strong", {}, "We could not find both a sender and a receiver.")),
      el("p", {}, "This may be a statement for one account. MuleMap needs to see both sides of each transfer. If the file has both, choose the columns below. If not, it needs to look like this:"),
      example()),
    form,
    el("h2", {}, "The first rows of your file"), table);
  focusMain();
}

async function run(view: engine.FileView, columns: engine.Columns, choices: engine.Choices, mayAsk: boolean) {
  const { progress } = working();
  try {
    progress("Checking each row", 0.55);
    const unclear = await engine.cleanFile(columns, choices);
    if (unclear && mayAsk) return columnsPage(view, columns, true);
    const summary = await engine.getSummary();
    if (!summary.transfers) {
      const problems = await engine.getProblems();
      throw new engine.FileProblem(`We could not use any row in this file. ${problems.slice(0, 3).map((p) => p.sentence).join(" ")} Check that you chose the right columns.`);
    }
    again = () => run(view, columns, { ...choices, dropRepeats: true }, false);
    await finish(view, false, progress);
  } catch (error) { failed(error); }
}

/** Do it all again without the repeated rows. */
export let again: (() => Promise<void>) | undefined;

async function finish(view: engine.FileView, isSample: boolean, progress: engine.Progress) {
  await engine.findAccounts(progress);
  state.summary = await engine.getSummary();
  state.list = await engine.getList();
  state.isSample = isSample;
  state.fileName = view.name;
  state.marks.clear();
  state.secondOpinion = undefined;
  if (location.hash === "#/list") window.dispatchEvent(new HashChangeEvent("hashchange"));
  else location.hash = "#/list";
}
