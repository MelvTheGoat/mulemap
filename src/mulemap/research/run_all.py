"""Make every published number again, from the download to the last table.

It needs about 12 GB of free memory, 6 GB of disk, and 1 to 2 hours on 4 cores.
Run: uv run --group research python -m mulemap.research.run_all
"""

import subprocess
import sys
import time

STEPS = [
    ("get_data", "HI-Small", "LI-Small"),
    ("check_facts",),
    ("prepare", "HI-Small", "LI-Small"),
    ("train_model",),
    ("normal",),
    ("test_a",),
    ("test_b",),
    ("clues",),
    ("test_c",),
    ("test_accounts",),
]


def main():
    for name, *args in STEPS:
        start = time.time()
        print(f"\n== {name}", flush=True)
        subprocess.run([sys.executable, "-m", f"mulemap.research.{name}", *args], check=True)
        print(f"== {name} done in {(time.time() - start) / 60:.1f} minutes", flush=True)
    subprocess.run([sys.executable, "-m", "mulemap.write_readme"], check=True)


if __name__ == "__main__":
    main()
