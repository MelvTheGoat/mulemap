"""What does the trained model look at? This explains the result of Test B.

We mix up one group of clues between the test transfers, so that group means nothing any more. Then we count how much
laundering the model still finds, with the same number of false alarms. A big fall means that the group matters.

Run: uv run python -m mulemap.research.clues
"""

import json

import numpy as np

from .common import FEATURES, SEEDS, load_part, train
from .get_data import DATA
from .load import RESULTS

ALARMS = 1  # for every 1,000 normal transfers, as in Test B
GROUPS = {
    "How much the two accounts moved": ["got_1d", "sent_1d", "got_4d", "sent_4d", "usual_in", "usual_out", "biggest_in", "biggest_out"],
    "How many transfers they made": ["in_1d", "out_1d", "in_4d", "out_4d", "in_all", "out_all"],
    "How many different accounts they dealt with": ["new_in_4d", "new_out_4d", "people_in", "people_out"],
    "How long since their last transfer": ["since_in", "since_out"],
    "Whether the two dealt with each other before": ["same_way", "other_way", "since_pair"],
}


def places(names):
    return [i for i, f in enumerate(FEATURES) if f in names or f[2:] in names]


def main():
    assert sorted(i for names in GROUPS.values() for i in places(names)) == list(range(len(FEATURES)))
    part = load_part()
    rows = part.test & ~part.last_days
    x, y = part.x[rows], part.laundering[rows]
    runs = []
    for seed in SEEDS:
        booster = train(part.x, part.laundering, part.train, part.choose, seed=seed)

        def found(x):
            score = booster.predict(x)
            return float((score[y] > np.sort(score[~y])[::-1][int((~y).sum() * ALARMS / 1000)]).mean())

        order, run = np.random.default_rng(seed).permutation(len(x)), {"nothing": found(x)}
        for title, names in GROUPS.items():
            mixed = x.copy()
            mixed[:, places(names)] = x[order][:, places(names)]
            run[title] = found(mixed)
        print(seed, run, flush=True)
        runs.append(run)
    # Two plain facts about the data, with no model.
    first = np.isnan(part.x[:, FEATURES.index("since_pair")]) & (np.nan_to_num(part.x[:, FEATURES.index("same_way")]) == 0)
    passed_on = part.db.execute(f"""WITH dirty AS (SELECT id, ts, sender, receiver FROM '{DATA / "HI-Small.parquet"}' WHERE laundering AND sender <> receiver)
        SELECT avg(coalesce(next_ts <= ts + INTERVAL 24 HOUR, false)::INT) FROM (
            SELECT a.id, a.ts, min(b.ts) AS next_ts FROM dirty a LEFT JOIN dirty b ON b.sender = a.receiver AND b.ts >= a.ts AND b.id <> a.id GROUP BY ALL)""").fetchone()[0]
    out = {"first_meeting": {"laundering": float(first[rows][y].mean()), "normal": float(first[rows][~y].mean())},
           "laundering_passed_on_within_a_day": float(passed_on),
           "found_with_all": float(np.mean([r["nothing"] for r in runs])),
           "found_without": {t: float(np.mean([r[t] for r in runs])) for t in GROUPS}}
    (RESULTS / "clues.json").write_text(json.dumps(out, indent=2) + "\n")


if __name__ == "__main__":
    main()
