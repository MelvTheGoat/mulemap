from mulemap.write_readme import ROOT, filled


def test_the_readme_shows_the_numbers_in_the_result_files():
    text = (ROOT / "README.md").read_text()
    assert filled(text) == text, "run: uv run python -m mulemap.write_readme"
