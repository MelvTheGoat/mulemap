# MuleMap

**Try it: [melvthegoat.github.io/mulemap](https://melvthegoat.github.io/mulemap/)**

![A 60-second tour of MuleMap](docs/images/mulemap.gif)

MuleMap reads a file of money transfers and lists the accounts that look like they are passing money along for someone else (mule accounts). It says why it picked each one, and nothing leaves your computer.

## Try it

1. Open the [site](https://melvthegoat.github.io/mulemap/) and press **Try a sample**, or drop in a CSV or Excel file.
2. Your file needs one transfer on each row, with a date, a sender, a receiver and an amount.
3. Open an account to see where the money came from, where it went, how long it stayed, and what could make it innocent.
4. Mark it, add a note, and print a one-page case note.

It is free, with no sign-up. It works on a phone.

## Is my file safe?

Yes. There is no server, so there is nowhere to send it. Your browser does all the work, and the page tells it to block other websites. You can check this yourself: open the site, wait until it says the tools are loaded, turn off your internet, and then add your file.

The [privacy page](https://melvthegoat.github.io/mulemap/#/privacy) says what we do, how to check it, and what we cannot protect you from. To report a problem, see [SECURITY.md](SECURITY.md).

## Results, with the bad ones

All tests use made-up data, because banks do not publish real data. Real life will be harder. A script writes every number below.

<!-- results: written by mulemap.write_readme -->

**Test A: next to published results.** The score is F1: 100 is perfect, 0 finds nothing. It is the average of 3 runs on IBM's made-up HI-Small data.

| Model | Full test | Without the last days |
|---|---|---|
| Our model, as it runs in the browser | 56.8 | 42.3 |
| The same, plus the amount and the currency | 64.3 | 49.3 |
| The same, plus the payment type | 68.5 | 54.9 |
| Flag every ACH transfer | 2.6 | 1.6 |
| Published by IBM: XGBoost with graph features | 63.2 | not given |
| Published by IBM: LightGBM with graph features | 62.9 | not given |

The last days are almost all laundering, so they are easy. On those days, flagging every ACH transfer scores 95. The payment type gives much of the answer away too. So the fair number for our model is the first row, without the last days. A score above IBM's is not a win, because the setups differ.

**Test B: the hidden type.** We took one type of laundering out of the training data, then looked for it. Every method may be wrong about 1 in 1,000 normal transfers. This is the share of transfers found, without the payment type.

| Type | Cases | Rules | Learned normal | Model that saw it | Model that never saw it |
|---|---|---|---|---|---|
| Group to group | 21 | 0% | 0% | 72% | 68% |
| Round trip | 25 | 4% | 5% | 72% | 69% |
| Fan-in: many pay one | 20 | 0% | 0% | 75% | 73% |
| Fan-out: one pays many | 21 | 0% | 0% | 76% | 67% |
| Gather, then scatter | 39 | 0% | 1% | 82% | 77% |
| Random path | 17 | 0% | 1% | 69% | 71% |
| Scatter, then gather | 23 | 2% | 3% | 76% | 72% |
| Two layers of group to group | 26 | 0% | 1% | 67% | 62% |

The rules and learned normal fail this test. The trained model finds even types it never saw, but the data makes that easy: 77% of laundering is between two accounts that never dealt with each other before, against 4% of normal transfers. Do not expect this on real data.

There are few cases of each type, so small gaps mean nothing. The [results page](https://melvthegoat.github.io/mulemap/#/results) has the likely range of each number.

**Test C: innocent accounts that look guilty.** Before the first run we set a target: each innocent kind is listed at most 10% of the time, and at least 80% of mules are listed.

| Kind of account | On the list | Target |
|---|---|---|
| Employer paying salaries | 54% | **missed** |
| Busy shop | 0% | met |
| School collecting fees | 0% | met |
| POS agent | 99% | **missed** |
| Landlord | 0% | met |
| Rotating savings group (ajo or esusu) | 86% | **missed** |
| Mule: collects from many, sends on | 100% | met |
| Mule: one step in a chain | 88% | met |
| Mule: old account wakes up | 100% | met |
| Normal people | 1% | none set |

**Whole accounts.** How many of the first 100 accounts are mules?

| File | MuleMap's list | Trained model | Most active accounts |
|---|---|---|---|
| The last 20% of HI-Small, as if it were a visitor's file | 0 | 61 | 1 |
| The same, without the last days | 0 | 28 | 0 |
| Test D: the last 20% of LI-Small, which the model never saw | 0 | 37 | 0 |

The list does badly on this data. The trained model learned from the same simulator, so it knows how these mules behave. It would not know yours, so it stays a second opinion.

**Test D: a set the model never saw.** The F1 score falls from 56.8 to 25.8 on LI-Small, which has far less laundering. A model trained on LI-Small itself scores 22.3, so that set is simply harder.

<!-- end of results -->

## Known limits

- The list shows accounts that are **worth checking**. It does not prove anything. A person must decide.
- It lists most payment agents and savings groups, and many employers. They really do pass money on fast, so they look like mules.
- On IBM's data, the list has almost no mules in its first 100 accounts. It looks for money that passes through fast, and few of those mules do that.
- The trained model does badly on data that is unlike IBM's. So it is only a second opinion and never changes the list.
- MuleMap cannot see what an account held before your file starts, or what it did at another bank.
- With dates but no times, speed is a rough guess.
- It does not follow money from one currency to another.
- It has not been tested on real bank data.
- GitHub Pages is free, but it is not for selling a service, and the site has no web address of its own.

[How it works](docs/method.md) explains every step in plain words. [The data](docs/data.md) covers where the test data comes from and its traps.

## Big files

A browser works well up to about 1 million rows. For more, use the command line tool. It gives the same answers and also runs only on your computer. You need [uv](https://docs.astral.sh/uv/).

```sh
git clone https://github.com/MelvTheGoat/mulemap
cd mulemap
uv run mulemap your-file.csv --save list.csv
```

It reads CSV files. Run `uv run mulemap --help` to see how to choose columns.

## Run every test

You need uv and Node.js 22 or newer.

```sh
# The rules, messy files, and the check that nothing reads the future
uv run pytest

# The website: privacy, harmful files, keyboard, phone, and the same answers as Python
cd web
npm ci
npx playwright install chromium
npm run build
npm test
```

One command makes every number above again, from the download to this table. It needs about 12 GB of free memory and 1 to 2 hours.

```sh
uv run --group research python -m mulemap.research.run_all
```

To work on the site, run `npm run dev` in the `web` folder.

## How it was built

- The formulas are written once, as [SQL files](src/mulemap/sql). Python and the browser run the same files with the same version of DuckDB. A test compares every table.
- The site is plain files, with no server. A security policy tells the browser to block all requests to other websites.
- The trained model is a set of small decision trees made with LightGBM. The browser runs them with a few lines of our own code.
- AI tools helped to write the code, the tests and the text in this project.

## Similar projects

Several projects do something close to this. These are three we read in December 2026.

| Project | What it does well | What is different here |
|---|---|---|
| [MuleScope](https://github.com/DG10911/mulescope) | Shows how mule networks cross five made-up banks, with a 3D map, rings of accounts, likely victims, and a case file. It also runs fully in the browser. | It shows its own made-up data. MuleMap is for your own file, and also tests on data it did not make. |
| [Mule Hunter](https://github.com/hadhiabdulla/mule-hunter) by hadhiabdulla | Takes your CSV on your own computer. It is tested on real, labelled Bitcoin and Ethereum data, which we do not have. | You install and start it with Python. MuleMap opens as a web page, and tests on made-up bank data. |
| [Mule Hunter](https://github.com/Rupali-2507/MULE_HUNTER) by Rupali-2507 | A full system for live payments, with a graph neural network, a dashboard and an audit log. | It needs several servers. MuleMap looks back over one file, and cannot stop a payment as it happens. |

If you need live checks or work across banks, look at those first.

## Licence

The code is under [Apache 2.0](LICENSE). The font is Atkinson Hyperlegible Next, under the SIL Open Font License. DuckDB is under the MIT licence. The test data is IBM's, under [CDLA-Sharing-1.0](docs/data.md), and is not in this repo.
