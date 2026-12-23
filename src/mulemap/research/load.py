"""Read the IBM files into DuckDB, in the shape that MuleMap uses."""

import re
from pathlib import Path

import duckdb

from .get_data import DATA

RESULTS = Path(__file__).parents[3] / "results"

# The file uses long names for currencies. Our rules use the short codes.
CURRENCIES = {
    "US Dollar": "USD", "Euro": "EUR", "UK Pound": "GBP", "Yuan": "CNY", "Yen": "JPY", "Rupee": "INR",
    "Ruble": "RUB", "Shekel": "ILS", "Swiss Franc": "CHF", "Australian Dollar": "AUD", "Canadian Dollar": "CAD",
    "Mexican Peso": "MXN", "Brazil Real": "BRL", "Saudi Riyal": "SAR", "Bitcoin": "BTC",
}


def read_cases(path: Path) -> list[tuple]:
    """Read the patterns file: one row for each transfer that belongs to a named case."""
    rows, case, kind = [], 0, None
    for line in path.read_text().splitlines():
        if line.startswith("BEGIN"):
            case += 1
            kind = re.match(r"BEGIN LAUNDERING ATTEMPT - ([A-Z-]+)", line).group(1)
        elif line and not line.startswith("END"):
            rows.append((case, kind, line))
    return rows


def load(name: str, threads: int | None = None) -> duckdb.DuckDBPyConnection:
    """Load one IBM set. "place" is the position after sorting by time (ties keep the file order)."""
    db = duckdb.connect()
    db.execute(f"SET memory_limit = '9GB'; SET temp_directory = '{DATA / 'tmp'}'")
    if threads:
        db.execute(f"SET threads = {threads}")
    cache = DATA / f"{name}.parquet"
    if not cache.exists():
        db.execute(f"""CREATE TABLE lines AS SELECT row_number() OVER () AS row_no, line
            FROM read_csv('{DATA / f"{name}_Trans.csv"}', header = true, delim = '\x01', quote = '', escape = '', columns = {{'line': 'VARCHAR'}})""")
        db.execute("CREATE TABLE cases (case_id INT, kind VARCHAR, line VARCHAR)")
        db.executemany("INSERT INTO cases VALUES (?, ?, ?)", read_cases(DATA / f"{name}_Patterns.txt"))
        db.execute("CREATE TABLE names AS SELECT unnest(?) AS long, unnest(?) AS code", [list(CURRENCIES), list(CURRENCIES.values())])
        # The same line can appear twice, so match the first with the first, the second with the second.
        db.execute(f"""COPY (
            WITH l AS (SELECT row_no, trim(line) AS line, row_number() OVER (PARTITION BY trim(line) ORDER BY row_no) AS n FROM lines),
            c AS (SELECT case_id, kind, trim(line) AS line, row_number() OVER (PARTITION BY trim(line) ORDER BY case_id) AS n FROM cases),
            p AS (SELECT row_no, string_split(l.line, ',') AS f, case_id, kind FROM l LEFT JOIN c USING (line, n))
            SELECT row_no AS id, strptime(f[1], '%Y/%m/%d %H:%M') AS ts,
                f[2] || '-' || f[3] AS sender, f[4] || '-' || f[5] AS receiver,
                f[8]::DECIMAL(20, 6) AS amount, paid.code AS currency,
                f[6]::DECIMAL(20, 6) AS amount_received, got.code AS currency_received,
                f[10] AS format, f[11] = '1' AS laundering, case_id, kind,
                row_number() OVER (ORDER BY strptime(f[1], '%Y/%m/%d %H:%M'), row_no) AS place
            FROM p JOIN names paid ON paid.long = f[8 + 1] JOIN names got ON got.long = f[7]
            ORDER BY place) TO '{cache}' (FORMAT parquet)""")
        db.execute("DROP TABLE lines")
    db.execute(f"CREATE VIEW ibm AS SELECT * FROM '{cache}'")
    return db
