"""Messy files. Each one must give a clear answer, and never a crash or a silent loss."""

import pytest

from mulemap.engine import FileProblem, analyse


@pytest.fixture
def read(tmp_path):
    def _read(text, encoding="utf-8", **choices):
        path = tmp_path / "file.csv"
        path.write_bytes(text if isinstance(text, bytes) else text.encode(encoding))
        return analyse(path, **choices)
    return _read


def transfers(db):
    return db.execute("SELECT strftime(ts, '%Y-%m-%d %H:%M:%S'), sender, receiver, amount::DOUBLE, currency FROM transfers ORDER BY id").fetchall()


def problems(db):
    return dict(db.execute("SELECT problem, row_count FROM problem_summary").fetchall())


HEAD = "date,sender,receiver,amount,currency\n"
GOOD = "2026-01-05 10:00:00,A,B,100,NGN\n"


def test_each_kind_of_bad_row_is_named(read):
    db = read(HEAD + GOOD + "\n".join([
        ",A,B,100,NGN", "soon,A,B,100,NGN", "2026-13-45,A,B,100,NGN", "2026-01-05,,B,100,NGN", "2026-01-05,A,,100,NGN",
        "2026-01-05,A,B,,NGN", "2026-01-05,A,B,lots,NGN", "2026-01-05,A,B,0,NGN", "2026-01-05,A,B,-50,NGN",
        "2026-01-05,A,B,(50),NGN", "2026-01-05,1.23457E+09,B,10,NGN", ",,,,"]))
    assert problems(db) == {"no_date": 1, "bad_date": 2, "no_sender": 1, "no_receiver": 1, "no_amount": 1, "bad_amount": 1,
                            "zero_amount": 1, "minus_amount": 2, "damaged_account": 1, "empty": 1}
    assert len(transfers(db)) == 1
    assert db.execute("SELECT rows_in_file = transfers + rows_skipped FROM file_summary").fetchone()[0]
    assert db.execute("SELECT sentence FROM problem_summary WHERE problem = 'bad_date'").fetchone()[0] == \
        "2 rows have a date we cannot read. We skipped them."


@pytest.mark.parametrize("text", [
    "2026-04-03 21:05:00", "2026/04/03 21:05", "2026-04-03T21:05:00Z", "2026-04-03T21:05:00+01:00", "03/04/2026 21:05", "3/4/2026 9:05 PM",
    "3-4-2026 21:05:00", "3.4.2026 21:05", "03/04/26 21:05", "3 Apr 2026 21:05", "3 April 2026 9:05 pm", "Apr 3 2026 21:05"])
def test_date_styles(read, text):
    assert transfers(read(HEAD + f'"{text}",A,B,1,NGN\n')) == [("2026-04-03 21:05:00", "A", "B", 1, "NGN")]


@pytest.mark.parametrize("text", ["3 Apr 2026", "3-Apr-26", "03-Apr-2026", "April 3, 2026", "20260403", "03/04/2026", "2026-04-03"])
def test_dates_without_a_time(read, text):
    db = read(HEAD + f'"{text}",A,B,1,NGN\n')
    assert transfers(db)[0][0] == "2026-04-03 00:00:00"
    assert db.execute("SELECT days_only FROM file_summary").fetchone()[0]


def test_one_clear_row_decides_day_or_month_first(read):
    american = read(HEAD + "03/04/2026,A,B,1,NGN\n03/25/2026,A,B,1,NGN\n")
    assert [t[0][:10] for t in transfers(american)] == ["2026-03-04", "2026-03-25"]
    assert american.execute("SELECT is_unclear FROM date_style").fetchone()[0] is False
    unclear = read(HEAD + "03/04/2026,A,B,1,NGN\n")
    assert unclear.execute("SELECT is_unclear FROM date_style").fetchone()[0] is True
    assert transfers(read(HEAD + "03/04/2026,A,B,1,NGN\n", day_first=False))[0][0][:10] == "2026-03-04"


@pytest.mark.parametrize("text,value", [
    ("1,234.50", 1234.5), ("NGN 1,234", 1234), ("₦1,234.00", 1234), ("$5", 5), ("1 234.50", 1234.5), ("1234567.891", 1234567.891)])
def test_amount_styles(read, text, value):
    assert transfers(read(HEAD + f'2026-01-05,A,B,"{text}",NGN\n'))[0][3] == value


def test_amounts_with_a_comma_before_the_cents(read):
    db = read("date;from;to;amount\n05/01/2026;A;B;1.234,50\n25/01/2026;A;B;2,50\n")
    assert [t[3] for t in transfers(db)] == [1234.5, 2.5]


