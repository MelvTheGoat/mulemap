"""The model must never see the future, and never learn from a name or a number that only marks a row."""

import json

import duckdb
import numpy as np
import pytest

from mulemap.engine import analyse, read_sql, second_opinion
from mulemap.model import MODEL_FILE, load_trees, score

SAMPLE = "web/public/samples/sample-transfers.csv"


def numbers(rows):
    """The model's numbers and the "at that moment" numbers, for a list of transfers."""
    db = duckdb.connect()
    db.execute("CREATE TABLE transfers (id BIGINT, ts TIMESTAMP, sender VARCHAR, receiver VARCHAR, amount DECIMAL(20,6), currency VARCHAR)")
    db.executemany("INSERT INTO transfers VALUES (?, ?, ?, ?, ?, ?)", rows)
    for step in ("00_settings", "02_trace", "03_signs", "06_features", "research_moment"):
        db.execute(read_sql(step))
    return [db.execute(f"SELECT * FROM {t} ORDER BY id").fetchall() for t in ("features", "moment")]


def test_changing_later_rows_does_not_move_earlier_numbers():
    rows = analyse(SAMPLE).execute("SELECT * FROM transfers WHERE sender <> receiver ORDER BY ts, id LIMIT 1500").fetchall()
    cut = rows[900][1]
    early = [r for r in rows if r[1] <= cut]
    ids = {r[0] for r in early}
    changed = early + [(r[0], r[1], r[3], r[2], r[4] * 50, r[5]) for r in rows if r[1] > cut]
    versions = {"all rows": numbers(rows), "later rows gone": numbers(early), "later rows changed": numbers(changed)}
    first = [[r for r in table if r[0] in ids] for table in versions.pop("all rows")]
    assert len(first[0]) == len(first[1]) == len(early)
    for name, version in versions.items():
        for table, expected in zip(version, first):
            assert [r for r in table if r[0] in ids] == expected, name


def test_the_model_uses_only_the_numbers_we_allow():
    features = load_trees()["features"]
    assert len(features) == len(set(features)) == 43
    for word in ("id", "row", "place", "account", "sender", "receiver", "ts", "laundering", "bank", "format", "currency", "amount"):
        assert not [f for f in features if word in f.split("_")], word


def test_new_account_names_give_the_same_scores(tmp_path):
    """If names mattered, a new name would move an account."""
    text = open(SAMPLE, encoding="utf-8").read().splitlines()
    names = {}
    out = [text[0]]
    for line in text[1:]:
        cells = line.split(",")
        cells[1:3] = [names.setdefault(c, f"X{len(names) * 7919 % 100003}") if c else c for c in cells[1:3]]
        out.append(",".join(cells))
    path = tmp_path / "renamed.csv"
    path.write_text("\n".join(out) + "\n", encoding="utf-8")
    before, after = second_opinion(analyse(SAMPLE)), second_opinion(analyse(path))
    assert {names[a]: p for a, p in before.items()} == after


def test_trees_answer_the_way_we_think():
    trees = {"feature": [0, -1, 1, -1, -1], "limit": [5, 10, 2, 20, 30], "left": [1, -1, 3, -1, -1], "emptyLeft": [1, 0, 0, 0, 0], "roots": [0]}
    x = np.array([[5, 0], [6, 2], [6, 3], [np.nan, 9], [6, np.nan]], dtype=np.float32)
    assert score(trees, x).tolist() == [10, 20, 30, 10, 30]


def test_the_saved_model_is_small():
    assert MODEL_FILE.stat().st_size < 2_000_000
    json.loads(MODEL_FILE.read_text())
