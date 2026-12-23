"""Test C: how often does MuleMap pick innocent accounts that look guilty?

We make up small towns. Each has normal people, six kinds of innocent account that move money
in ways a mule might, and some mules. The sizes, dates and delays are drawn by chance every time.

THE TARGET, set on 23 December 2026 before the first run:
  each innocent kind is on the list at most 1 time in 10, and at least 8 in 10 mules are on it.

Run: uv run python -m mulemap.research.test_c
"""

import csv
import json
import random
import tempfile
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from datetime import datetime, timedelta
from functools import partial
from pathlib import Path

import numpy as np

from ..engine import analyse, second_opinion
from .load import RESULTS
from .test_b import likely_range

TARGET_INNOCENT, TARGET_MULES = 0.10, 0.80
TOWNS, OF_EACH, DAYS = 20, 5, 90
KINDS = {
    "employer": "Employer paying salaries", "shop": "Busy shop", "school": "School collecting fees",
    "agent": "POS agent", "landlord": "Landlord", "savings_group": "Rotating savings group (ajo or esusu)",
}
MULES = {"collector": "Mule: collects from many, sends on", "chain": "Mule: one step in a chain", "sleeper": "Mule: old account wakes up"}


class Town:
    def __init__(self, seed: int):
        self.r = random.Random(seed)
        self.rows, self.kind = [], {}
        self.count = 0
        self.people = [self.new("person") for _ in range(300)]

    def new(self, kind: str) -> str:
        self.count += 1
        name = f"{self.count:010d}"
        self.kind[name] = kind
        return name

    def pay(self, day, hour, sender, receiver, amount):
        when = datetime(2026, 1, 1) + timedelta(days=day, hours=hour)
        if day < DAYS and amount > 0:
            self.rows.append((when.strftime("%Y-%m-%d %H:%M:%S"), sender, receiver, round(amount, -1) or 10, "NGN"))

    def hour(self, a=7, b=21):
        return self.r.uniform(a, b)

    def build(self):
        r = self.r
        for person in self.people:
            for _ in range(r.randint(2, 15)):
                self.pay(r.randrange(DAYS), self.hour(), person, r.choice(self.people[:-1]) if person != self.people[0] else self.people[-1], r.uniform(2_000, 80_000))
        for _ in range(OF_EACH):
            for kind in (*KINDS, *MULES):
                getattr(self, kind)(self.new(kind))
        self.rows = [row for row in self.rows if row[1] != row[2]]
        self.rows.sort()
        return self

    def employer(self, me):
        r = self.r
        staff = r.sample(self.people, r.randint(15, 120))
        wages = {s: r.uniform(70_000, 600_000) for s in staff}
        owner, payday = self.new("other"), r.randint(20, 28)
        for month in range(3):
            self.pay(month * 30 + payday - r.uniform(0, 5), self.hour(9, 12), owner, me, sum(wages.values()) * r.uniform(1, 1.3))
            for s in staff:
                self.pay(month * 30 + payday, self.hour(12, 18), me, s, wages[s])

    def shop(self, me):
        r = self.r
        busy, suppliers = r.randint(8, 50), [self.new("other") for _ in range(r.randint(1, 4))]
        for day in range(DAYS):
            for _ in range(int(r.gauss(busy, busy / 4))):
                self.pay(day, self.hour(), r.choice(self.people), me, r.uniform(500, 30_000))
            if day % 7 == 6:
                self.pay(day, self.hour(9, 16), me, r.choice(suppliers), busy * 7 * 15_000 * r.uniform(0.5, 0.9))

    def school(self, me):
        r = self.r
        fee, start, main = r.uniform(40_000, 250_000), r.randint(0, 20), self.new("other")
        parents = r.sample(self.people, r.randint(40, 250))
        for parent in parents:
            self.pay(start + r.triangular(0, 30, 5), self.hour(), parent, me, fee)
        for month in range(3):
            self.pay(month * 30 + 28, self.hour(9, 16), me, main, fee * len(parents) * r.uniform(0.15, 0.35))

    def agent(self, me):
        # People send money and get cash, or give cash and the agent sends money. A bigger agent evens it out each night.
        r = self.r
        busy, bigger = r.randint(5, 40), self.new("other")
        for day in range(DAYS):
            left = 0
            for _ in range(int(r.gauss(busy, busy / 4))):
                amount = r.uniform(2_000, 100_000)
                if r.random() < 0.6:
                    self.pay(day, self.hour(), r.choice(self.people), me, amount)
                    left += amount
                else:
                    self.pay(day, self.hour(), me, r.choice(self.people), amount)
                    left -= amount
            self.pay(day, 21.5, *((me, bigger) if left > 0 else (bigger, me)), abs(left))

    def landlord(self, me):
        r = self.r
        rent, caretaker = r.uniform(50_000, 400_000), self.new("other")
        for tenant in r.sample(self.people, r.randint(5, 40)):
            for month in range(3):
                self.pay(month * 30 + r.randint(0, 7), self.hour(), tenant, me, rent)
        for month in range(3):
            self.pay(month * 30 + 10, self.hour(), me, caretaker, rent * r.uniform(0.3, 1))
            for _ in range(r.randint(1, 6)):
                self.pay(month * 30 + r.randint(5, 29), self.hour(), me, r.choice(self.people), rent * r.uniform(0.1, 1.5))

    def savings_group(self, me):
        r = self.r
        members, share, every = r.sample(self.people, r.randint(6, 20)), r.uniform(10_000, 100_000), r.choice([7, 14, 30])
        for turn, day in enumerate(range(r.randint(0, 6), DAYS, every)):
            for m in members:
                self.pay(day, self.hour(7, 16), m, me, share)
            self.pay(day + r.choice([0, 0, 1, 2]), self.hour(17, 21), me, members[turn % len(members)], share * len(members))

    def collector(self, me):
        r = self.r
        outs = [self.new("other") for _ in range(r.randint(1, 4))]
        for day in r.sample(range(DAYS - 2), r.randint(1, 5)):
            got = 0
            for payer in r.sample(self.people, r.randint(4, 25)):
                amount = r.uniform(20_000, 300_000)
                got += amount
                self.pay(day, self.hour(7, 16), payer, me, amount)
            for out in outs:
                self.pay(day + r.choice([0, 0, 1]), self.hour(17, 23), me, out, got * r.uniform(0.85, 0.98) / len(outs))

    def chain(self, me):
        r = self.r
        before, after = self.new("other"), [self.new("other") for _ in range(r.randint(1, 3))]
        for day in r.sample(range(DAYS - 3), r.randint(2, 6)):
            amount, hour, wait = r.uniform(300_000, 5_000_000), self.hour(7, 18), r.uniform(0.5, 40)
            self.pay(day, hour, before, me, amount)
            for a in after:
                self.pay(day, hour + wait, me, a, amount * r.uniform(0.9, 0.99) / len(after))

    def sleeper(self, me):
        r = self.r
        for _ in range(3):
            self.pay(r.randint(0, 12), self.hour(), me, r.choice(self.people), r.uniform(2_000, 9_000))
        start = r.randint(50, 80)
        for day in range(start, start + r.randint(3, 7)):
            got = 0
            for _ in range(r.randint(1, 4)):
                amount = r.uniform(100_000, 600_000)
                got += amount
                self.pay(day, self.hour(7, 15), self.new("other"), me, amount)
            self.pay(day, self.hour(16, 23), me, self.new("other"), got * r.uniform(0.8, 0.98))


