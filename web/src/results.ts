// Every number on this page comes from a file in the "results" folder. A script writes those files.
import testA from "../../results/test_a.json";
import accounts from "../../results/test_accounts.json";
import testB from "../../results/test_b.json";
import testC from "../../results/test_c.json";
import clues from "../../results/clues.json";
import facts from "../../results/facts.json";
import { el, number } from "./dom";
import { focusMain, newPage, show } from "./page";

const score = (x: number) => (x * 100).toFixed(1);
const percent = (x: number) => `${Math.round(x * 100)}%`;
const range = ([low, high]: number[]) => `${Math.round(low! * 100)} to ${Math.round(high! * 100)}%`;
const p = (text: string) => el("p", {}, text);
const h2 = (text: string) => el("h2", {}, text);

function table(caption: string, heads: string[], rows: (string | Node)[][]) {
  return el("div", { class: "table", tabindex: "0", role: "region", "aria-label": caption },
    el("table", {}, el("caption", {}, el("span", {}, caption)),
      el("thead", {}, el("tr", {}, ...heads.map((h, i) => el("th", { scope: "col", class: i ? "n" : "" }, h)))),
      el("tbody", {}, ...rows.map((r) => el("tr", {}, ...r.map((c, i) => el("td", { class: i ? "n" : "" }, c)))))));
}
const two = (top: string, small: string) => { const box = el("span", {}, top); box.append(el("br"), el("span", { class: "small" }, small)); return box; };

const TYPES: Record<string, string> = {
  "FAN-IN": "Fan-in: many pay one", "FAN-OUT": "Fan-out: one pays many", "GATHER-SCATTER": "Gather, then scatter",
  "SCATTER-GATHER": "Scatter, then gather", CYCLE: "Round trip", BIPARTITE: "Group to group", STACK: "Two layers of group to group", RANDOM: "Random path",
};
type Found = { transfers_found: number; transfers_range: number[]; cases_found: number; cases_range: number[] };
type TypeRow = { transfers: number; cases: number; rules: Found; normal: Found; saw: Found; never_saw: Found };

function hiddenTable(caption: string, view: Record<string, TypeRow>, unit: "transfers" | "cases") {
  const cell = (f: Found) => two(percent(f[`${unit}_found`]), range(f[`${unit}_range`]));
  return table(caption, ["Type", "Rules", "Learned normal", "Model that saw it", "Model that never saw it"],
    Object.entries(view).map(([k, r]) => [two(TYPES[k] ?? k, `${number(r[unit])} ${unit}`), cell(r.rules), cell(r.normal), cell(r.saw), cell(r.never_saw)]));
}

