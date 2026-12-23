"""Train the model that runs in the browser, and save it as plain numbers.

It learns from the first 60% of the HI-Small transfers. The next 20% decides how many trees to keep.
The last 20% is never used here, so Test A and Test B can use it.
Payment type, currency and raw amounts are left out: they give the answer away in this data,
and they would mean something else in a visitor's file.

Run: uv run python -m mulemap.research.train_model
"""

import json

import numpy as np

from .common import FEATURES, load_part, model_files, train


def flatten(booster) -> dict:
    """Turn the trees into lists of numbers. The two sides of a question are always stored next to each other."""
    out = {"features": FEATURES, "roots": [], "feature": [], "limit": [], "left": [], "emptyLeft": []}

    def new_places(count):
        first = len(out["feature"])
        for key, empty in (("feature", -1), ("limit", 0.0), ("left", -1), ("emptyLeft", 0)):
            out[key].extend([empty] * count)
        return first

    for tree in booster.dump_model(num_iteration=booster.best_iteration)["tree_info"]:
        root = new_places(1)
        out["roots"].append(root)
        waiting = [(root, tree["tree_structure"])]
        while waiting:
            at, node = waiting.pop()
            if "leaf_value" in node and "split_feature" not in node:
                out["limit"][at] = node["leaf_value"]
                continue
            assert node["decision_type"] == "<="
            first = new_places(2)
            out["feature"][at], out["limit"][at], out["left"][at] = node["split_feature"], node["threshold"], first
            # LightGBM: with no missing numbers in training, a missing number is read as zero.
            empty_left = node["default_left"] if node["missing_type"] == "NaN" else 0 <= node["threshold"]
            out["emptyLeft"][at] = int(empty_left)
            waiting += [(first, node["left_child"]), (first + 1, node["right_child"])]
    return out


def main():
    part = load_part()
    booster = train(part.x, part.laundering, part.train, part.choose, seed=1)
    folder = model_files()
    folder.mkdir(exist_ok=True)
    trees = flatten(booster)
    (folder / "trees.json").write_text(json.dumps(trees, separators=(",", ":")))
    print(f"{booster.best_iteration} trees, {(folder / 'trees.json').stat().st_size / 1024:.0f} KB")

    from ..model import score
    rows = np.random.default_rng(0).choice(len(part.x), 20_000, replace=False)
    gap = np.abs(score(trees, part.x[rows]) - booster.predict(part.x[rows], raw_score=True)).max()
    assert gap < 1e-9, f"the saved model does not match LightGBM: {gap}"
    print("The saved model gives the same scores as LightGBM.")


if __name__ == "__main__":
    main()
