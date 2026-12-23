"""Write the results section of README.md from the files in "results". No number there is typed by hand.

Run: uv run python -m mulemap.write_readme
"""

import json
from pathlib import Path

ROOT = Path(__file__).parents[2]
START, END = "<!-- results: written by mulemap.write_readme -->\n", "<!-- end of results -->"
TYPES = {"FAN-IN": "Fan-in: many pay one", "FAN-OUT": "Fan-out: one pays many", "GATHER-SCATTER": "Gather, then scatter",
         "SCATTER-GATHER": "Scatter, then gather", "CYCLE": "Round trip", "BIPARTITE": "Group to group",
         "STACK": "Two layers of group to group", "RANDOM": "Random path"}


def section() -> str:
    a, b, c, accounts, clues = (json.loads((ROOT / f"results/{n}.json").read_text()) for n in ("test_a", "test_b", "test_c", "test_accounts", "clues"))
    f1 = lambda name, view: f"{a['models'][name][view]['f1']['mean'] * 100:.1f}"
    share = lambda x: f"{x * 100:.0f}%"
    ach = a["simple_rules"]["Flag every ACH transfer"]
    lines = [
        "**Test A: next to published results.** The score is F1: 100 is perfect, 0 finds nothing. It is the average of 3 runs on IBM's made-up HI-Small data.", "",
        "| Model | Full test | Without the last days |", "|---|---|---|",
        *[f"| {title} | {f1(name, 'all')} | {f1(name, 'without_last_days')} |" for name, title in a["names"].items()],
        f"| Flag every ACH transfer | {ach['all']['f1'] * 100:.1f} | {ach['without_last_days']['f1'] * 100:.1f} |",
        *[f"| Published by IBM: {k} | {v:.1f} | not given |" for k, v in a["published"].items()], "",
        f"The last days are almost all laundering, so they are easy. On those days, flagging every ACH transfer scores {ach['only_last_days']['f1'] * 100:.0f}. The payment type gives much of the answer away too. "
        "So the fair number for our model is the first row, without the last days. A score above IBM's is not a win, because the setups differ.", "",
        f"**Test B: the hidden type.** We took one type of laundering out of the training data, then looked for it. Every method may be wrong about {b['false_alarms_per_1000']} in 1,000 normal transfers. "
        "This is the share of transfers found, without the payment type.", "",
        "| Type | Cases | Rules | Learned normal | Model that saw it | Model that never saw it |", "|---|---|---|---|---|---|",
        *[f"| {TYPES[k]} | {r['cases']} | " + " | ".join(share(r[m]["transfers_found"]) for m in ("rules", "normal", "saw", "never_saw")) + " |"
          for k, r in b["views"]["without_type"]["all"].items()], "",
        "The rules and learned normal fail this test. The trained model finds even types it never saw, but the data makes that easy: "
        f"{share(clues['first_meeting']['laundering'])} of laundering is between two accounts that never dealt with each other before, against {share(clues['first_meeting']['normal'])} of normal transfers. Do not expect this on real data.", "",
        "There are few cases of each type, so small gaps mean nothing. The [results page](https://melvthegoat.github.io/mulemap/#/results) has the likely range of each number.", "",
        f"**Test C: innocent accounts that look guilty.** Before the first run we set a target: each innocent kind is listed at most {share(c['target_innocent'])} of the time, and at least {share(c['target_mules'])} of mules are listed.", "",
        "| Kind of account | On the list | Target |", "|---|---|---|",
        *[f"| {r['name']} | {share(r['listed'])} | {'none set' if r['met'] is None else 'met' if r['met'] else '**missed**'} |" for r in c["rows"].values()], "",
        "**Whole accounts.** How many of the first 100 accounts are mules?", "",
        "| File | MuleMap's list | Trained model | Most active accounts |", "|---|---|---|---|",
        *[f"| {r['title']} | {r['top_100']['list']['mules']} | {r['top_100']['model']['mules']} | {r['top_100']['simple']['mules']} |" for r in accounts["files"].values()], "",
        "The list does badly on this data. The trained model learned from the same simulator, so it knows how these mules behave. It would not know yours, so it stays a second opinion.", "",
        f"**Test D: a set the model never saw.** The F1 score falls from {f1('in_browser', 'all')} to {accounts['test_d']['trained_on_hi']['f1']['mean'] * 100:.1f} on LI-Small, which has far less laundering. "
        f"A model trained on LI-Small itself scores {accounts['test_d']['trained_on_li']['f1']['mean'] * 100:.1f}, so that set is simply harder.", "",
    ]
    return "\n".join(lines)


def filled(readme: str) -> str:
    before, rest = readme.split(START)
    return before + START + "\n" + section() + "\n" + END + rest.split(END)[1]


if __name__ == "__main__":
    path = ROOT / "README.md"
    path.write_text(filled(path.read_text()))
    print("README.md is up to date.")