def look(seed: int, folder: Path):
    town = Town(seed).build()
    path = folder / f"{seed}.csv"
    with path.open("w", newline="") as f:
        csv.writer(f).writerows([["date", "sender", "receiver", "amount", "currency"], *town.rows])
    db = analyse(path)
    listed = {a: (rules, normal) for a, rules, normal in db.execute("SELECT account, by_rules, by_normal FROM ranked").fetchall()}
    place = second_opinion(db)
    return town.kind, listed, place


def main():
    seen = defaultdict(list)
    with tempfile.TemporaryDirectory() as folder, ProcessPoolExecutor(4) as pool:
        for kind, listed, place in pool.map(partial(look, folder=Path(folder)), range(TOWNS)):
            for account, k in kind.items():
                rules, normal = listed.get(account, (False, False))
                # The model has no list of its own, so give it one of the same length.
                seen[k].append((account in listed, rules, normal, place.get(account, 10**9) <= len(listed)))
    out = {"target_innocent": TARGET_INNOCENT, "target_mules": TARGET_MULES, "towns": TOWNS, "rows": {}}
    for k, name in {**KINDS, **MULES, "person": "Normal people"}.items():
        share = np.mean(seen[k], axis=0)
        out["rows"][k] = {"name": name, "accounts": len(seen[k]), "is_mule": k in MULES, "listed": float(share[0]), "by_rules": float(share[1]),
                          "by_normal": float(share[2]), "by_model": float(share[3]), "range": likely_range(float(share[0]), len(seen[k])),
                          "met": None if k == "person" else bool(share[0] >= TARGET_MULES if k in MULES else share[0] <= TARGET_INNOCENT)}
        print(f"{name:42} listed {share[0]:4.0%}  rules {share[1]:4.0%}  normal {share[2]:4.0%}  model {share[3]:4.0%}")
    (RESULTS / "test_c.json").write_text(json.dumps(out, indent=2) + "\n")


if __name__ == "__main__":
    main()
