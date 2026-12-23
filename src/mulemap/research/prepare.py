"""Work out every formula for the IBM data once, and save it, so the tests are quick to repeat.

Run: uv run python -m mulemap.research.prepare HI-Small LI-Small
"""

import sys
import time

from ..engine import read_sql
from .get_data import DATA
from .load import load

STEPS = ["00_settings", "02_trace", "03_signs", "04_rank", "05_features", "research_moment"]


def prepare(name: str):
    start = time.time()
    db = load(name)
    db.execute("CREATE TABLE transfers AS SELECT id, ts, sender, receiver, amount, currency FROM ibm ORDER BY id")
    for step in STEPS:
        db.execute(read_sql(step))
        print(f"{name}: {step} done after {time.time() - start:.0f} seconds", flush=True)
    db.execute(f"""COPY (SELECT i.place, i.ts, i.laundering, i.case_id, i.kind, i.format, i.sender, i.receiver,
            i.amount::DOUBLE AS amount, i.currency, i.currency_received, f.*, m.* EXCLUDE (id)
        FROM ibm i JOIN features f ON f.id = i.id JOIN moment m ON m.id = i.id ORDER BY i.place)
        TO '{DATA / f"{name}_features.parquet"}' (FORMAT parquet)""")


if __name__ == "__main__":
    for name in sys.argv[1:] or ["HI-Small", "LI-Small"]:
        prepare(name)
