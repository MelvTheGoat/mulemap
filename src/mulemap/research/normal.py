"""Learned normal for single transfers, using only what was known at that moment.

The website uses the same idea for whole accounts (04_normal.sql). Here it scores transfers, so that
it can be compared with the trained model. It learns from the first 60% and never sees a fraud label.

Run it to compare a few simple designs, on the "choose" part only: uv run python -m mulemap.research.normal
"""

import json

import numpy as np

from .common import FEATURES, Part, load_part
from .load import RESULTS

RARE_FROM = 20  # the same line as in 00_settings.sql


def surprise(values: np.ndarray, learn: np.ndarray) -> np.ndarray:
    """How rare is a value this high or higher, among the transfers we learn from? 1 in 200 gives ln(200)."""
    known = np.sort(values[learn])
    at_least = len(known) - np.searchsorted(known, values, side="left") + 1
    one_in = (len(known) + 1) / at_least
    return np.where((one_in >= RARE_FROM) & (values > 0), np.log(one_in), 0.0)


def measures(part: Part) -> dict[str, np.ndarray]:
    col = lambda name: np.nan_to_num(part.x[:, FEATURES.index(name)].astype(np.float64))
    extra = lambda name: np.nan_to_num(np.ma.filled(np.ma.asarray(part.column(name), dtype=np.float64), 0.0))
    ts = part.column("ts").astype("datetime64[s]").astype(np.int64)
    days = (ts - ts.min()) / 86400 + 1
    out = {"passing": extra("fast_share") * extra("source_share")}
    for side, way in (("s", "out"), ("r", "in")):
        out[f"people_{side}"] = col(f"{side}_new_{way}_4d")
        out[f"day_{side}"] = (col(f"{side}_in_1d") + col(f"{side}_out_1d") + 1) / (1 + (col(f"{side}_in_all") + col(f"{side}_out_all")) / days)
    return out


def normal_score(part: Part, design: str = "gated") -> np.ndarray:
    """"gated" is what the website does: the other surprises only count next to passing money on."""
    s = {name: surprise(values, part.train) for name, values in measures(part).items()}
    others = s["people_s"] + s["people_r"] + s["day_s"] + s["day_r"]
    if design == "passing":
        return 2 * s["passing"]
    if design == "gated":
        return 2 * s["passing"] + others * (measures(part)["passing"] >= 0.25)
    return 2 * s["passing"] + others


def caught(score, laundering, normal, alarms_per_thousand, seed=1):
    """The share of laundering found when this many normal transfers are flagged. Ties are broken by chance."""
    noise = np.random.default_rng(seed).random(len(score)) * 1e-9
    line = np.sort((score + noise)[normal])[::-1][int(normal.sum() * alarms_per_thousand / 1000)]
    return float(((score + noise) > line)[laundering].mean())


def main():
    from sklearn.ensemble import IsolationForest
    part = load_part()
    y, choose = part.laundering, part.choose
    out = {}
    scores = {design: normal_score(part, design) for design in ("passing", "gated", "all")}
    # Something harder: an isolation forest on every feature.
    rng = np.random.default_rng(1)
    learn = rng.choice(np.flatnonzero(part.train), 200_000, replace=False)
    check = np.flatnonzero(choose & (y | (rng.random(len(y)) < 0.2)))
    fill = np.nan_to_num(part.x, nan=-1.0)
    forest = IsolationForest(n_estimators=200, max_samples=4096, random_state=1, n_jobs=4).fit(fill[learn])
    harder = -forest.score_samples(fill[check])
    for name, score in scores.items():
        out[name] = {f"{k}_per_1000": caught(score[check], y[check], ~y[check], k) for k in (1, 10)}
    out["isolation_forest"] = {f"{k}_per_1000": caught(harder, y[check], ~y[check], k) for k in (1, 10)}
    print(json.dumps(out, indent=2))
    (RESULTS / "normal_choice.json").write_text(json.dumps(out, indent=2) + "\n")


if __name__ == "__main__":
    main()
