"""Run the shared SQL files with DuckDB. The browser runs the very same files."""

from pathlib import Path

import duckdb

SQL_FOLDER = Path(__file__).parent / "sql"
STEPS = ["00_settings", "01_clean", "02_trace", "03_signs", "04_normal", "05_rank"]
ROLES = ["date", "time", "sender", "receiver", "amount", "currency"]


class FileProblem(Exception):
    """The file cannot be used, with a reason a person can read."""


def read_sql(name: str) -> str:
    return (SQL_FOLDER / f"{name}.sql").read_text(encoding="utf-8")


def find_encoding(path: Path) -> str:
    """Most files are UTF-8. Some Excel exports are not."""
    with path.open("rb") as f:
        if f.read(2) in (b"\xff\xfe", b"\xfe\xff"):
            return "utf-16"
    try:
        with path.open(encoding="utf-8") as f:
            while f.read(1 << 20):
                pass
        return "utf-8"
    except UnicodeDecodeError:
        return "latin-1"


def connect() -> duckdb.DuckDBPyConnection:
    db = duckdb.connect()
    # Stop DuckDB from fetching add-ons from the internet.
    db.execute("SET autoinstall_known_extensions = false")
    db.execute("SET autoload_known_extensions = false")
    return db


def pick_columns_sql(columns: dict[str, str]) -> str:
    """Make "raw_rows" from the chosen columns. The web page builds the same text."""
    def pick(role):
        return '"' + columns[role].replace('"', '""') + '"' if columns.get(role) else "NULL::VARCHAR"
    return f"""CREATE OR REPLACE TABLE raw_rows AS
        SELECT row_no, concat_ws(' ', {pick('date')}, {pick('time')}) AS date, {pick('sender')} AS sender,
            {pick('receiver')} AS receiver, {pick('amount')} AS amount, {pick('currency')} AS currency
        FROM file_rows WHERE row_no > (SELECT row_no FROM names_row)"""


def analyse(path: str | Path, columns: dict[str, str] | None = None, day_first: bool | None = None,
            drop_repeats: bool = False, currency: str = "") -> duckdb.DuckDBPyConnection:
    """Read a CSV of transfers and return a database that holds the results.

    "columns" maps a role (such as "sender") to a column title. Roles left out are guessed.
    """
    db = connect()
    name = str(path).replace("'", "''")
    db.execute(read_sql("load_file").replace("FILE_NAME", name).replace("FILE_ENCODING", find_encoding(Path(path))))
    db.execute(read_sql("find_columns"))
    chosen = dict(db.execute("SELECT role, col FROM column_guess").fetchall())
    titles = dict(db.execute("SELECT title, col FROM file_columns ORDER BY position DESC").fetchall())
    for role, title in (columns or {}).items():
        if title not in titles:
            raise FileProblem(f'There is no column called "{title}". The columns are: {", ".join(titles)}.')
        chosen[role] = titles[title]
    missing = [role for role in ("date", "sender", "receiver", "amount") if role not in chosen]
    if missing:
        raise FileProblem(f"We could not find a column for: {', '.join(missing)}. The columns are: {', '.join(titles)}.")
    db.execute(pick_columns_sql(chosen))
    db.execute("CREATE OR REPLACE TABLE choices AS SELECT ?::BOOLEAN AS day_first, ?::BOOLEAN AS drop_repeats, ?::VARCHAR AS currency",
               [day_first, drop_repeats, currency])
    for step in STEPS:
        db.execute(read_sql(step))
    return db


def second_opinion(db: duckdb.DuckDBPyConnection) -> dict[str, int]:
    """The trained model's view: a place for each account. Run this after "analyse"."""
    import numpy as np

    from .model import load_trees, score

    trees = load_trees()
    db.execute(read_sql("06_features"))
    raw = db.execute(f"SELECT id, {', '.join(f'{f}::FLOAT AS {f}' for f in trees['features'])} FROM features ORDER BY id").fetchnumpy()
    x = np.column_stack([np.ma.filled(np.ma.asarray(raw[f], dtype=np.float32), np.nan) for f in trees["features"]])
    ids, scores = np.asarray(raw["id"]), score(trees, x)
    db.execute("CREATE OR REPLACE TABLE model_scores AS SELECT unnest($1) AS id, unnest($2) AS score", [ids, scores])
    db.execute(read_sql("07_second_opinion"))
    return dict(db.execute("SELECT account, place FROM model_view").fetchall())
