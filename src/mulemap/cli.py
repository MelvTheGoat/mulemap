"""Command line tool, for files that are too big for a browser. Run: uv run mulemap transfers.csv"""

import argparse
import csv
import re
import sys

from .engine import ROLES, FileProblem, analyse, second_opinion


def safe_cell(value) -> str:
    """Excel runs a cell that starts with one of these as a formula. A quote mark in front makes it plain text."""
    text = "" if value is None else str(value)
    return "'" + text if re.match(r"\s*[=+\-@\t\r]", text) else text


def no_codes(text: str) -> str:
    """A name in a file can hold hidden codes that clear the screen or turn the text around. Swap them for a plain mark."""
    return re.sub("[\x00-\x09\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]", "\ufffd", text)


def picked_by(rules: bool, normal: bool) -> str:
    return "the rules and learned normal" if rules and normal else "the rules" if rules else "learned normal"


def save(db, path: str, places: dict[str, int]):
    """The same columns as the download button on the website, without the marks."""
    rows = db.execute("""SELECT k.place, k.account, k.by_rules, k.by_normal, string_agg(r.sentence, ' ' ORDER BY i.sign_order, r.currency)
        FROM ranked k JOIN reasons r USING (account) JOIN sign_info i USING (sign) GROUP BY ALL ORDER BY k.place""").fetchall()
    with open(path, "w", newline="", encoding="utf-8-sig") as f:
        writer = csv.writer(f)
        writer.writerow(["place", "account", "picked_by", "reasons", "trained_model_place"])
        writer.writerows([safe_cell(c) for c in (place, account, picked_by(rules, normal), reasons, places.get(account))]
                         for place, account, rules, normal, reasons in rows)


def main():
    parser = argparse.ArgumentParser(prog="mulemap", description="List the accounts worth checking in a CSV of transfers. Nothing leaves your computer.")
    parser.add_argument("file", help="a CSV file with one transfer on each row")
    parser.add_argument("--top", type=int, default=20, help="how many accounts to show (default 20)")
    parser.add_argument("--save", metavar="LIST.csv", help="save the whole list to this file")
    parser.add_argument("--second-opinion", action="store_true", help="also ask the trained model (slower)")
    parser.add_argument("--drop-repeats", action="store_true", help="leave out rows that are exact copies")
    order = parser.add_mutually_exclusive_group()
    order.add_argument("--day-first", action="store_true", help="read 03/04/2026 as 3 April")
    order.add_argument("--month-first", action="store_true", help="read 03/04/2026 as March 4")
    for role in ROLES:
        parser.add_argument(f"--{role}", metavar="COLUMN", help=f"the title of the {role} column, if the guess is wrong")
    parser.add_argument("--use-currency", metavar="CODE", default="", help="the currency, if the file has no column for it")
    args = parser.parse_args()

    try:
        day_first = True if args.day_first else False if args.month_first else None
        db = analyse(args.file, {r: getattr(args, r) for r in ROLES if getattr(args, r)}, day_first, args.drop_repeats, args.use_currency)
    except FileNotFoundError:
        sys.exit(f"There is no file called {args.file}.")
    except FileProblem as problem:
        sys.exit(no_codes(str(problem)))

    transfers, accounts = db.execute("SELECT transfers, accounts FROM file_summary").fetchone()
    print(f"Read {transfers:,} transfers between {accounts:,} accounts.")
    for (sentence,) in db.execute("SELECT sentence FROM problem_summary ORDER BY problem_order").fetchall():
        print(no_codes(f"- {sentence}"))
    if day_first is None and db.execute("SELECT is_unclear FROM date_style").fetchone()[0]:
        print("- The dates can be read in two ways. We put the day first. Use --month-first to change that.")
    places = second_opinion(db) if args.second_opinion else {}
    rows = db.execute("SELECT place, account, main_reason, by_rules, by_normal FROM ranked ORDER BY place LIMIT ?", [args.top]).fetchall()
    for place, account, reason, rules, normal in rows:
        print(no_codes(f"\n{place}. {account}\n   {reason}\n   Picked by {picked_by(rules, normal)}."))
        if account in places:
            print(f"   The trained model puts it at {places[account]:,} of {len(places):,}.")
    if rows:
        print("\nThese accounts are worth checking. It is not proof. A person must decide.")
    else:
        print("\nNo account stands out.")
    if args.save:
        save(db, args.save, places)
        print(f"Saved the whole list to {args.save}.")


if __name__ == "__main__":
    main()
