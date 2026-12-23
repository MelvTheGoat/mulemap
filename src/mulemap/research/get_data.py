"""Download the IBM data and check that it is complete.

It is free and needs no account. It goes in the "data" folder, which is never put in the repo.
Run: uv run python -m mulemap.research.get_data
"""

import hashlib
import shutil
import sys
import urllib.request
import zipfile
from pathlib import Path

DATA = Path(__file__).parents[3] / "data"
SOURCE = "https://huggingface.co/datasets/LordNR/AMLGraphX-IBM-AML/resolve/main/IBM-AML-{name}.zip"

# The SHA-256 fingerprint of each file. If one byte is different, the fingerprint changes.
# The large HI-Small file matches three other copies on Hugging Face. For the others we saved what we first got,
# so a changed file is noticed.
FINGERPRINTS = {
    "HI-Small_Patterns.txt": "2c546b5ce6009e73851f0139af053cf845f08bf92f3bc82fe1eb937dec2ef39b",
    "LI-Small_Trans.csv": "f7a9940339c78b5d1476071505b5867c0f5319640b9c4279d13f531bf965319d",
    "LI-Small_Patterns.txt": "734c15b7ff4be1a04a3529bd1524b92c1e8b62289d3ce4881423596ee47a208f",
    "HI-Small_Trans.csv": "b19d39f515523373f991b689c07e11e7b0b95c17a2c27a87d91584ae16c5b040",
}


def fingerprint(path: Path) -> str:
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def get(name: str):
    DATA.mkdir(exist_ok=True)
    wanted = [f"{name}_Trans.csv", f"{name}_Patterns.txt"]
    if not all((DATA / w).exists() for w in wanted):
        zip_path = DATA / f"{name}.zip"
        print(f"Downloading {name}. This can take a few minutes.")
        with urllib.request.urlopen(SOURCE.format(name=name)) as web, zip_path.open("wb") as f:
            shutil.copyfileobj(web, f)
        with zipfile.ZipFile(zip_path) as z:
            for member in z.namelist():
                if Path(member).name in wanted:
                    with z.open(member) as source, (DATA / Path(member).name).open("wb") as f:
                        shutil.copyfileobj(source, f)
        zip_path.unlink()
    for w in wanted:
        found = fingerprint(DATA / w)
        if w in FINGERPRINTS and found != FINGERPRINTS[w]:
            sys.exit(f"{w} is not the file we expected. Delete it and run this again.")
        print(f"{w}: {'checked' if w in FINGERPRINTS else 'fingerprint ' + found}")


if __name__ == "__main__":
    for name in sys.argv[1:] or ["HI-Small", "LI-Small"]:
        get(name)
