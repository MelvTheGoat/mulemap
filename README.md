# MuleMap

**Try it: [melvthegoat.github.io/mulemap](https://melvthegoat.github.io/mulemap/)**

MuleMap reads a file of money transfers and lists the accounts that look like they are passing money along for someone else (mule accounts). It says why it picked each one, and nothing leaves your computer.

## Try it

1. Open the [site](https://melvthegoat.github.io/mulemap/) and press **Try a sample**, or drop in a CSV or Excel file.
2. Your file needs one transfer on each row, with a date, a sender, a receiver and an amount.
3. Open an account to see where the money came from, where it went, how long it stayed, and what could make it innocent.
4. Mark it, add a note, and print a one-page case note.

It is free, with no sign-up. It works on a phone.

## Results, with the bad ones

All tests use made-up data, because banks do not publish real data. Real life will be harder. A script writes every number below.

<!-- results: written by mulemap.write_readme -->

Some tests are still running. The numbers will be here soon. The finished ones are in [results](results).

<!-- end of results -->

## Known limits

- The list shows accounts that are **worth checking**. It does not prove anything. A person must decide.
- It lists most payment agents and savings groups, and many employers. They really do pass money on fast, so they look like mules.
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