def test_repeats_are_kept_unless_the_visitor_says_no(read):
    text = HEAD + GOOD + GOOD + GOOD
    assert len(transfers(read(text))) == 3
    assert problems(read(text)) == {"repeat": 2}
    assert len(transfers(read(text, drop_repeats=True))) == 1


@pytest.mark.parametrize("header,roles", [
    ("Timestamp,From Bank,Account,To Bank,Account,Amount Received,Receiving Currency,Amount Paid,Payment Currency,Payment Format",
     {"date": 0, "sender": 2, "receiver": 4, "amount": 7, "currency": 8}),
    ("Transaction Date,Time,Sender Name,Sender Account Number,Beneficiary Name,Beneficiary Account,Amount (NGN),Narration",
     {"date": 0, "time": 1, "sender": 3, "receiver": 5, "amount": 6}),
    ("step,type,amount,nameOrig,oldbalanceOrg,newbalanceOrig,nameDest,oldbalanceDest,newbalanceDest",
     {"amount": 2, "sender": 3, "receiver": 6}),
    ("TXN_DATE,DEBIT_ACCOUNT,CREDIT_ACCOUNT,VALUE,CCY,VALUE_DATE", {"date": 0, "sender": 1, "receiver": 2, "amount": 3, "currency": 4}),
    ("Date,Description,Debit,Credit,Balance", {"date": 0}),
])
def test_column_guess(read, tmp_path, header, roles):
    from mulemap.engine import connect, read_sql
    path = tmp_path / "f.csv"
    path.write_text(header + "\n" + ",".join("1" for _ in header.split(",")) + "\n")
    db = connect()
    db.execute(read_sql("load_file").replace("FILE_NAME", str(path)).replace("FILE_ENCODING", "utf-8"))
    db.execute(read_sql("find_columns"))
    if len(roles) > 1:
        assert dict(db.execute("SELECT role, position FROM column_guess JOIN file_columns USING (col)").fetchall()) == roles


def test_names_can_start_lower_down_in_the_file(read):
    db = read("My Bank Ltd,,,\nReport for January,,,\nDate,From,To,Amount\n05/01/2026,A,B,12\n")
    assert transfers(db) == [("2026-01-05 00:00:00", "A", "B", 12, "")]


def test_a_bank_statement_gives_a_clear_message(read):
    with pytest.raises(FileProblem, match="sender, receiver"):
        read("Date,Description,Debit,Credit,Balance\n05/01/2026,POS,5,,100\n")


@pytest.mark.parametrize("encoding", ["utf-8", "utf-8-sig", "latin-1", "utf-16"])
def test_letters_from_other_alphabets_survive(read, encoding):
    assert transfers(read(HEAD + "2026-01-05,José Núñez,B,1,NGN\n", encoding=encoding))[0][1] == "José Núñez"


@pytest.mark.parametrize("text", ["", "\n\n\n", "hello", "hello\nworld", "\x00\x01\x02", "a,b\n1,2\n"])
def test_empty_and_useless_files_give_a_message(read, text):
    with pytest.raises(FileProblem):
        read(text)


def test_names_only_file(read):
    assert transfers(read(HEAD)) == []


def test_hostile_and_long_names_are_only_text(read):
    names = ["<img src=x onerror=alert(1)>", "'; DROP TABLE transfers; --", '=HYPERLINK("http://x")', "x" * 5000, "../../etc/passwd"]
    rows = "".join('2026-01-05,"{}",B,1,NGN\n'.format(n.replace('"', '""')) for n in names)
    assert [t[1] for t in transfers(read(HEAD + rows))] == names


def test_rows_with_too_few_or_too_many_cells(read):
    db = read(HEAD + GOOD + "2026-01-05,A\n" + "2026-01-05 10:00:00,A,B,7,NGN,extra,cells\n")
    assert [t[3] for t in transfers(db)] == [100, 7]
    assert problems(db) == {"no_receiver": 1}


def test_different_currencies_stay_apart(read):
    db = read(HEAD + "2026-01-05,A,B,1,naira\n2026-01-05,A,B,1,US Dollar\n")
    assert [t[4] for t in transfers(db)] == ["NGN", "USD"]
    assert transfers(read("date,from,to,amount\n2026-01-05,A,B,1\n", currency="KES"))[0][4] == "KES"


def test_titles_we_do_not_know_are_still_titles(read):
    chosen = {"date": "when it was", "sender": "x1", "receiver": "x2", "amount": "n"}
    db = read("when it was,x1,x2,n\n2026-04-25,Ada,Bola,5\n", columns=chosen)
    assert transfers(db) == [("2026-04-25 00:00:00", "Ada", "Bola", 5, "")]
    assert not problems(db)
