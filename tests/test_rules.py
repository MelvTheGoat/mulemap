"""Check the money tracing and the rules on small cases with a known answer."""

import csv
from pathlib import Path

import pytest

from mulemap.engine import analyse
from mulemap.make_sample import SAMPLE, make

HEADER = ["date", "sender", "receiver", "amount", "currency"]


@pytest.fixture
def run(tmp_path):
    def _run(rows):
        path = tmp_path / "file.csv"
        with path.open("w", newline="") as f:
            csv.writer(f).writerows([HEADER, *rows])
        return analyse(path)
    return _run


# A transfer is named by its row in the file. The first transfer is on row 2, below the names.
def flows(db, account):
    return db.execute(
        "SELECT in_id, out_id, amount::DOUBLE, held_seconds FROM flows WHERE account = ? ORDER BY in_id, out_id",
        [account]).fetchall()


def signs(db, account):
    return {r[0] for r in db.execute("SELECT sign FROM reasons WHERE account = ?", [account]).fetchall()}


def test_oldest_money_leaves_first(run):
    db = run([
        ["2026-01-01 08:00", "A", "M", "100", "NGN"],
        ["2026-01-01 09:00", "B", "M", "50", "NGN"],
        ["2026-01-01 10:00", "M", "C", "120", "NGN"],
    ])
    # The 120 is all of A's 100 and 20 of B's 50. The last 30 never left.
    assert flows(db, "M") == [(2, 4, 100, 7200), (3, 4, 20, 3600), (3, None, 30, None)]


def test_money_sent_before_any_came_in_is_the_accounts_own(run):
    db = run([
        ["2026-01-01 08:00", "M", "C", "500", "NGN"],
        ["2026-01-01 09:00", "A", "M", "100", "NGN"],
        ["2026-01-01 10:00", "M", "C", "100", "NGN"],
    ])
    assert flows(db, "M") == [(3, 4, 100, 3600)]


def test_currencies_are_never_mixed(run):
    db = run([
        ["2026-01-01 08:00", "A", "M", "100", "USD"],
        ["2026-01-01 09:00", "M", "C", "100", "NGN"],
    ])
    assert flows(db, "M") == [(2, None, 100, None)]


def test_same_time_counts_as_in_then_out(run):
    db = run([
        ["2026-01-01", "M", "C", "100", "NGN"],
        ["2026-01-01", "A", "M", "100", "NGN"],
    ])
    assert flows(db, "M") == [(3, 2, 100, 0)]


def test_traced_money_adds_up_to_money_in():
    db = analyse(SAMPLE)
    wrong = db.execute("""
        SELECT count(*) FROM account_money m
        LEFT JOIN (SELECT account, currency, sum(amount) AS total FROM flows GROUP BY ALL) f USING (account, currency)
        WHERE m.money_in <> coalesce(f.total, 0)""").fetchone()[0]
    assert wrong == 0
    assert db.execute("SELECT count(*) FROM flows WHERE held_seconds < 0 OR amount <= 0").fetchone()[0] == 0


def test_many_senders_needs_eight_different_people_in_three_days(run):
    seven = [[f"2026-01-01 {h:02}:00", f"P{h}", "M", "10", "NGN"] for h in range(7)]
    assert "many_senders" not in signs(run(seven), "M")
    assert "many_senders" not in signs(run([*seven, ["2026-01-02 10:00", "P1", "M", "10", "NGN"]]), "M")
    assert "many_senders" not in signs(run([*seven, ["2026-01-09 10:00", "P9", "M", "10", "NGN"]]), "M")
    assert "many_senders" in signs(run([*seven, ["2026-01-02 10:00", "P9", "M", "10", "NGN"]]), "M")


def test_round_trip_needs_a_third_account(run):
    there_and_back = [["2026-01-01", "A", "B", "100", "NGN"], ["2026-01-02", "B", "A", "100", "NGN"]]
    assert "round_trip" not in signs(run(there_and_back), "A")
    ring = [["2026-01-01", "A", "B", "100", "NGN"], ["2026-01-02", "B", "C", "95", "NGN"],
            ["2026-01-03", "C", "A", "90", "NGN"]]
    assert "round_trip" in signs(run(ring), "A")


def test_under_limit_uses_the_right_currency(run):
    def three(currency):
        return [[f"2026-01-0{d}", "A", "M", "9500", currency] for d in (1, 2, 3)]
    assert "under_limit" in signs(run(three("USD")), "M")
    assert "under_limit" not in signs(run(three("NGN")), "M")


def test_quiet_then_busy(run):
    start = [["2026-01-01", "M", "A", "10", "NGN"]]
    burst = [[f"2026-03-0{d}", "B", "M", "10", "NGN"] for d in range(1, 6)]
    assert "woke_up" in signs(run(start + burst), "M")
    assert "woke_up" not in signs(run(burst), "M")


def test_evidence_only_names_transfers_of_that_account_except_in_round_trips():
    db = analyse(SAMPLE)
    assert db.execute("""
        SELECT count(*) FROM evidence e JOIN transfers t ON t.id = e.transfer_id
        WHERE e.sign <> 'round_trip' AND e.account NOT IN (t.sender, t.receiver)""").fetchone()[0] == 0
    # Every reason has at least one transfer behind it.
    assert db.execute("""
        SELECT count(*) FROM reasons r
        WHERE NOT EXISTS (FROM evidence e WHERE e.account = r.account AND e.sign = r.sign AND e.currency = r.currency)
        """).fetchone()[0] == 0


def test_sample_file_is_up_to_date():
    with Path(SAMPLE).open() as f:
        assert sum(1 for _ in f) - 1 == len(make().rows)


def test_sample_list_is_what_the_website_says_it_is():
    listed = {r[0] for r in analyse(SAMPLE).execute("SELECT account FROM ranked").fetchall()}
    with (Path(__file__).parent / "sample_answers.csv").open() as f:
        answers = {r["account"]: r for r in csv.DictReader(f)}
    mules = {account for account, row in answers.items() if row["is_mule"] == "yes"}
    assert mules <= listed
    # One innocent account is listed too: the savings group. It really does pass money on fast.
    # The website tells visitors this, so the test checks that it stays true.
    assert [answers[account]["kind"] for account in listed - mules] == ["savings group collector"]


def test_codes_in_place_of_names_give_the_same_list(tmp_path):
    """The privacy page tells people that they can take the names out first."""
    import csv
    rows = list(csv.DictReader(open("web/public/samples/sample-transfers.csv", encoding="utf-8")))
    code = {}
    for row in rows:
        for side in ("sender", "receiver"):
            row[side] = code.setdefault(row[side], f"A{len(code) + 1}")
    path = tmp_path / "codes.csv"
    with open(path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, rows[0].keys())
        writer.writeheader()
        writer.writerows(rows)
    look = "SELECT account, score, by_rules, by_normal FROM ranked ORDER BY account"
    named = sorted((code[a], *rest) for a, *rest in analyse("web/public/samples/sample-transfers.csv").execute(look).fetchall())
    assert named == analyse(path).execute(look).fetchall()
