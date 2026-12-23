"""Make the sample file that the website shows.

Every person, shop and payment here is made up. The same seed always gives the same file.
It mixes normal life (wages, rent, shopping, a savings group) with a few planted mules,
so we know the right answer and can check the rules against it.

Run: uv run python -m mulemap.make_sample
"""

import csv
import random
from datetime import datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).parents[2]
SAMPLE = ROOT / "web" / "public" / "samples" / "sample-transfers.csv"
ANSWERS = ROOT / "tests" / "sample_answers.csv"

START = datetime(2026, 9, 1)
DAYS = 91

FIRST_NAMES = """Ada Bola Chidi Dayo Efe Femi Gozie Halima Ife Jide Kemi Lami Musa Ngozi Obi
Pelumi Rasheed Sade Tunde Uche Vera Wale Yemi Zainab Amara Bayo Chioma Danjuma Ebele Funke
Garba Hauwa Ikenna Joy Kunle Ladi Maryam Nneka Ola Peace Remi Sani Tola Umar Victor Yusuf""".split()

SHOPS = ["Corner Shop", "Mama T Kitchen", "QuickMart", "City Pharmacy", "Phone Hub",
         "Bright Fabrics", "Fresh Farm Market", "Star Fuel", "Book Nook", "Home Goods"]


class Sample:
    def __init__(self, seed: int):
        self.random = random.Random(seed)
        self.rows = []
        self.answers = []
        self.used = set()

    def person(self) -> str:
        while True:
            name = f"{self.random.choice(FIRST_NAMES)} {self.random.randint(1000, 9999)}"
            if name not in self.used:
                self.used.add(name)
                return name

    def when(self, day: float, first_hour=7, last_hour=22) -> datetime:
        seconds = self.random.uniform(first_hour, last_hour) * 3600
        return START + timedelta(days=int(day), seconds=int(seconds))

    def near(self, low: float, high: float, step: int = 100) -> int:
        return round(self.random.uniform(low, high) / step) * step

    def pay(self, when: datetime, sender: str, receiver: str, amount: float, currency="NGN"):
        if when < START + timedelta(days=DAYS):
            self.rows.append((when, sender, receiver, amount, currency))

    def answer(self, account: str, kind: str, is_mule: bool):
        self.answers.append((account, kind, "yes" if is_mule else "no"))


def normal_life(s: Sample) -> list[str]:
    r = s.random
    people = [s.person() for _ in range(300)]
    employers = {"Sunrise Foods Payroll": people[:70], "Delta Logistics Payroll": people[70:130],
                 "Unity College Payroll": people[130:165]}
    pay = {p: s.near(90_000, 650_000, 5_000) for p in people}

    for employer, staff in employers.items():
        s.answer(employer, "employer paying wages", False)
        for month in range(3):
            pay_day = 26 + month * 30
            s.pay(s.when(pay_day - 4, 9, 12), "Head Office " + employer.split()[0], employer,
                  sum(pay[p] for p in staff) + 500_000)
            for p in staff:
                s.pay(s.when(pay_day, 8, 17), employer, p, pay[p])

    for person in people:
        for _ in range(r.randint(3, 14)):
            s.pay(s.when(r.randrange(DAYS)), person, r.choice(SHOPS), s.near(1_200, 45_000))
        for _ in range(r.randint(0, 6)):
            s.pay(s.when(r.randrange(DAYS)), person, r.choice([p for p in people if p != person]),
                  s.near(2_000, 60_000, 500))

    for shop in SHOPS:
        s.answer(shop, "shop", False)
        for week in range(13):
            s.pay(s.when(week * 7 + 5, 9, 16), shop, f"{shop} Supplier", s.near(150_000, 480_000, 1_000))

    landlord = "Palm Court Rent"
    s.answer(landlord, "landlord", False)
    for month in range(3):
        for tenant in people[40:58]:
            s.pay(s.when(1 + month * 30 + r.randrange(5)), tenant, landlord, 120_000)

    school = "Hope School Fees"
    s.answer(school, "school", False)
    for parent in r.sample(people, 60):
        s.pay(s.when(r.randrange(4, 18)), parent, school, 85_000)
    for month in range(3):
        s.pay(s.when(28 + month * 30), school, "Hope School Main", 1_500_000)

    # A rotating savings group (ajo): everyone pays one person, who pays it all to one member.
    collector = s.person()
    s.answer(collector, "savings group collector", False)
    members = r.sample(people, 12)
    for turn in range(3):
        day = 3 + turn * 30
        for member in members:
            s.pay(s.when(day, 7, 15), member, collector, 50_000)
        s.pay(s.when(day, 17, 20), collector, members[turn], 600_000)
    return people


