"""Check the facts we rely on about the IBM data, before using it.

Run: uv run python -m mulemap.research.check_facts
"""

import json

from .load import RESULTS, load

SPLIT_NOTE = "The last 20% of transfers, by time, are the test part."


def facts(name: str) -> dict:
    db = load(name)
    one = lambda sql: db.execute(sql).fetchone()[0]
    test_start = f"(SELECT count(*) * 4 // 5 FROM ibm)"
    mules = """
        WITH first_in AS (SELECT receiver AS account, min(ts) AS t FROM ibm WHERE laundering AND sender <> receiver GROUP BY 1),
             out AS (SELECT sender AS account, max(ts) AS t FROM ibm WHERE laundering AND sender <> receiver GROUP BY 1)"""
    return {
        "transfers": one("SELECT count(*) FROM ibm"),
        "laundering": one("SELECT count(*) FROM ibm WHERE laundering"),
        "one_in": round(one("SELECT count(*) / count(*) FILTER (WHERE laundering) FROM ibm")),
        "laundering_with_a_type": one("SELECT count(*) FROM ibm WHERE kind IS NOT NULL"),
        "cases": one("SELECT count(DISTINCT case_id) FROM ibm"),
        "types": one("SELECT count(DISTINCT kind) FROM ibm"),
        "to_self": one("SELECT count(*) FROM ibm WHERE sender = receiver"),
        "mule_accounts": one(mules + "SELECT count(*) FROM first_in JOIN out USING (account)"),
        "mule_accounts_out_after_in": one(mules + "SELECT count(*) FROM first_in f JOIN out o USING (account) WHERE o.t >= f.t"),
        "last_days_transfers": one("SELECT count(*) FROM ibm WHERE ts >= '2022-09-11'"),
        "last_days_laundering": one("SELECT count(*) FROM ibm WHERE ts >= '2022-09-11' AND laundering"),
        "test_laundering": one(f"SELECT count(*) FROM ibm WHERE laundering AND place > {test_start}"),
        "laundering_by_ach": one("SELECT count(*) FROM ibm WHERE laundering AND format = 'ACH'"),
        "first_day": str(one("SELECT min(ts) FROM ibm")),
        "last_day": str(one("SELECT max(ts) FROM ibm")),
        "test_cases_by_type": dict(db.execute(f"""SELECT kind, count(DISTINCT case_id) FROM ibm
            WHERE place > {test_start} AND kind IS NOT NULL GROUP BY 1 ORDER BY 1""").fetchall()),
    }


EXPECTED = {  # from the project brief, 23 December 2026
    "transfers": 5078345, "laundering": 5177, "one_in": 981, "laundering_with_a_type": 3209, "cases": 370,
    "types": 8, "to_self": 591212, "mule_accounts": 1003, "mule_accounts_out_after_in": 899,
    "last_days_transfers": 1108, "last_days_laundering": 655, "laundering_by_ach": 4483,
}


def main():
    found = {name: facts(name) for name in ("HI-Small", "LI-Small")}
    for key, value in EXPECTED.items():
        same = found["HI-Small"][key] == value
        print(f"{'ok ' if same else 'DIFFERENT'} {key}: found {found['HI-Small'][key]:,}, brief says {value:,}")
    print(json.dumps(found, indent=2))
    RESULTS.mkdir(exist_ok=True)
    (RESULTS / "facts.json").write_text(json.dumps(found, indent=2) + "\n")


if __name__ == "__main__":
    main()
