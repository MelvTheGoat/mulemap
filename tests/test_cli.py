import csv
import subprocess
import sys

import pytest

from mulemap.cli import no_codes, safe_cell

SAMPLE = "web/public/samples/sample-transfers.csv"


def run(*args):
    return subprocess.run([sys.executable, "-m", "mulemap.cli", *map(str, args)], capture_output=True, text=True)


def test_the_list_is_shown_and_saved(tmp_path):
    out = tmp_path / "list.csv"
    done = run(SAMPLE, "--top", 3, "--save", out, "--second-opinion")
    assert done.returncode == 0, done.stderr
    assert "\n3. " in done.stdout and "\n4. " not in done.stdout
    rows = list(csv.DictReader(out.open(encoding="utf-8-sig")))
    assert len(rows) > 3 and rows[0]["place"] == "1" and rows[0]["trained_model_place"]


@pytest.mark.parametrize("text", ["=1+1", "+1", "-1", "@SUM(A1)", " =1", "\t=1"])
def test_a_formula_becomes_plain_text(text):
    assert safe_cell(text) == "'" + text
    assert safe_cell("Ada = Bola") == "Ada = Bola"


def test_a_problem_is_one_clear_sentence(tmp_path):
    path = tmp_path / "statement.csv"
    path.write_text("date,details,amount\n2026-01-01,Food,5\n")
    done = run(path)
    assert done.returncode == 1 and "Traceback" not in done.stderr
    assert "could not find a column for: sender, receiver" in done.stderr
    assert "no file called" in run("nothing.csv").stderr


def test_hidden_codes_in_a_name_cannot_change_the_screen():
    assert no_codes("Ada\x1b[2J\u202eBola\n") == "Ada\ufffd[2J\ufffdBola\n"
    assert no_codes("Ọlá Zoë 李") == "Ọlá Zoë 李"
