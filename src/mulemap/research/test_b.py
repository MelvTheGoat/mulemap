"""Test B: can each method find a type of laundering it was never shown?

For each of the 8 types we take that type OUT of the training data, then test on it. We do not call it normal,
because that would teach the model that it is fine. All methods get the same number of false alarms.

Run: uv run python -m mulemap.research.test_b
"""

import json
import math

import numpy as np

from .common import SEEDS, load_part, train
from .load import RESULTS
from .normal import normal_score

ALARMS = 1  # wrong flags for every 1,000 normal transfers. Chosen before looking at any result.
METHODS = ["rules", "normal", "saw", "never_saw"]


def likely_range(share: float, cases: int) -> list[float]:
    """A 95% range (Wilson). Transfers in one case are alike, so each case counts as one piece of proof."""
    if not cases:
        return [0.0, 1.0]
    z = 1.96
    middle = (share + z * z / (2 * cases)) / (1 + z * z / cases)
    half = z * math.sqrt(share * (1 - share) / cases + z * z / (4 * cases * cases)) / (1 + z * z / cases)
    return [max(0.0, middle - half), min(1.0, middle + half)]


def main():
    part = load_part()
    y, kinds = part.laundering, [k for k in np.unique(part.kind) if k]
    test = np.flatnonzero(part.test)
    code = np.unique(np.asarray(part.column("format")).astype(str), return_inverse=True)[1].astype(np.float32)
    n = part.x.shape[1]
    inputs = {"without_type": (part.x, []), "with_type": (np.column_stack([part.x, code]), [n])}
    fixed = {"rules": np.asarray(part.column("rule_points"), dtype=float)[test], "normal": normal_score(part)[test]}
    last, case, kind, normal = part.last_days[test], part.case[test], part.kind[test], ~y[test]
    results = {"false_alarms_per_1000": ALARMS, "seeds": SEEDS, "no_named_type": int((y & (part.kind == "")).sum()), "views": {}}
    found = {}  # (input, view, kind, method) -> one (transfers, cases) pair for each seed

    def look(name, method, score, seed, only=None):
        score = score + np.random.default_rng(seed).random(len(score)) * 1e-9  # break ties by chance
        for view, rows in (("all", np.ones(len(test), bool)), ("without_last_days", ~last)):
            ok = normal & rows
            line = np.sort(score[ok])[::-1][int(ok.sum() * ALARMS / 1000)]
            for k in [only] if only else kinds:
                mine = rows & (kind == k)
                hit = mine & (score > line)
                found.setdefault((name, view, k, method), []).append((hit.sum() / max(1, mine.sum()), len(np.unique(case[hit])) / max(1, len(np.unique(case[mine])))))
                sizes[(view, k)] = (int(mine.sum()), len(np.unique(case[mine])))

    sizes = {}
    for name, (x, categorical) in inputs.items():
        for seed in SEEDS:
            for method, score in fixed.items():
                look(name, method, score, seed)
            look(name, "saw", train(x, y, part.train, part.choose, seed=seed, categorical=categorical).predict(x[test]), seed)
            for k in kinds:
                keep = part.kind != k
                booster = train(x, y, part.train & keep, part.choose & keep, seed=seed, categorical=categorical)
                look(name, "never_saw", booster.predict(x[test]), seed, only=k)
            print(name, "seed", seed, "done", flush=True)
    for (name, view, k, method), runs in found.items():
        transfers, cases = np.mean([r[0] for r in runs]), np.mean([r[1] for r in runs])
        table = results["views"].setdefault(name, {}).setdefault(view, {})
        row = table.setdefault(k, {"transfers": sizes[(view, k)][0], "cases": sizes[(view, k)][1]})
        row[method] = {"transfers_found": float(transfers), "transfers_range": likely_range(transfers, row["cases"]),
                       "cases_found": float(cases), "cases_range": likely_range(cases, row["cases"]),
                       "seeds_low": float(min(r[0] for r in runs)), "seeds_high": float(max(r[0] for r in runs))}
    (RESULTS / "test_b.json").write_text(json.dumps(results, indent=2) + "\n")
    for k, row in results["views"]["without_type"]["all"].items():
        print(k, row["cases"], {m: f"{row[m]['transfers_found']:.0%} / {row[m]['cases_found']:.0%}" for m in METHODS})


if __name__ == "__main__":
    main()
