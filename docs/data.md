# The data we test on

No bank publishes real transfers with the mules marked, so we use made-up data.

## IBM's set

[IBM Transactions for Anti Money Laundering](https://www.kaggle.com/datasets/ealtman2019/ibm-transactions-for-anti-money-laundering-aml) comes from a simulator. It makes up banks, people and companies, and some of them launder money. Because it is made up, every laundering transfer is marked.

| | HI-Small | LI-Small |
|---|---|---|
| Transfers | 5,078,345 | 6,924,049 |
| Laundering transfers | 5,177 (1 in 981) | 3,565 (1 in 1,942) |
| Laundering transfers with a named type | 3,209, in 370 cases | 1,023, in 117 cases |
| Used for | Training, and tests A and B | Test D only |

[facts.json](../results/facts.json) holds these numbers, and [check_facts.py](../src/mulemap/research/check_facts.py) counts them again.

The paper about it is [Realistic Synthetic Financial Transactions for Anti-Money Laundering Models](https://arxiv.org/abs/2306.16424).

**Where we get it.** Kaggle needs an account, so [our script](../src/mulemap/research/get_data.py) uses a free copy on Hugging Face. It checks a fingerprint of each file, so a changed or broken copy is noticed. The data goes into a folder that is never put in this repo.

## What the licence allows

The data is under the [Community Data License Agreement, Sharing, version 1.0](https://cdla.dev/sharing-1-0/). In plain words, as we read it:

- You may use it, change it and share it, also for paid work.
- If you share the data itself, or a changed version, you must keep the same licence and the credits.
- What you work out from the data, such as a trained model or a score, has no such rule, as long as it holds no more than a tiny part of the data.

We share a trained model and our scores. We do not share the data. This is our reading and not legal advice.

## Four traps in this data

1. **The last days give the answer away.** The normal part stops, but the laundering runs on. From 11 September 2022 there are 1,108 transfers, and 655 of them are laundering. We show each result with and without those days.
2. **So does the payment type.** 4,483 of the 5,177 laundering transfers are of the type ACH. We show each result with and without it. The model on the site does not use it.
3. **Reading the future.** If a number is worked out from the whole file, the model learns from things that had not happened yet. All our numbers only use earlier transfers, and a test checks this.
4. **Account numbers.** A model could simply remember which accounts are bad. Ours never sees them. In one early try, the row number got in by mistake. The score went up to 71, and we threw that result away.

## Our own files

[The sample](../web/public/samples/sample-transfers.csv) on the site is made up by [make_sample.py](../src/mulemap/make_sample.py). The small towns for the innocent accounts test are made up by [test_c.py](../src/mulemap/research/test_c.py). All names are invented.
