"""Print every result as text, so a test can compare Python with the browser.

Run: uv run python -m mulemap.dump transfers.csv
"""

import json
import sys

from .engine import analyse, second_opinion

TABLES = ["file_summary", "problem_summary", "transfers", "flows", "account_money", "reasons", "evidence", "ranked", "features", "model_view"]


def dump(path: str) -> dict[str, list[str]]:
    db = analyse(path)
    second_opinion(db)
    # Each row becomes one piece of text, made by DuckDB, so nothing is rounded on the way.
    return {t: [r[0] for r in db.execute(f"SELECT x::VARCHAR AS line FROM {t} x ORDER BY line").fetchall()] for t in TABLES}


if __name__ == "__main__":
    print(json.dumps(dump(sys.argv[1])))
