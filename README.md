# MuleMap

**Try it: [melvthegoat.github.io/mulemap](https://melvthegoat.github.io/mulemap/)**

MuleMap reads a file of money transfers and lists the accounts that look like they are passing money along for someone else (mule accounts). It says why it picked each one, and nothing leaves your computer.

## Where it is now

This is the first version. The sample works from start to end. Dropping in your own file comes next.

| Stage | State |
|---|---|
| 1. A thin version, live | Built, going live now |
| 2. Your own file | Next |
| 3. Models, and a test against published results | Not started |
| 4. The hidden type test, and innocent accounts that look guilty | Not started |
| 5. Case note and how-it-works page | Not started |
| 6. Tried by real people | Not started |

There are no accuracy results yet, so we do not claim any.

## Known limits

- The list shows accounts that are **worth checking**. It does not prove anything. A person must decide.
- Innocent accounts get listed too. The sample has one: a savings group, where friends pay in and take turns to get the whole sum.
- The rule settings are first guesses. We have not tested them on outside data yet.
- Banks do not publish real data, so our tests will use made-up data. Real life will be harder.

[How it works](docs/method.md) explains each sign in plain words.

## Run it yourself

You need [uv](https://docs.astral.sh/uv/) and Node.js 22 or newer.

```sh
# The website
cd web
npm install
npm run dev

# The command line tool, with the same answers
uv run mulemap web/public/samples/sample-transfers.csv
```

## Run every test

```sh
uv run pytest

cd web
npx playwright install chromium
npm run build
npm test
```

The tests check that:
- the rules give the right answer on small cases,
- Python and the browser give exactly the same numbers,
- no request goes to any other website,
- the site works with a keyboard and on a small phone.

## How it was built

The rules are SQL files. [The same files](src/mulemap/sql) run in Python and in the browser, both with DuckDB 1.5.4.

AI tools helped write the code, the tests and the text in this project.

## Licence

The code is under [Apache 2.0](LICENSE). The font is Atkinson Hyperlegible Next, under the SIL Open Font License. DuckDB is under the MIT licence.