def planted_mules(s: Sample, people: list[str]):
    r = s.random

    # 1. A collector: many people pay in, and the money leaves within hours.
    collector, second = s.person(), s.person()
    cash_out = [s.person() for _ in range(4)]
    s.answer(collector, "collects from many, sends on", True)
    s.answer(second, "second step in the chain", True)
    for day in (12, 37, 66):
        got = 0
        for payer in r.sample(people, 14):
            amount = s.near(40_000, 190_000, 500)
            got += amount
            s.pay(s.when(day, 8, 15), payer, collector, amount)
        moved = round(got * 0.96)
        s.pay(s.when(day, 16, 18), collector, second, moved)
        left = round(moved * 0.97)
        for i, out in enumerate(cash_out):
            part = left // 4 if i < 3 else left - 3 * (left // 4)
            s.pay(s.when(day, 19, 23), second, out, part)

    # 2. A round trip through three accounts.
    ring = [s.person() for _ in range(3)]
    s.answer(ring[0], "round trip", True)
    for name in ring[1:]:
        s.answer(name, "passes money along in a round trip", True)
    for day in (20, 48):
        amount = 3_800_000 if day == 20 else 4_100_000
        for step in range(3):
            s.pay(s.when(day + step), ring[step], ring[(step + 1) % 3], amount)
            amount = round(amount * 0.98)

    # 3. Amounts kept just under the 5 million naira limit.
    under = s.person()
    s.answer(under, "amounts just under a limit", True)
    for day in range(54, 60):
        amount = s.near(4_720_000, 4_980_000, 10_000)
        s.pay(s.when(day, 8, 13), f"Bluewater Trading {r.randint(1, 3)}", under, amount)
        s.pay(s.when(day, 14, 21), under, r.choice(["Kestrel Imports", "Oakline Ventures"]), amount - 50_000)

    # 4. An old account that wakes up and starts to pass money on.
    sleeper = s.person()
    s.answer(sleeper, "quiet, then busy", True)
    for day in (1, 6, 11):
        s.pay(s.when(day), sleeper, r.choice(SHOPS), s.near(2_000, 9_000))
    for day in (72, 73, 74, 76):
        payers = [s.person() for _ in range(3)]
        for payer in payers:
            s.pay(s.when(day, 8, 13), payer, sleeper, s.near(200_000, 420_000, 1_000))
        s.pay(s.when(day, 14, 20), sleeper, s.person(), s.near(700_000, 800_000, 1_000))

    # 5. The same idea in US dollars.
    dollars = s.person()
    s.answer(dollars, "passes on US dollars", True)
    for day in (30, 32, 33, 35):
        amount = s.near(9_300, 9_900, 10)
        s.pay(s.when(day, 8, 12), "Harbor Export Co", dollars, amount, "USD")
        s.pay(s.when(day, 13, 20), dollars, r.choice(["Lagoon Freight", "Pier 9 Traders"]), amount - 200, "USD")


def make(seed: int = 7) -> Sample:
    s = Sample(seed)
    people = normal_life(s)
    planted_mules(s, people)
    s.rows.sort()
    return s


def main():
    s = make()
    SAMPLE.parent.mkdir(parents=True, exist_ok=True)
    with SAMPLE.open("w", newline="", encoding="utf-8") as f:
        out = csv.writer(f, lineterminator="\n")
        out.writerow(["date", "sender", "receiver", "amount", "currency"])
        for when, *rest in s.rows:
            out.writerow([when.strftime("%Y-%m-%d %H:%M:%S"), *rest])
    with ANSWERS.open("w", newline="", encoding="utf-8") as f:
        out = csv.writer(f, lineterminator="\n")
        out.writerow(["account", "kind", "is_mule"])
        out.writerows(s.answers)
    print(f"Wrote {len(s.rows):,} transfers to {SAMPLE.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
