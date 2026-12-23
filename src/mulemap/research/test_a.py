"""Test A: how well does the trained model find laundering transfers, next to published results?

Train on the first 60% of transfers by time, choose settings on the next 20%, test on the last 20%.
Run: uv run python -m mulemap.research.test_a
"""

import json

import numpy as np

from .common import SEEDS, best_line, f1_parts, load_part, train
from .load import RESULTS

NAMES = {
    "in_browser": "Our model, as it runs in the browser",
    "plus_amount": "The same, plus the amount and the currency",
    "plus_type": "The same, plus the payment type",
}


def main():
    part = load_part()
    y = part.laundering
    code = lambda name: np.unique(np.asarray(part.column(name)).astype(str), return_inverse=True)[1].astype(np.float32)
    amount = np.log(np.asarray(part.column("amount"))).astype(np.float32)
    wide = np.column_stack([part.x, amount, code("currency"), code("format")])
    n = part.x.shape[1]
    inputs = {"in_browser": (part.x, []), "plus_amount": (wide[:, : n + 2], [n + 1]), "plus_type": (wide, [n + 1, n + 2])}

    test_y, last = y[part.test], part.last_days[part.test]
    # Transfers from an account to itself are never scored. The few that are laundering count as missed.
    from .load import load
    db = load("HI-Small")
    first_test = db.execute("SELECT count(*) * 0.8 FROM ibm").fetchone()[0]
    missed = {k: db.execute(f"SELECT count(*) FROM ibm WHERE laundering AND sender = receiver AND place > ? AND {w}", [first_test]).fetchone()[0]
              for k, w in {"all": "true", "without_last_days": "ts < '2022-09-11'", "only_last_days": "ts >= '2022-09-11'"}.items()}
    views = {"all": np.ones(len(test_y), bool), "without_last_days": ~last, "only_last_days": last}

    def measure(score, line):
        return {k: f1_parts(score[rows], test_y[rows], line, missed[k]) for k, rows in views.items()}

    results = {"test_transfers": int(part.test.sum()), "test_laundering": {k: int(test_y[v].sum()) + missed[k] for k, v in views.items()},
               "features": len(part.x[0]), "seeds": SEEDS, "names": NAMES, "models": {}, "simple_rules": {}}
    for name, (x, categorical) in inputs.items():
        runs = []
        for seed in SEEDS:
            booster = train(x, y, part.train, part.choose, seed=seed, categorical=categorical)
            line = best_line(booster.predict(x[part.choose]), y[part.choose])
            runs.append(measure(booster.predict(x[part.test]), line))
            print(name, seed, {k: round(v["f1"] * 100, 1) for k, v in runs[-1].items()}, flush=True)
        results["models"][name] = {view: {m: {"mean": float(np.mean([r[view][m] for r in runs])),
                                              "low": float(min(r[view][m] for r in runs)), "high": float(max(r[view][m] for r in runs))}
                                          for m in ("f1", "precision", "recall")} for view in views}
    # Two rules that anyone could write, to show what the model adds.
    ach = np.asarray(part.column("format")).astype(str)[part.test] == "ACH"
    results["simple_rules"]["Flag every ACH transfer"] = measure(ach.astype(float), 0.5)
    rule = np.asarray(part.column("rule_points"))[part.test]
    results["simple_rules"]["Our rules, at the moment of each transfer"] = measure(rule, 7.0)
    results["published"] = {"XGBoost with graph features": 63.23, "LightGBM with graph features": 62.86}
    RESULTS.mkdir(exist_ok=True)
    (RESULTS / "test_a.json").write_text(json.dumps(results, indent=2) + "\n")


if __name__ == "__main__":
    main()
