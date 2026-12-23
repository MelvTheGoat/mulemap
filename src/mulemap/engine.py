"""Run the shared SQL files with DuckDB. The browser runs the very same files."""

from pathlib import Path

import duckdb

SQL_FOLDER = Path(__file__).parent / "sql"
STEPS = ["00_settings", "01_clean", "02_trace", "03_signs", "04_rank"]


def read_sql(name: str) -> str:
    return (SQL_FOLDER / f"{name}.sql").read_text(encoding="utf-8")


def analyse(csv_path: str | Path) -> duckdb.DuckDBPyConnection:
    """Read a CSV of transfers and return a database that holds the results."""
    db = duckdb.connect()
    # Stop DuckDB from fetching add-ons from the internet.
    db.execute("SET autoinstall_known_extensions = false")
    db.execute("SET autoload_known_extensions = false")
    file_name = str(csv_path).replace("'", "''")
    db.execute(read_sql("load_csv").replace("FILE_NAME", file_name))
    for step in STEPS:
        db.execute(read_sql(step))
    return db
