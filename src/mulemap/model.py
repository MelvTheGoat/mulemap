"""Run the saved model without LightGBM, in the same way as web/src/model.ts."""

import json
from pathlib import Path

import numpy as np

MODEL_FILE = Path(__file__).parent / "model" / "trees.json"


def load_trees() -> dict:
    return json.loads(MODEL_FILE.read_text())


def score(trees: dict, x: np.ndarray) -> np.ndarray:
    """Add up the answer of every tree for every row. A higher score is closer to laundering."""
    feature, limit = np.array(trees["feature"]), np.array(trees["limit"])
    left, empty_left = np.array(trees["left"]), np.array(trees["emptyLeft"], dtype=bool)
    x = np.asarray(x, dtype=np.float32)
    total = np.zeros(len(x))
    for root in trees["roots"]:
        at = np.full(len(x), root)
        moving = np.arange(len(x)) if feature[root] >= 0 else np.empty(0, dtype=int)
        while len(moving):
            node = at[moving]
            value = x[moving, feature[node]].astype(np.float64)
            yes = np.where(np.isnan(value), empty_left[node], value <= limit[node])
            at[moving] = left[node] + ~yes
            moving = moving[feature[at[moving]] >= 0]
        total += limit[at]
    return total
