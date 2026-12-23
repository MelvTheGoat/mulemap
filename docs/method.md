# How MuleMap finds accounts worth checking

This page covers what is live today: the rules. The two other methods come later.

## Following the money

Payments mix inside an account. If you get 100 from Ada and 50 from Bola, then send 120 to Chidi, nobody can say whose money Chidi got.

We treat the account like a queue. The oldest money that came in is the first to go out. So Chidi got all of Ada's 100 and 20 of Bola's 50. The last 30 is still there. This idea is called "first in, first out".

- Each currency is followed on its own. We never add two currencies together.
- We cannot see what an account held before the file starts. If it sends more than we saw come in, we count the extra as its own money.
- If money comes in and goes out at the very same time, we say it came in first. This matters for files that have dates but no times.
- Transfers from an account to itself are left out.

**Where this can go wrong:** if an account has old savings sitting in it, new money joins the back of the queue. Fast money can then look slower than it was.

## The six signs

| Sign | What we look for | Points |
|---|---|---|
| Money in and out fast | At least half of the money that came in left again within 48 hours | up to 10 |
| Money that comes back | Money leaves, goes through two or three other accounts, and at least half returns | 7 |
| Many senders | 8 or more different senders within 72 hours | 3 |
| Many receivers | 8 or more different receivers within 72 hours | 3 |
| Amounts just under a limit | 3 or more transfers at 90% to 100% of a reporting limit, within 7 days | 3 |
| Quiet account gets busy | No activity for 30 days, then 5 or more transfers in 7 days | 3 |

An account needs 7 points to be on the list. Two of the smaller signs together give 6, so they are not enough. A shop with many buyers does not reach the list only for being busy.

Every number above is in [00_settings.sql](../src/mulemap/sql/00_settings.sql).

**These numbers are first guesses.** We chose them by thinking, and by looking at our own sample file. So the sample is not proof that they work. The real tests come in the next stages, and the numbers may change.

## Reporting limits

A reporting limit is an amount at which a bank must tell the authorities. Some people keep each transfer just below it.

| Currency | Limit | Why |
|---|---|---|
| NGN | 5,000,000 and 10,000,000 | Money Laundering (Prevention and Prohibition) Act 2022: the first is for people, the second for companies ([PwC summary](https://pwc.com/ng/en/assets/pdf/regulatory-alert-an-overview-of-the-money-laundering-act-2022.pdf)) |
| USD | 10,000 | US rule on cash reports ([31 CFR 1010.311](https://www.ecfr.gov/current/title-31/subtitle-B/chapter-X/part-1010/subpart-C/section-1010.311)). It is for cash, not every transfer |

Other currencies have no limit in our list yet, so this sign does not run for them.

## Keeping the file private

The site is plain files. All the work happens in your browser with DuckDB, a small database.

The page carries a security policy. It tells the browser to block every request to any other website. DuckDB runs in a worker, which is a second thread in the browser. A worker loaded in the normal way does not follow the page's policy, so we start it in a way that does. [A test](../web/tests/privacy.spec.ts) tries to send a request out from both places and checks that the browser stops it.
