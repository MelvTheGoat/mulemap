-- Follow the money through each account.
--
-- Payments mix inside an account, so nobody can say which naira went where.
-- We use the "first in, first out" idea: money going out is taken from the oldest
-- money that came in and is still there. Each currency is followed on its own.
--
-- The file does not show what an account held before the first row. So if an account
-- sends more than we have seen come in, we say the extra was its own money.

-- Each transfer seen from both ends. Transfers from an account to itself are left out.
CREATE OR REPLACE TABLE moves AS
SELECT receiver AS account, currency, id, ts, 0 AS is_out, sender AS other, amount
FROM transfers WHERE sender <> receiver
UNION ALL
SELECT sender, currency, id, ts, 1, receiver, amount
FROM transfers WHERE sender <> receiver;

-- Running totals. If two moves have the same time, money in comes first.
CREATE OR REPLACE TABLE running AS
WITH totals AS (
    SELECT *,
        sum(CASE WHEN is_out = 0 THEN amount ELSE 0 END) OVER w AS total_in,
        sum(CASE WHEN is_out = 1 THEN amount ELSE 0 END) OVER w AS total_out
    FROM moves
    WINDOW w AS (PARTITION BY account, currency ORDER BY ts, is_out, id
                 ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)
)
SELECT *,
    -- The lowest point the running balance has reached is the account's own money used so far.
    greatest(0, max(total_out - total_in) OVER w) AS own_money_used
FROM totals
WINDOW w AS (PARTITION BY account, currency ORDER BY ts, is_out, id
             ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW);

-- Think of all money in as one long ruler, laid down in time order.
-- Money out is a second ruler on top. Every mark on either ruler is a cut.
-- Each piece between two cuts came from one payment in and left in one payment out.
CREATE OR REPLACE TABLE flows AS
WITH marks AS (
    SELECT account, currency, total_in AS position,
        id AS in_id, ts AS in_ts, NULL::BIGINT AS out_id, NULL::TIMESTAMP AS out_ts
    FROM running WHERE is_out = 0
    UNION ALL
    SELECT account, currency, position, NULL, NULL, id, ts FROM (
        SELECT account, currency, id, ts, is_out,
            total_out - own_money_used AS position,
            lag(total_out - own_money_used, 1, 0)
                OVER (PARTITION BY account, currency ORDER BY ts, is_out, id) AS before
        FROM running
    ) WHERE is_out = 1 AND position > before
),
cuts AS (
    SELECT account, currency, position,
        max(in_id) AS in_id, max(in_ts) AS in_ts, max(out_id) AS out_id, max(out_ts) AS out_ts
    FROM marks GROUP BY account, currency, position
),
pieces AS (
    SELECT account, currency,
        position - lag(position, 1, 0) OVER (PARTITION BY account, currency ORDER BY position) AS amount,
        first_value(in_id IGNORE NULLS) OVER w AS in_id,
        first_value(in_ts IGNORE NULLS) OVER w AS in_ts,
        first_value(out_id IGNORE NULLS) OVER w AS out_id,
        first_value(out_ts IGNORE NULLS) OVER w AS out_ts
    FROM cuts
    WINDOW w AS (PARTITION BY account, currency ORDER BY position
                 ROWS BETWEEN CURRENT ROW AND UNBOUNDED FOLLOWING)
)
SELECT account, currency, in_id, out_id, amount,
    date_diff('second', in_ts, out_ts) AS held_seconds   -- empty if the money never left
FROM pieces;
