"""Shared parts of the tests: the data, the three time parts, training and scoring."""

from dataclasses import dataclass, field

import duckdb
import lightgbm as lgb
import numpy as np

from ..engine import SQL_FOLDER
from .get_data import DATA

# Only these may be used by the model. The list is written out so that nothing slips in by accident,
# such as a row number or an account number. A test checks it.
SIDE = ["in_1d", "out_1d", "in_4d", "out_4d", "in_all", "out_all", "new_in_4d", "new_out_4d", "people_in", "people_out",
        "since_in", "since_out", "got_1d", "sent_1d", "got_4d", "sent_4d", "usual_in", "usual_out", "biggest_in", "biggest_out"]
FEATURES = [f"{side}_{name}" for side in "sr" for name in SIDE] + ["same_way", "other_way", "since_pair"]
SEEDS = [1, 2, 3]
LAST_DAYS = np.datetime64("2022-09-11")


@dataclass
class Part:
    """One IBM set, in time order. Transfers from an account to itself are never scored, so we count them as missed."""
    x: np.ndarray
    laundering: np.ndarray
    last_days: np.ndarray
    kind: np.ndarray      # the named type, or "" if there is none
    case: np.ndarray      # the case number, or -1
    train: np.ndarray
    choose: np.ndarray
    test: np.ndarray
    db: duckdb.DuckDBPyConnection
    path: str
    extra: dict = field(default_factory=dict)

    def column(self, name: str) -> np.ndarray:
        if name not in self.extra:
            self.extra[name] = self.db.execute(f"SELECT {name} AS v FROM '{self.path}' ORDER BY place").fetchnumpy()["v"]
        return self.extra[name]


def load_part(name: str = "HI-Small") -> Part:
    path = DATA / f"{name}_features.parquet"
    db = duckdb.connect()
    picked = ", ".join(f"{f}::FLOAT AS {f}" for f in FEATURES)
    raw = db.execute(f"""SELECT place, laundering, ts, coalesce(kind, '') AS kind, coalesce(case_id, -1) AS case_id, {picked}
        FROM '{path}' ORDER BY place""").fetchnumpy()
    x = np.column_stack([np.ma.filled(np.ma.asarray(raw[f], dtype=np.float32), np.nan) for f in FEATURES])
    total = db.execute(f"SELECT count(*) FROM '{DATA / f'{name}.parquet'}'").fetchone()[0]
    place = raw["place"]
    return Part(x=x, laundering=raw["laundering"].astype(bool), last_days=raw["ts"] >= LAST_DAYS,
                kind=np.asarray(raw["kind"]).astype(str), case=np.asarray(raw["case_id"]),
                train=place <= total * 0.6, choose=(place > total * 0.6) & (place <= total * 0.8), test=place > total * 0.8,
                db=db, path=str(path))


SETTINGS = dict(objective="binary", learning_rate=0.05, num_leaves=15, min_child_samples=50, lambda_l2=5.0,
                feature_fraction=0.6, scale_pos_weight=3.0, metric="average_precision", verbose=-1,
                num_threads=4, deterministic=True, force_row_wise=True)


def train(x, y, use, choose, seed=1, rounds=400, keep_normal=0.2, categorical=(), **changes) -> lgb.Booster:
    """Train on the "use" rows. Pick the number of trees on the "choose" rows.

    To save time we keep every laundering transfer but only some normal ones, and count each kept one more.
    """
    rng = np.random.default_rng(seed)
    rows = np.flatnonzero(use & (y | (rng.random(len(y)) < keep_normal)))
    weight = np.where(y[rows], 1.0, 1 / keep_normal)
    checks = np.flatnonzero(choose & (y | (rng.random(len(y)) < keep_normal)))
    data = lgb.Dataset(x[rows], y[rows].astype(np.int8), weight=weight, categorical_feature=list(categorical), free_raw_data=False)
    check = lgb.Dataset(x[checks], y[checks].astype(np.int8), weight=np.where(y[checks], 1.0, 1 / keep_normal), reference=data)
    return lgb.train({**SETTINGS, "seed": seed, **changes}, data, rounds, [check],
                     callbacks=[lgb.early_stopping(50, verbose=False)])


def best_line(score, y) -> float:
    """The score line that gives the best F1. Only ever use it on the "choose" part."""
    order = np.argsort(-score, kind="stable")
    right = np.cumsum(y[order])
    f1 = 2 * right / (np.arange(1, len(y) + 1) + y.sum())
    return float(score[order][f1.argmax()])


def f1_parts(score, y, line, missed=0) -> dict:
    """F1, and the two numbers it is made of. "missed" adds laundering that we never scored."""
    picked = score >= line
    right = int((picked & y).sum())
    precision = right / picked.sum() if picked.any() else 0.0
    recall = right / (y.sum() + missed) if y.sum() else 0.0
    return {"f1": 2 * precision * recall / (precision + recall) if right else 0.0, "precision": float(precision), "recall": float(recall)}


def model_files():
    return SQL_FOLDER.parent / "model"
