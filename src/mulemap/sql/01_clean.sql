-- Turn the text in the file into real dates and amounts, and say what is wrong with each bad row.
--
-- "raw_rows" holds the chosen columns as plain text: row_no, date, sender, receiver, amount, currency.
-- "choices" holds what the visitor told us: day_first, drop_repeats, currency (used if the file has none).
-- DECIMAL keeps money exact, so the order of adding up can never change a total.

-- Is "03/04/2026" 3 April or 4 March? Look for rows that can only be read one way.
CREATE OR REPLACE TABLE date_style AS
WITH parts AS (
    SELECT try_cast(regexp_extract(date, '^\s*(\d{1,2})[/.-](\d{1,2})[/.-]\d{2,4}', 1) AS INT) AS a,
           try_cast(regexp_extract(date, '^\s*(\d{1,2})[/.-](\d{1,2})[/.-]\d{2,4}', 2) AS INT) AS b
    FROM raw_rows
),
counts AS (
    SELECT count(*) FILTER (WHERE a > 12 AND b <= 12) AS day_first_rows,
        count(*) FILTER (WHERE b > 12 AND a <= 12) AS month_first_rows,
        count(*) FILTER (WHERE a <= 12 AND b <= 12) AS unclear_rows
    FROM parts
)
SELECT *,
    -- Unclear means the file has such dates, but no row tells us which way to read them.
    unclear_rows > 0 AND (day_first_rows > 0) = (month_first_rows > 0) AS is_unclear,
    coalesce((SELECT day_first FROM choices), day_first_rows >= month_first_rows) AS day_first
FROM counts;

-- Does the file write amounts like "1.234,50" (comma before the cents)?
CREATE OR REPLACE TABLE amount_style AS
SELECT count(*) FILTER (WHERE regexp_matches(amount, '\d,\d{1,2}\D*$'))
     > count(*) FILTER (WHERE regexp_matches(amount, '\d\.\d{1,2}\D*$')) AS comma_cents
FROM raw_rows;

