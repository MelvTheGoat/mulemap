"""Command line tool. Run: uv run mulemap transfers.csv"""

import argparse

from .engine import analyse


def main():
    parser = argparse.ArgumentParser(description="List the accounts worth checking in a CSV of transfers.")
    parser.add_argument("file", help="a CSV with the columns date, sender, receiver, amount, currency")
    parser.add_argument("--top", type=int, default=20, help="how many accounts to show (default 20)")
    args = parser.parse_args()

    db = analyse(args.file)
    transfers, skipped = db.execute("SELECT transfers, rows_skipped FROM file_summary").fetchone()
    print(f"Read {transfers:,} transfers. Skipped {skipped:,} rows we could not read.")
    rows = db.execute("SELECT place, account, score, main_reason FROM ranked ORDER BY place LIMIT ?", [args.top]).fetchall()
    if not rows:
        print("No account reached the line for the list.")
    for place, account, score, reason in rows:
        print(f"\n{place}. {account}  ({score:g} points)\n   {reason}")
    if rows:
        print("\nThese accounts are worth checking. A person must decide what it means.")


if __name__ == "__main__":
    main()
