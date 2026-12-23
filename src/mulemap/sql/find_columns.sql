-- Find the row with the column names, then guess what each column is.
-- The visitor sees this guess and can change it.

CREATE OR REPLACE TABLE first_cells AS
WITH places AS (
    SELECT column_name AS col, column_index - 2 AS position
    FROM duckdb_columns() WHERE table_name = 'file_rows' AND column_name <> 'row_no'
)
SELECT u.row_no, p.position, u.col, trim(u.cell) AS title,
    trim(regexp_replace(lower(u.cell), '[^a-z0-9]+', ' ', 'g')) AS name
FROM (UNPIVOT (SELECT * FROM file_rows WHERE row_no <= 30) ON COLUMNS(* EXCLUDE (row_no)) INTO NAME col VALUE cell) u
JOIN places p USING (col);

-- Names we know, best first. "avoid" stops wrong matches such as "from bank".
CREATE OR REPLACE TABLE known_names AS SELECT * FROM (VALUES
    ('date', 1, '^(date|datetime|timestamp|date time|date and time|time stamp|created at|transaction date|transaction date time|trans date|txn date|tran date|transfer date)$', '^$'),
    ('date', 2, '(date|timestamp|datetime|created|booked|posted)', '(birth|expiry|update|due)'),
    ('date', 3, '^(time|transaction time|when)$', '^$'),
    ('time', 1, '^(time|transaction time|trans time|txn time|time of day)$', '^$'),
    ('sender', 1, '^(sender|from|source|payer|originator) ?(account|acct|iban|wallet)? ?(number|no|num|id)?$', '^$'),
    ('sender', 2, '^(nameorig|debit account|debit acct|debited account|account from|sent from|ordering account)', '(bank|currency|balance)'),
    ('sender', 3, '\b(sender|from|source|payer|originator|debtor|remitter)\b', '(bank|currency|amount|date|balance|country|branch|city|type)'),
    ('receiver', 1, '^(receiver|recipient|to|destination|dest|beneficiary|payee) ?(account|acct|iban|wallet)? ?(number|no|num|id)?$', '^$'),
    ('receiver', 2, '^(namedest|credit account|credit acct|credited account|account to|sent to)', '(bank|currency|balance)'),
    ('receiver', 3, '\b(receiver|recipient|to|destination|dest|beneficiary|payee|creditor)\b', '(bank|currency|amount|date|balance|country|branch|city|type)'),
    ('amount', 1, '^(amount|amt|value|sum|transaction amount|transfer amount|amount paid|amount sent|trans amount|txn amount)$', '^$'),
    ('amount', 2, '\b(amount|amt|value)\b', '(fee|charge|balance|date|tax|vat|currency)'),
    ('currency', 1, '^(currency|ccy|curr|cur|currency code|payment currency|transaction currency)$', '^$'),
    ('currency', 2, '\b(currency|ccy)\b', '^$')
) AS t(role, priority, pattern, avoid);

CREATE OR REPLACE TABLE name_matches AS
SELECT c.row_no, c.position, c.col, k.role, min(k.priority) AS priority
FROM first_cells c JOIN known_names k ON regexp_matches(c.name, k.pattern) AND NOT regexp_matches(c.name, k.avoid)
GROUP BY c.row_no, c.position, c.col, k.role
UNION ALL
-- Some files have two columns that are both called "Account". The first is the sender.
SELECT row_no, position, col, CASE WHEN n = 1 THEN 'sender' ELSE 'receiver' END, 4 FROM (
    SELECT *, row_number() OVER (PARTITION BY row_no ORDER BY position) AS n, count(*) OVER (PARTITION BY row_no) AS all_of_them
    FROM first_cells WHERE name IN ('account', 'account number', 'account no', 'account id')
) WHERE all_of_them = 2;

-- The names row is the first one that fits the most roles. It must fit at least two.
-- If no names are known, the first row still holds names if it has no number or date in it and the second row does.
CREATE OR REPLACE TABLE names_row AS
SELECT coalesce((
    SELECT row_no FROM name_matches GROUP BY row_no HAVING count(DISTINCT role) >= 2
    ORDER BY count(DISTINCT role) DESC, row_no LIMIT 1),
    (SELECT 1 FROM first_cells HAVING count(*) FILTER (WHERE row_no = 1) > 0
        AND NOT coalesce(bool_or(regexp_matches(title, '^\W*\d')) FILTER (WHERE row_no = 1), false)
        AND bool_or(regexp_matches(title, '^\W*\d')) FILTER (WHERE row_no = 2)), 0) AS row_no;

CREATE OR REPLACE TABLE file_columns AS
SELECT p.position, p.col,
    coalesce(nullif(c.title, ''), 'Column ' || (p.position + 1)) AS title
FROM (SELECT column_name AS col, column_index - 2 AS position
      FROM duckdb_columns() WHERE table_name = 'file_rows' AND column_name <> 'row_no') p
LEFT JOIN first_cells c ON c.col = p.col AND c.row_no = (SELECT row_no FROM names_row)
ORDER BY p.position;

CREATE OR REPLACE TABLE column_guess AS
WITH best AS (
    SELECT role, col, position FROM name_matches WHERE row_no = (SELECT row_no FROM names_row)
    QUALIFY row_number() OVER (PARTITION BY role ORDER BY priority, position) = 1
)
SELECT role, col FROM best b
-- One column cannot be both the date and the time, or both the sender and the receiver.
WHERE NOT (role = 'time' AND col IN (SELECT col FROM best WHERE role = 'date'))
  AND NOT (role = 'receiver' AND col IN (SELECT col FROM best WHERE role = 'sender'));