CREATE OR REPLACE TABLE typed_rows AS
WITH tidy AS (
    SELECT row_no,
        regexp_replace(trim(coalesce(date, '')), '\s+', ' ', 'g') AS date_text,
        regexp_replace(trim(coalesce(sender, '')), '\s+', ' ', 'g') AS sender,
        regexp_replace(trim(coalesce(receiver, '')), '\s+', ' ', 'g') AS receiver,
        trim(coalesce(amount, '')) AS amount_text,
        upper(trim(coalesce(nullif(trim(r.currency), ''), c.currency, ''))) AS currency_text
    FROM raw_rows r CROSS JOIN choices c
),
split AS (
    SELECT *,
        -- Take off a time zone such as "Z" or "+01:00". We keep the time as it is written.
        regexp_replace(date_text, '(\d:\d{2}(:\d{2}(\.\d+)?)?) ?(Z|UTC|GMT|[+-]\d{2}:?\d{2})$', '\1') AS d,
        -- Keep digits, the sign and the separators. This drops "NGN", "$" and spaces.
        regexp_replace(amount_text, '[^0-9.,()-]', '', 'g') AS a
    FROM tidy
),
slashed AS (
    SELECT *, regexp_replace(d, '^(\d+)[/.-](\d+)[/.-]', '\1/\2/') AS slashed FROM split
),
read AS (
    SELECT *,
        CASE WHEN regexp_matches(d, '^\d{4}[/.-]') THEN try_cast(replace(d, '.', '-') AS TIMESTAMP)
             -- Try the usual order first, then the other one. A two-digit year needs its own list.
             WHEN s.day_first AND regexp_matches(d, '^\d{1,2}[/.-]\d{1,2}[/.-]\d{2}(\s|$)') THEN try_strptime(slashed,
                ['%d/%m/%y %H:%M:%S', '%d/%m/%y %H:%M', '%d/%m/%y %I:%M:%S %p', '%d/%m/%y %I:%M %p', '%d/%m/%y', '%m/%d/%y %H:%M:%S', '%m/%d/%y %H:%M', '%m/%d/%y %I:%M:%S %p', '%m/%d/%y %I:%M %p', '%m/%d/%y'])
             WHEN NOT s.day_first AND regexp_matches(d, '^\d{1,2}[/.-]\d{1,2}[/.-]\d{2}(\s|$)') THEN try_strptime(slashed,
                ['%m/%d/%y %H:%M:%S', '%m/%d/%y %H:%M', '%m/%d/%y %I:%M:%S %p', '%m/%d/%y %I:%M %p', '%m/%d/%y', '%d/%m/%y %H:%M:%S', '%d/%m/%y %H:%M', '%d/%m/%y %I:%M:%S %p', '%d/%m/%y %I:%M %p', '%d/%m/%y'])
             WHEN s.day_first AND regexp_matches(d, '^\d{1,2}[/.-]\d{1,2}[/.-]\d{4}') THEN try_strptime(slashed,
                ['%d/%m/%Y %H:%M:%S', '%d/%m/%Y %H:%M', '%d/%m/%Y %I:%M:%S %p', '%d/%m/%Y %I:%M %p', '%d/%m/%Y', '%m/%d/%Y %H:%M:%S', '%m/%d/%Y %H:%M', '%m/%d/%Y %I:%M:%S %p', '%m/%d/%Y %I:%M %p', '%m/%d/%Y'])
             WHEN NOT s.day_first AND regexp_matches(d, '^\d{1,2}[/.-]\d{1,2}[/.-]\d{4}') THEN try_strptime(slashed,
                ['%m/%d/%Y %H:%M:%S', '%m/%d/%Y %H:%M', '%m/%d/%Y %I:%M:%S %p', '%m/%d/%Y %I:%M %p', '%m/%d/%Y', '%d/%m/%Y %H:%M:%S', '%d/%m/%Y %H:%M', '%d/%m/%Y %I:%M:%S %p', '%d/%m/%Y %I:%M %p', '%d/%m/%Y'])
             WHEN regexp_matches(d, '^\d{8}$') THEN try_strptime(d, '%Y%m%d')
             ELSE try_strptime(regexp_replace(replace(d, ',', ''), '^(\d+)-([A-Za-z]+)-', '\1 \2 '),
                ['%d %b %Y %H:%M:%S', '%d %b %Y %H:%M', '%d %b %Y %I:%M:%S %p', '%d %b %Y %I:%M %p', '%d %B %Y %H:%M:%S', '%d %B %Y %H:%M', '%d %B %Y %I:%M %p',
                 '%b %d %Y %H:%M:%S', '%b %d %Y %H:%M', '%b %d %Y %I:%M:%S %p', '%b %d %Y %I:%M %p', '%B %d %Y %H:%M:%S', '%B %d %Y %H:%M', '%B %d %Y %I:%M %p'])
             END AS with_time,
        CASE WHEN regexp_matches(d, '[A-Za-z]') THEN
             CASE WHEN regexp_matches(d, '\D\d{2}$') AND NOT regexp_matches(d, '\d{4}')
                THEN try_strptime(regexp_replace(replace(d, ',', ''), '[ -]+', ' ', 'g'), ['%d %b %y', '%d %B %y', '%b %d %y', '%B %d %y'])
                ELSE try_strptime(regexp_replace(replace(d, ',', ''), '[ -]+', ' ', 'g'), ['%d %b %Y', '%d %B %Y', '%b %d %Y', '%B %d %Y']) END
             END AS words_only,
        CASE WHEN comma_cents THEN replace(replace(a, '.', ''), ',', '.') ELSE replace(a, ',', '') END AS number_text
    FROM slashed CROSS JOIN date_style s CROSS JOIN amount_style
)
SELECT row_no, date_text, sender, receiver, amount_text,
    coalesce(with_time, words_only) AS ts,
    -- "(500)" means minus 500 in many accounting files.
    try_cast(CASE WHEN regexp_matches(number_text, '^\(.*\)$') THEN '-' || trim(number_text, '()')
                  WHEN regexp_matches(number_text, '^[^-]+-$') THEN '-' || rtrim(number_text, '-')
                  ELSE number_text END AS DECIMAL(20, 6)) AS amount,
    CASE currency_text
        WHEN 'NAIRA' THEN 'NGN' WHEN '₦' THEN 'NGN' WHEN 'N' THEN 'NGN' WHEN '#' THEN 'NGN'
        WHEN 'US DOLLAR' THEN 'USD' WHEN 'US DOLLARS' THEN 'USD' WHEN 'DOLLAR' THEN 'USD' WHEN '$' THEN 'USD' WHEN 'US$' THEN 'USD'
        WHEN 'EURO' THEN 'EUR' WHEN '€' THEN 'EUR' WHEN 'UK POUND' THEN 'GBP' WHEN 'POUND' THEN 'GBP' WHEN '£' THEN 'GBP'
        ELSE currency_text END AS currency
FROM read;

