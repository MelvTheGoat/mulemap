"""Score whole accounts, because that is what a visitor sees. Also Test D: a set the model never saw.

What counts as a mule here: an account that received laundered money from another account, and sent laundered
money to another account at the same time or later. Accounts that only sent or only received it do not count.

For each file we take the first 100 accounts of each method and count how many are mules.
Run: uv run python -m mulemap.research.test_accounts
"""

import json

import numpy as np

from ..engine import read_sql
from ..model import load_trees, score
from .common import FEATURES, SEEDS, best_line, f1_parts, load_part, train
from .load import RESULTS, load

FILES = {
    "hi_test": ("HI-Small", "place > (SELECT count(*) * 0.8 FROM ibm)", "The last 20% of HI-Small, as if it were a visitor's file"),
    "hi_test_without_last_days": ("HI-Small", "place > (SELECT count(*) * 0.8 FROM ibm) AND ts < '2022-09-11'", "The same, without the last days"),
    "li_test": ("LI-Small", "place > (SELECT count(*) * 0.8 FROM ibm)", "Test D: the last 20% of LI-Small, which the model never saw"),
}


def run_product(db):
    for step in ("00_settings", "02_trace", "03_signs", "04_normal", "05_rank", "06_features"):
        db.execute(read_sql(step))


def account_places(db, model_scores) -> list[str]:
    ids, scores = model_scores
    db.execute("CREATE OR REPLACE TABLE model_scores AS SELECT unnest($1) AS id, unnest($2) AS score", [ids, scores])
    db.execute(read_sql("07_second_opinion"))
    return [r[0] for r in db.execute("SELECT account FROM model_view ORDER BY place, account LIMIT 100").fetchall()]


def main():
    part = load_part()
    boosters = [train(part.x, part.laundering, part.train, part.choose, seed=s) for s in SEEDS]
    lines = [best_line(b.predict(part.x[part.choose]), part.laundering[part.choose]) for b in boosters]
    print("trained", flush=True)
    out = {"files": {}, "definition": "received laundered money from another account, and sent laundered money on at the same time or later"}
    trees = load_trees()
    for key, (name, where, title) in FILES.items():
        db = load(name)
        db.execute(f"CREATE VIEW piece AS SELECT * FROM ibm WHERE {where}")
        db.execute("CREATE TABLE transfers AS SELECT id, ts, sender, receiver, amount, currency FROM piece ORDER BY id")
        run_product(db)
        db.execute("""CREATE TABLE mules AS
            WITH got AS (SELECT receiver AS account, min(ts) AS t FROM piece WHERE laundering AND sender <> receiver GROUP BY 1),
                 sent AS (SELECT sender AS account, max(ts) AS t FROM piece WHERE laundering AND sender <> receiver GROUP BY 1)
            SELECT account FROM got JOIN sent USING (account) WHERE sent.t >= got.t""")
        mules = {r[0] for r in db.execute("SELECT account FROM mules").fetchall()}
        touched = {r[0] for r in db.execute("SELECT DISTINCT unnest([sender, receiver]) FROM piece WHERE laundering AND sender <> receiver").fetchall()}
        accounts = db.execute("SELECT count(DISTINCT account) FROM moves").fetchone()[0]
        top = {method: [r[0] for r in db.execute(f"SELECT account FROM ({source}) ORDER BY p DESC, account LIMIT 100").fetchall()] for method, source in {
            "list": "SELECT account, score AS p FROM ranked",
            "rules": "SELECT account, rule_points AS p FROM ranked",
            "normal": "SELECT account, normal_points AS p FROM ranked",
            "simple": "SELECT account, count(*) AS p FROM moves GROUP BY account",
        }.items()}
        raw = db.execute(f"SELECT id, {', '.join(f'{f}::FLOAT AS {f}' for f in FEATURES)} FROM features ORDER BY id").fetchnumpy()
        x = np.column_stack([np.ma.filled(np.ma.asarray(raw[f], dtype=np.float32), np.nan) for f in FEATURES])
        ids = np.asarray(raw["id"])
        count = lambda names, among: sum(n in among for n in names)
        row = {"title": title, "accounts": accounts, "mules": len(mules), "touched": len(touched),
               "listed": db.execute("SELECT count(*) FROM ranked").fetchone()[0],
               "mules_listed": db.execute("SELECT count(*) FROM ranked JOIN mules USING (account)").fetchone()[0],
               "by_chance": 100 * len(mules) / accounts,
               "top_100": {m: {"mules": count(names, mules), "touched": count(names, touched)} for m, names in top.items()}}
        runs = [account_places(db, (ids, b.predict(x, raw_score=True))) for b in boosters]
        browser = account_places(db, (ids, score(trees, x)))
        row["top_100"]["model"] = {"mules": count(browser, mules), "touched": count(browser, touched),
                                   "mules_by_seed": [count(r, mules) for r in runs], "touched_by_seed": [count(r, touched) for r in runs]}
        out["files"][key] = row
        print(json.dumps(row, indent=1), flush=True)
        db.close()

    # Test D on single transfers: the same model and the same line, on LI-Small.
    del part
    li = load_part("LI-Small")
    y = li.laundering[li.test]
    runs = [f1_parts(b.predict(li.x[li.test]), y, line) for b, line in zip(boosters, lines)]
    own = []
    for seed in SEEDS:
        b = train(li.x, li.laundering, li.train, li.choose, seed=seed)
        own.append(f1_parts(b.predict(li.x[li.test]), y, best_line(b.predict(li.x[li.choose]), li.laundering[li.choose])))
    spread = lambda rs: {m: {"mean": float(np.mean([r[m] for r in rs])), "low": float(min(r[m] for r in rs)), "high": float(max(r[m] for r in rs))} for m in ("f1", "precision", "recall")}
    out["test_d"] = {"trained_on_hi": spread(runs), "trained_on_li": spread(own), "published_hi_to_li": 0.02, "published_li": 20.83}
    print(json.dumps(out["test_d"], indent=1))
    (RESULTS / "test_accounts.json").write_text(json.dumps(out, indent=2) + "\n")


if __name__ == "__main__":
    main()
