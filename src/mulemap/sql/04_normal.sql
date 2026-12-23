-- "Learned normal": learn how accounts in this file usually behave, then find the ones that do not fit.
-- It uses no fraud labels and no fixed limits. Each account is compared with the others in the same file,
-- and with its own other days.
--
-- For each measure we ask: how many accounts are at least this far out? If 1 in 200 are, it is quite a surprise.
-- The points are the natural logarithm of that number: 1 in 20 gives 3 points, 1 in 200 gives 5.3.
-- Passing money on is what mules do, so that surprise counts twice, and the others only count next to it.

CREATE OR REPLACE TABLE measures AS
WITH days AS (
    SELECT greatest(1, date_diff('day', min(ts), max(ts)) + 1) AS n FROM transfers
),
busy AS (   -- the busiest 24 hours of each account
    SELECT account, ts AS end_ts, n FROM (
        SELECT account, ts, id, count(*) OVER (PARTITION BY account ORDER BY ts
            RANGE BETWEEN INTERVAL 1 DAY PRECEDING AND CURRENT ROW) AS n FROM moves
    ) QUALIFY row_number() OVER (PARTITION BY account ORDER BY n DESC, ts, id) = 1
),
counts AS (SELECT account, count(*) AS n FROM moves GROUP BY account),
met AS (    -- the most new people the account dealt with in any 72 hours
    SELECT account, ts AS end_ts, n FROM (
        SELECT account, ts, id, sum(is_new) OVER (PARTITION BY account ORDER BY ts
            RANGE BETWEEN INTERVAL 72 HOURS PRECEDING AND CURRENT ROW) AS n
        FROM (SELECT account, ts, id, (row_number() OVER (PARTITION BY account, other ORDER BY ts, id) = 1)::INT AS is_new FROM moves)
    ) QUALIFY row_number() OVER (PARTITION BY account ORDER BY n DESC, ts, id) = 1
)
-- Share of money in that left fast, times share of money out that was not its own, less for tiny amounts.
SELECT account, currency, 'rare_passing' AS sign,
    fast_share * source_share * least(1, m.money_in::DOUBLE / (s.pass_size * t.amount::DOUBLE)) AS value,
    NULL::TIMESTAMP AS end_ts, NULL::DOUBLE AS shown, NULL::DOUBLE AS usual
FROM account_money m JOIN typical t USING (currency) CROSS JOIN settings s
WHERE transfers_in + transfers_out >= s.pass_transfers
QUALIFY row_number() OVER (PARTITION BY account ORDER BY value DESC, currency) = 1
UNION ALL
SELECT account, NULL, 'rare_people', n, end_ts, n, NULL FROM met
UNION ALL
SELECT account, NULL, 'rare_day', b.n::DOUBLE / (1 + c.n::DOUBLE / d.n), b.end_ts, b.n, c.n::DOUBLE / d.n
FROM busy b JOIN counts c USING (account) CROSS JOIN days d;

CREATE OR REPLACE TABLE rare AS
WITH placed AS (
    SELECT *, (SELECT count(DISTINCT account) FROM moves) AS accounts,
        count(*) OVER (PARTITION BY sign ORDER BY value DESC RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS this_far_out
    FROM measures
)
SELECT p.*, accounts::DOUBLE / this_far_out AS one_in,
    round(ln(accounts::DOUBLE / this_far_out) * CASE WHEN sign = 'rare_passing' THEN 2 ELSE 1 END, 2) AS points
FROM placed p CROSS JOIN settings s
WHERE accounts >= this_far_out * s.rare_from
    AND account IN (SELECT account FROM measures WHERE sign = 'rare_passing' AND value >= s.rare_passing_from);

INSERT INTO reasons
SELECT r.account, coalesce(r.currency, m.currency), r.sign, r.points,
    'Only 1 in ' || format('{:,}', floor(r.one_in)::BIGINT) || ' accounts in this file ' || CASE r.sign
        WHEN 'rare_passing' THEN 'passes on its money as fast and as fully as this.'
        WHEN 'rare_people' THEN 'deals with this many new accounts in 72 hours. It dealt with ' || r.shown::INT || '.'
        ELSE 'has a day that stands out like this. It had ' || count_text(r.shown::INT, 'transfer', 'transfers')
            || ' in 24 hours. Its average is ' || CASE WHEN r.usual < 1 THEN 'less than 1' ELSE format('{:,.0f}', r.usual) END || ' a day.' END
FROM rare r JOIN (   -- the currency this account uses most, only used to sort the reasons
    SELECT account, currency FROM moves GROUP BY account, currency
    QUALIFY row_number() OVER (PARTITION BY account ORDER BY count(*) DESC, currency) = 1) m USING (account);

INSERT INTO evidence
SELECT DISTINCT f.account, f.currency, 'rare_passing', unnest([f.in_id, f.out_id])
FROM flows f JOIN rare r ON r.account = f.account AND r.currency = f.currency AND r.sign = 'rare_passing'
WHERE f.held_seconds <= (SELECT fast_hours * 3600 FROM settings);

INSERT INTO evidence
SELECT m.account, x.currency, x.sign, m.id
FROM moves m JOIN rare r ON r.account = m.account AND r.sign <> 'rare_passing'
JOIN reasons x ON x.account = r.account AND x.sign = r.sign
WHERE m.ts BETWEEN r.end_ts - CASE r.sign WHEN 'rare_day' THEN INTERVAL 1 DAY ELSE INTERVAL 72 HOURS END AND r.end_ts;