-- Rows that say exactly the same thing in every chosen column.
CREATE OR REPLACE TABLE repeats AS
SELECT row_no FROM typed_rows
QUALIFY row_number() OVER (PARTITION BY date_text, sender, receiver, amount_text, currency ORDER BY row_no) > 1;

-- The first problem of each bad row, in plain words.
CREATE OR REPLACE TABLE row_problems AS
SELECT * FROM (
    SELECT row_no, CASE
        WHEN date_text = '' AND sender = '' AND receiver = '' AND amount_text = '' THEN 'empty'
        WHEN date_text = '' THEN 'no_date'
        WHEN ts IS NULL OR ts < '1970-01-01' OR ts >= '2100-01-01' THEN 'bad_date'
        WHEN sender = '' THEN 'no_sender'
        WHEN receiver = '' THEN 'no_receiver'
        WHEN regexp_matches(sender, '^\d(\.\d+)?[Ee]\+\d+$') OR regexp_matches(receiver, '^\d(\.\d+)?[Ee]\+\d+$') THEN 'damaged_account'
        WHEN amount_text = '' THEN 'no_amount'
        WHEN amount IS NULL THEN 'bad_amount'
        WHEN amount = 0 THEN 'zero_amount'
        WHEN amount < 0 THEN 'minus_amount'
        WHEN row_no IN (SELECT row_no FROM repeats) THEN 'repeat'
    END AS problem
    FROM typed_rows
) WHERE problem IS NOT NULL;

-- What we tell the visitor. "is_skipped" says if we left those rows out.
CREATE OR REPLACE TABLE problem_info AS
SELECT t.*, CASE WHEN problem = 'repeat' THEN (SELECT drop_repeats FROM choices) ELSE true END AS is_skipped
FROM (VALUES
    ('no_date', 1, 'has no date', 'have no date'),
    ('bad_date', 2, 'has a date we cannot read', 'have a date we cannot read'),
    ('no_sender', 3, 'has no sender', 'have no sender'),
    ('no_receiver', 4, 'has no receiver', 'have no receiver'),
    ('damaged_account', 5, 'has an account number like 1.23E+09. Excel cut its last digits off',
        'have an account number like 1.23E+09. Excel cut the last digits off'),
    ('no_amount', 6, 'has no amount', 'have no amount'),
    ('bad_amount', 7, 'has an amount we cannot read', 'have an amount we cannot read'),
    ('zero_amount', 8, 'has an amount of zero', 'have an amount of zero'),
    ('minus_amount', 9, 'has a minus amount, which may be a refund', 'have a minus amount, which may be refunds'),
    ('repeat', 10, 'is an exact copy of another row', 'are exact copies of other rows'),
    ('empty', 11, 'is empty', 'are empty')
) AS t(problem, problem_order, one, many);

CREATE OR REPLACE TABLE problem_summary AS
SELECT problem, count(*) AS row_count, any_value(is_skipped) AS is_skipped, any_value(problem_order) AS problem_order,
    count_text(count(*), 'row', 'rows') || ' ' || CASE WHEN count(*) = 1 THEN any_value(one) ELSE any_value(many) END || '.'
        || CASE WHEN any_value(is_skipped) THEN CASE WHEN count(*) = 1 THEN ' We skipped it.' ELSE ' We skipped them.' END
           ELSE CASE WHEN count(*) = 1 THEN ' We kept it' ELSE ' We kept them' END
                || ', because two real payments can look the same.' END AS sentence
FROM row_problems JOIN problem_info USING (problem) GROUP BY problem;

CREATE OR REPLACE TABLE transfers AS
SELECT row_no AS id, ts, sender, receiver, amount, currency
FROM typed_rows
WHERE row_no NOT IN (SELECT row_no FROM row_problems JOIN problem_info USING (problem) WHERE is_skipped)
ORDER BY id;

CREATE OR REPLACE TABLE file_summary AS
SELECT
    (SELECT count(*) FROM raw_rows) AS rows_in_file,
    count(*) AS transfers,
    (SELECT count(*) FROM raw_rows) - count(*) AS rows_skipped,
    count(*) FILTER (WHERE sender = receiver) AS to_self,
    (SELECT count(*) FROM (SELECT sender FROM transfers UNION SELECT receiver FROM transfers)) AS accounts,
    count(DISTINCT currency) AS currencies,
    count(*) FILTER (WHERE ts = date_trunc('day', ts)) = count(*) AS days_only,
    min(ts) AS first_ts,
    max(ts) AS last_ts
FROM transfers;
