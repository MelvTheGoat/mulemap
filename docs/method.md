# How MuleMap finds accounts worth checking

MuleMap looks at a file in three ways: rules, learned normal, and a trained model. The first two make the list. The third is a second opinion.

## Following the money

Payments mix inside an account. If you get 100 from Ada and 50 from Bola, then send 120 to Chidi, nobody can say whose money Chidi got.

We treat the account like a queue. The oldest money that came in is the first to go out. So Chidi got all of Ada's 100 and 20 of Bola's 50. The last 30 is still there. This idea is called "first in, first out".

- Each currency is followed on its own. We never add two currencies together.
- We cannot see what an account held before the file starts. If it sends more than we saw come in, we count the extra as its own money.
- If money comes in and goes out at the very same time, we say it came in first. This matters for files that have dates but no times.
- Transfers from an account to itself are left out.

**Where this can go wrong:** if an account has old savings sitting in it, new money joins the back of the queue. Fast money can then look slower than it was.

## Method 1: rules

We look for six known signs.

| Sign | What we look for | Points |
|---|---|---|
| Money in and out fast | At least half of the money that came in left again within 48 hours, and at least half of what the account sent had just come in | up to 10 |
| Money that comes back | Money leaves, goes through two or three other accounts, and at least half returns | 7 |
| Many senders | 8 or more different senders within 72 hours | 3 |
| Many receivers | 8 or more different receivers within 72 hours | 3 |
| Amounts just under a limit | 3 or more transfers at 90% to 100% of a reporting limit, within 7 days | 3 |
| Quiet account gets busy | No activity for 30 days, then 5 or more transfers in 7 days | 3 |

An account needs 7 points to be on the list. Two of the smaller signs together give 6, so they are not enough. A shop with many buyers does not reach the list only for being busy.

Every number above is in [00_settings.sql](../src/mulemap/sql/00_settings.sql).

**These numbers are judgement calls.** We chose them by thinking, and by looking at our own sample file and the first 80% of the IBM data. So the sample is not proof that they work. The [results page](https://melvthegoat.github.io/mulemap/#/results) shows how well they do on data they were not chosen on.

## Reporting limits

A reporting limit is an amount at which a bank must tell the authorities. Some people keep each transfer just below it.

| Currency | Limit | Why |
|---|---|---|
| NGN | 5,000,000 and 10,000,000 | Money Laundering (Prevention and Prohibition) Act 2022: the first is for people, the second for companies ([PwC summary](https://pwc.com/ng/en/assets/pdf/regulatory-alert-an-overview-of-the-money-laundering-act-2022.pdf)) |
| USD | 10,000 | US rule on cash reports ([31 CFR 1010.311](https://www.ecfr.gov/current/title-31/subtitle-B/chapter-X/part-1010/subpart-C/section-1010.311)). It is for cash, not every transfer |

Other currencies have no limit in our list yet, so this sign does not run for them.

## Method 2: learned normal

This uses no fraud labels. It learns from the visitor's own file how accounts usually behave, and then asks how rare each account is.

It looks at three things:

| What | Compared with |
|---|---|
| How much of the money passes straight through | Other accounts in the file |
| How many new people it deals with in a short time | Other accounts in the file |
| How busy its busiest day is | Its own other days |

If 1 in 200 accounts goes at least this far, the surprise is the logarithm of 200, which is about 5.3. The logarithm keeps one very odd number from drowning the rest. The surprise for passing money counts twice, because that is the main sign. The other two only count for an account that also passes money on, since a busy shop is not a mule.

A sign must be rarer than 1 in 20 to count at all. The code is in [04_normal.sql](../src/mulemap/sql/04_normal.sql).

We tried something harder, an isolation forest, which is a common tool for finding odd rows. The comparison is in [normal_choice.json](../results/normal_choice.json).

## Method 3: the trained model

This is a set of 400 small decision trees, made with LightGBM. It learned from the first 60% of the IBM data, where laundering is marked.

- It sees 43 numbers for each transfer. They describe what the sender and receiver did before: how many transfers, with how many new accounts, how long since the last one, and how large this is next to their usual amounts.
- It never sees an account number, a row number, the currency, the amount itself, or the payment type. [A test](../tests/test_model.py) checks the list.
- It only uses earlier transfers. The same test changes later rows and checks that the earlier numbers do not move.
- An account gets the average score of its three highest transfers.

The file is 331 KB and runs in the browser with a few lines of [our own code](../web/src/model.ts).

**What it looks at most:** whether the two accounts ever dealt with each other before. In IBM's data, laundering is mostly between strangers and normal transfers are mostly between accounts that know each other. [clues.py](../src/mulemap/research/clues.py) measures this. In real life, honest people often pay someone new, so this clue would be weaker.

**Why it is only a second opinion:** it learned from made-up data. We cannot check how right it is on a real file. A score that nobody can check should not decide the order of a list of people.

## How the list is ordered

Points from the rules and points from learned normal are added up. An account needs 7 from either one to be listed. The code is in [05_rank.sql](../src/mulemap/sql/05_rank.sql).

## Keeping the file private

The site is plain files. All the work happens in your browser with DuckDB, a small database.

The page carries a security policy. It tells the browser to block every request to any other website. DuckDB runs in a worker, which is a second thread in the browser. A worker loaded in the normal way does not follow the page's policy, so we start it in a way that does. [A test](../web/tests/privacy.spec.ts) tries to send a request out from both places and checks that the browser stops it.
