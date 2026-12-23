-- Turn the text in the file into real dates and amounts.
-- "raw_rows" holds the file as plain text: row_no, date, sender, receiver, amount, currency.
-- DECIMAL keeps money exact, so the order of adding up can never change a total.

CREATE OR REPLACE TABLE transfers AS
WITH typed AS (
    SELECT
        row_no AS id,
        try_cast(trim(date) AS TIMESTAMP) AS ts,
        trim(sender) AS sender,
        trim(receiver) AS receiver,
        try_cast(replace(trim(amount), ',', '') AS DECIMAL(20, 6)) AS amount,
        upper(trim(currency)) AS currency
    FROM raw_rows
)
SELECT * FROM typed
WHERE ts IS NOT NULL AND sender <> '' AND receiver <> '' AND currency <> '' AND amount > 0
ORDER BY id;

CREATE OR REPLACE TABLE file_summary AS
SELECT
    (SELECT count(*) FROM raw_rows) AS rows_in_file,
    count(*) AS transfers,
    (SELECT count(*) FROM raw_rows) - count(*) AS rows_skipped,
    count(*) FILTER (WHERE sender = receiver) AS to_self,
    (SELECT count(*) FROM (SELECT sender FROM transfers UNION SELECT receiver FROM transfers)) AS accounts,
    count(DISTINCT currency) AS currencies,
    min(ts) AS first_ts,
    max(ts) AS last_ts
FROM transfers;