export function resultsPage() {
  newPage();
  type Spread = { mean: number; low: number; high: number };
  const f = (s: Spread) => two(score(s.mean), `${score(s.low)} to ${score(s.high)}`);
  const models = Object.entries(testA.models) as [keyof typeof testA.names, Record<string, { f1: Spread; precision: Spread; recall: Spread }>][];
  const files = Object.values(accounts.files);
  const d = accounts.test_d;
  const views = testB.views as unknown as Record<string, Record<string, Record<string, TypeRow>>>;
  const hi = facts["HI-Small"];
  const kinds = Object.values(testC.rows);
  const missed = kinds.filter((r) => r.met === false), mules = kinds.filter((r) => r.is_mule);

  show("Results", el("div", { class: "text" },
    el("h1", {}, "Results, with the bad ones"),
    el("p", { class: "lead" }, "How well does MuleMap work? We tested it in five ways. A script writes every number here, and anyone can run it again."),
    el("p", { class: "notice" }, "All of this is made-up data, because banks do not publish real data. Real life will be harder. These numbers do not tell you how right MuleMap is on your file."),
    p(`The data is IBM's set for testing money laundering tools. It has ${number(hi.transfers)} transfers, and ${number(hi.laundering)} of them are laundering. That is 1 in ${number(hi.one_in)}. So a tool that never flags anything is right 99.9% of the time, and useless. This is why we never talk about accuracy.`),

    h2("Test A: next to published results"),
    p("The score is called F1. It is 100 if a tool finds all the laundering with no false alarms, and 0 if it finds none. The model learned from the first 60% of the time, and we tested it on the last 20%."),
    table("F1 for finding laundering transfers. The small numbers show the spread over 3 runs.",
      ["Model", "Full test", "Without the last days", "Only the last days"],
      [...models.map(([k, m]) => [testA.names[k], f(m.all!.f1), f(m.without_last_days!.f1), f(m.only_last_days!.f1)]),
        ...Object.entries(testA.simple_rules).map(([k, r]) => [k, score(r.all.f1), score(r.without_last_days.f1), score(r.only_last_days.f1)]),
        ...Object.entries(testA.published).map(([k, v]) => [`Published by IBM: ${k}`, v.toFixed(1), "not given", "not given"])]),
    p(`Two things in this data make scores look better than they are. First, from 11 September 2022 there are only ${number(hi.last_days_transfers)} transfers, and ${number(hi.last_days_laundering)} of them are laundering. That makes those days easy. Second, ${number(hi.laundering_by_ach)} of the ${number(hi.laundering)} laundering transfers use one payment type, called ACH. So the fair number for our model is the first row, without the last days.`),
    p(`How easy are the last days? There, a rule that flags every ACH transfer scores ${score(testA.simple_rules["Flag every ACH transfer"].only_last_days.f1)}. No skill is needed. On all the other days, the same rule scores ${score(testA.simple_rules["Flag every ACH transfer"].without_last_days.f1)}.`),
    p(`Our own rules do very badly here, with a score below 1. They look for money that comes in and goes out fast. In this data, only ${percent(clues.laundering_passed_on_within_a_day)} of laundering transfers are followed, within a day, by the receiver sending laundered money on.`),
    p("If you add the payment type, our score is higher than IBM's. Please do not read that as a win. The payment type gives much of the answer away, and one more run moves our score by several points."),
    p("Our setup is close to IBM's, but not the same. We made our own formulas, did not search for the best settings as they did, and used three runs where they used four. So a small gap means little."),

    h2("Test B: the hidden type"),
    p("Real criminals change their ways. So for each of 8 types of laundering, we took that type out of the training data. Then we checked if the model could still find it."),
    p(`Every method was allowed the same number of false alarms: ${testB.false_alarms_per_1000} in every 1,000 normal transfers. The small numbers are the likely range. There are few cases of each type, so the ranges are wide and small gaps mean nothing.`),
    hiddenTable("Share of transfers found, without the payment type", views.without_type!.all!, "transfers"),
    hiddenTable("Share of cases where we found at least one transfer, without the payment type", views.without_type!.all!, "cases"),
    el("details", {}, el("summary", {}, "The same, without the last days"),
      hiddenTable("Share of transfers found, without the payment type or the last days", views.without_type!.without_last_days!, "transfers"),
      hiddenTable("Share of cases found, without the payment type or the last days", views.without_type!.without_last_days!, "cases")),
    el("details", {}, el("summary", {}, "The same, with the payment type"),
      hiddenTable("Share of transfers found, with the payment type", views.with_type!.all!, "transfers"),
      hiddenTable("Share of transfers found, with the payment type and without the last days", views.with_type!.without_last_days!, "transfers")),
    el("h3", {}, "What this tells us"),
    p("The rules and learned normal fail this test. They find almost nothing at this strict limit. The trained model finds most of the laundering, even the types it never saw. That sounds great, so we looked for the reason."),
    p(`The reason is mostly the data. Here, ${percent(clues.first_meeting.laundering)} of laundering transfers are between two accounts that never dealt with each other before. For normal transfers it is ${percent(clues.first_meeting.normal)}. This helps with every type, so hiding one type hides very little. When we mixed up what the model knows about earlier dealings between the two, it went from finding ${percent(clues.found_with_all)} of all laundering to ${percent(clues.found_without["Whether the two dealt with each other before"])}. These numbers leave out the last days.`),
    p("In real life, honest people often pay someone new. So do not expect the model to find new tricks this well on real data."),
    p(`One limit: another ${number(testB.no_named_type)} laundering transfers have no named type. Some may look like the hidden type and stay in the training data. So the last column may look better than it should.`),
    p("The rules and learned normal only see what had happened by the time of each transfer. On your file they look back over everything, so they do a different job here."),

    h2("Test C: innocent accounts that look guilty"),
    p(`We made up ${testC.towns} small towns with honest accounts that move money in ways a mule might. Before the first run we set a target: each honest kind should be on the list at most ${percent(testC.target_innocent)} of the time, and at least ${percent(testC.target_mules)} of mules should be on it.`),
    table("How often each kind of account is on the list", ["Kind of account", "On the list", "Target", "By rules", "By learned normal", "By trained model"],
      kinds.map((r) => [two(r.name, `${number(r.accounts)} accounts`), two(percent(r.listed), range(r.range)), r.met === null ? "none set" : r.met ? "met" : "missed",
        percent(r.by_rules), percent(r.by_normal), percent(r.by_model)])),
    missed.length > 0 && el("p", {}, el("strong", {}, `We missed the target for: ${missed.map((r) => r.name.toLowerCase().replace("pos agent", "POS agent")).join(", ")}.`),
      " These accounts really do take in money and pass it on within hours. From transfers alone, they look the same as a mule. We did not change the rules after seeing this, because that would only teach MuleMap to pass our own test."),
    p("So if you know that an account is an employer, a payment agent or a savings group, mark it as fine. Every account page says what could make it innocent, and a person must decide."),
    p(`The trained model has no list of its own, so here it gets a list of the same length. It finds ${percent(Math.min(...mules.map((r) => r.by_model)))} to ${percent(Math.max(...mules.map((r) => r.by_model)))} of these mules. It learned from IBM's data, and this data looks different. That is why it never changes your list.`),
    p("The mules in this test are our own idea of a mule, so finding them is easier than in real life."),

    h2("Whole accounts: are the first 100 right?"),
    p("A visitor sees a list of accounts, not transfers. So we took the first 100 accounts and counted the mules. Here, a mule is an account that got laundered money and then sent laundered money on."),
    table("Mules in the first 100 accounts", ["Way of picking", "HI-Small", "HI-Small without the last days", "LI-Small (Test D)"], [
      ...([["MuleMap's list", "list"], ["Rules only", "rules"], ["Learned normal only", "normal"], ["Most active accounts", "simple"]] as const)
        .map(([name, k]) => [name, ...files.map((r) => String(r.top_100[k].mules))]),
      ["Trained model", ...files.map((r) => two(String(r.top_100.model.mules), `${Math.min(...r.top_100.model.mules_by_seed)} to ${Math.max(...r.top_100.model.mules_by_seed)}`))],
      ["Picking by chance", ...files.map((r) => r.by_chance.toFixed(2))],
      ["Mules among all accounts", ...files.map((r) => two(number(r.mules), `of ${number(r.accounts)}`))],
    ]),
    p("Each file here is the last 20% of the set, as if a visitor had dropped it in. The trained model learned from the first 60% of HI-Small. It never saw LI-Small."),
    p(`On this data the list does badly: the first 100 accounts of the three files hold ${files.map((r) => r.top_100.list.mules).join(", ").replace(/, (\d+)$/, " and $1")} mules. The full list is better than chance, but not by enough. In the first file it holds ${percent(files[0]!.listed / files[0]!.accounts)} of all accounts and ${percent(files[0]!.mules_listed / files[0]!.mules)} of the mules.`),
    p("The trained model does much better. It learned from data made by the same simulator, so it knows how these mules behave. It would not know yours. That is why we still keep it as a second opinion."),

    h2("Test D: a set the model never saw"),
    p("LI-Small comes from the same simulator, but with less laundering. We ran the same model on it, with no new training."),
    table("F1 on LI-Small", ["Model", "F1", "Laundering found", "Flags that were right"],
      [["Trained on HI-Small, used on LI-Small", d.trained_on_hi], ["Trained on LI-Small itself", d.trained_on_li]].map(([name, r]) => {
        const row = r as typeof d.trained_on_hi;
        return [name as string, f(row.f1), `${score(row.recall.mean)}%`, `${score(row.precision.mean)}%`];
      })),
    p(`The score is much lower than the ${score(testA.models.in_browser.all.f1.mean)} we got on HI-Small. But a model trained on LI-Small itself did no better. So this set is simply harder: it has far less laundering to find.`),
    p(`IBM saw something different. Their LightGBM model got ${d.published_li} when trained on LI-Small, and only ${d.published_hi_to_li} when trained on HI-Small. We do not know why ours held up better. Our setup is not the same, so we do not claim it is a better model.`),

    h2("Run it yourself"),
    el("p", {}, "The code and the steps are ", el("a", { href: "https://github.com/MelvTheGoat/mulemap#run-every-test" }, "on GitHub"), ". One command makes every number on this page again.")));
  focusMain();
}
