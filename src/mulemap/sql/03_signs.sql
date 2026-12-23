-- Look for six known signs. Each one writes to "reasons" (one sentence)
-- and "evidence" (the exact transfers behind it).

CREATE OR REPLACE TABLE reasons (
    account VARCHAR, currency VARCHAR, sign VARCHAR, points DOUBLE, sentence VARCHAR
);
CREATE OR REPLACE TABLE evidence (
    account VARCHAR, currency VARCHAR, sign VARCHAR, transfer_id BIGINT
);

-- The middle transfer size in this file, for each currency.
CREATE OR REPLACE TABLE typical AS
SELECT currency, median(amount) AS amount
FROM transfers WHERE sender <> receiver GROUP BY currency;

-- How much came in, how much went out again, and how fast.
CREATE OR REPLACE TABLE account_money AS
WITH totals AS (
    SELECT account, currency,
        coalesce(sum(amount) FILTER (WHERE is_out = 0), 0) AS money_in,
        coalesce(sum(amount) FILTER (WHERE is_out = 1), 0) AS money_out,
        count(*) FILTER (WHERE is_out = 0) AS transfers_in,
        count(*) FILTER (WHERE is_out = 1) AS transfers_out,
        count(DISTINCT other) FILTER (WHERE is_out = 0) AS senders,
        count(DISTINCT other) FILTER (WHERE is_out = 1) AS receivers
    FROM moves GROUP BY account, currency
),
fast AS (
    SELECT account, currency, amount, held_seconds,
        sum(amount) OVER (PARTITION BY account, currency ORDER BY held_seconds, in_id, out_id
                          ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS so_far,
        sum(amount) OVER (PARTITION BY account, currency) AS all_fast
    FROM flows WHERE held_seconds <= (SELECT fast_hours * 3600 FROM settings)
),
speed AS (
    SELECT account, currency, max(all_fast) AS passed_fast,
        -- Half of the fast money stayed for this long or less.
        min(held_seconds) FILTER (WHERE so_far * 2 >= all_fast) AS half_gone_seconds
    FROM fast GROUP BY account, currency
),
passed AS (
    SELECT account, currency, sum(amount) AS passed_on
    FROM flows WHERE held_seconds IS NOT NULL GROUP BY account, currency
)
SELECT t.*,
    coalesce(p.passed_on, 0) AS passed_on,
    coalesce(s.passed_fast, 0) AS passed_fast,
    s.half_gone_seconds,
    CASE WHEN t.money_in > 0 THEN coalesce(s.passed_fast, 0)::DOUBLE / t.money_in::DOUBLE ELSE 0 END AS fast_share,
    -- How much of the money it sent was money that came in. The rest was its own.
    CASE WHEN t.money_out > 0 THEN coalesce(p.passed_on, 0)::DOUBLE / t.money_out::DOUBLE ELSE 0 END AS source_share
FROM totals t
LEFT JOIN speed s USING (account, currency)
LEFT JOIN passed p USING (account, currency);

-- 1. Money in and out fast.
INSERT INTO reasons
SELECT m.account, m.currency, 'pass_through',
    round((SELECT points FROM sign_info WHERE sign = 'pass_through') * m.fast_share * m.source_share
        * CASE WHEN half_gone_seconds <= 21600 THEN 1.0
               WHEN half_gone_seconds <= 86400 THEN 0.9
               ELSE 0.8 END, 2),
    money_text(m.currency, m.money_in) || ' came in. '
        || floor(m.fast_share * 100)::INT || '% of it went out again within '
        || s.fast_hours || ' hours. Half of that stayed for ' || time_text(m.half_gone_seconds) || ' or less.'
FROM account_money m
JOIN typical t USING (currency)
CROSS JOIN settings s
WHERE m.fast_share >= s.pass_share
    -- Without this, anyone who spends more than they get in would look like a mule.
    AND m.source_share >= s.pass_source
    AND m.money_in >= t.amount * s.pass_size
    AND m.transfers_in + m.transfers_out >= s.pass_transfers;

INSERT INTO evidence
SELECT DISTINCT f.account, f.currency, 'pass_through', unnest([f.in_id, f.out_id])
FROM flows f JOIN reasons r USING (account, currency)
WHERE r.sign = 'pass_through' AND f.held_seconds <= (SELECT fast_hours * 3600 FROM settings);

-- 2. Money that comes back: it leaves an account, goes through one or two others, and returns.
-- A simple there-and-back between two people is left out, because that is often a refund.
CREATE OR REPLACE TABLE round_trips AS
WITH steps AS (
    SELECT f.in_id, f.out_id, a.sender AS origin, b.receiver AS goes_to, f.account AS via, f.currency
    FROM flows f
    JOIN transfers a ON a.id = f.in_id
    JOIN transfers b ON b.id = f.out_id
    CROSS JOIN settings s
    WHERE f.held_seconds <= s.trip_days * 86400 AND f.amount >= a.amount * s.trip_share
),
two AS (
    SELECT x.origin AS account, x.currency, x.in_id AS first_id, x.out_id AS second_id,
        y.out_id AS third_id, y.goes_to, y.via AS last_via, x.via AS first_via
    FROM steps x JOIN steps y ON y.in_id = x.out_id
    WHERE y.via <> x.origin AND x.goes_to <> x.origin
)
SELECT account, currency, first_id, second_id, third_id, NULL::BIGINT AS fourth_id, 2 AS others
FROM two WHERE goes_to = account
UNION ALL
SELECT t.account, t.currency, t.first_id, t.second_id, t.third_id, z.out_id, 3
FROM two t JOIN steps z ON z.in_id = t.third_id
WHERE t.goes_to <> t.account AND z.goes_to = t.account AND z.via <> t.first_via;

INSERT INTO reasons
WITH best AS (
    SELECT r.account, r.currency, r.others, t.amount AS left_amount, b.amount AS back_amount,
        date_diff('second', t.ts, b.ts) AS seconds,
        count(*) OVER (PARTITION BY r.account, r.currency) AS trips,
        row_number() OVER (PARTITION BY r.account, r.currency
            ORDER BY t.amount DESC, r.first_id, r.second_id, r.third_id, r.fourth_id) AS n
    FROM round_trips r
    JOIN transfers t ON t.id = r.first_id
    JOIN transfers b ON b.id = coalesce(r.fourth_id, r.third_id)
)
SELECT account, currency, 'round_trip', (SELECT points FROM sign_info WHERE sign = 'round_trip'),
    money_text(currency, left_amount) || ' left this account, went through ' || others
        || ' others, and ' || money_text(currency, back_amount) || ' came back within '
        || time_text(seconds) || '.'
        || CASE WHEN trips > 1 THEN ' We saw ' || trips || ' trips like this.' ELSE '' END
FROM best WHERE n = 1;

INSERT INTO evidence
SELECT DISTINCT account, currency, 'round_trip', id FROM (
    SELECT account, currency, unnest([first_id, second_id, third_id, fourth_id]) AS id FROM round_trips
) WHERE id IS NOT NULL;

-- 3 and 4. Many senders to one account, or one account to many receivers, in a short time.
CREATE OR REPLACE TABLE crowds AS
WITH counted AS (
    SELECT account, currency, is_out, id, ts,
        count(DISTINCT other) OVER (PARTITION BY account, currency, is_out ORDER BY ts
            RANGE BETWEEN to_hours(crowd_hours) PRECEDING AND CURRENT ROW) AS people
    FROM moves CROSS JOIN settings
)
SELECT account, currency, is_out, ts AS end_ts, people FROM counted
WHERE people >= (SELECT crowd_people FROM settings)
QUALIFY row_number() OVER (PARTITION BY account, currency, is_out ORDER BY people DESC, ts, id) = 1;

CREATE OR REPLACE TABLE crowd_transfers AS
SELECT c.account, c.currency, c.is_out, c.people, m.id, m.amount
FROM crowds c JOIN moves m
    ON m.account = c.account AND m.currency = c.currency AND m.is_out = c.is_out
    AND m.ts BETWEEN c.end_ts - to_hours((SELECT crowd_hours FROM settings)) AND c.end_ts;

INSERT INTO reasons
SELECT c.account, c.currency, i.sign, any_value(i.points),
    CASE WHEN c.is_out = 0
        THEN any_value(c.people) || ' different accounts sent it ' || money_text(c.currency, sum(c.amount))
        ELSE 'It sent ' || money_text(c.currency, sum(c.amount)) || ' to ' || any_value(c.people) || ' different accounts'
    END || ' within ' || (SELECT crowd_hours FROM settings) || ' hours.'
FROM crowd_transfers c
JOIN sign_info i ON i.sign = CASE WHEN c.is_out = 0 THEN 'many_senders' ELSE 'many_receivers' END
GROUP BY c.account, c.currency, c.is_out, i.sign;

INSERT INTO evidence
SELECT account, currency, CASE WHEN is_out = 0 THEN 'many_senders' ELSE 'many_receivers' END, id
FROM crowd_transfers;

-- 5. Amounts kept just under a reporting limit.
CREATE OR REPLACE TABLE near_limit AS
WITH close_ones AS (
    SELECT m.account, m.currency, m.is_out, m.id, m.ts, l.amount AS top,
        count(*) OVER (PARTITION BY m.account, m.currency, m.is_out, l.amount ORDER BY m.ts
            RANGE BETWEEN to_days(s.limit_days) PRECEDING AND CURRENT ROW) AS close_count
    FROM moves m JOIN reporting_limits l ON l.currency = m.currency CROSS JOIN settings s
    WHERE m.amount < l.amount AND m.amount >= l.amount * (SELECT limit_share FROM settings)
)
SELECT account, currency, is_out, top, ts AS end_ts, close_count FROM close_ones
WHERE close_count >= (SELECT limit_count FROM settings)
QUALIFY row_number() OVER (PARTITION BY account, currency ORDER BY close_count DESC, is_out, top, ts, id) = 1;

INSERT INTO reasons
SELECT account, currency, 'under_limit', (SELECT points FROM sign_info WHERE sign = 'under_limit'),
    close_count || ' transfers ' || CASE WHEN is_out = 0 THEN 'in' ELSE 'out' END
        || ' were just under ' || money_text(currency, top) || ', a reporting limit, within '
        || (SELECT limit_days FROM settings) || ' days.'
FROM near_limit;

INSERT INTO evidence
SELECT n.account, n.currency, 'under_limit', m.id
FROM near_limit n JOIN moves m
    ON m.account = n.account AND m.currency = n.currency AND m.is_out = n.is_out
    AND m.ts BETWEEN n.end_ts - to_days((SELECT limit_days FROM settings)) AND n.end_ts
    AND m.amount < n.top AND m.amount >= n.top * (SELECT limit_share FROM settings);

-- 6. A quiet account that suddenly gets busy. This looks at all currencies together,
-- because it counts transfers and does not add up money.
CREATE OR REPLACE TABLE woke_up AS
WITH spaced AS (
    SELECT account, currency, id, ts,
        lag(ts) OVER (PARTITION BY account ORDER BY ts, is_out, id) AS before_ts,
        count(*) OVER (PARTITION BY account ORDER BY ts
            RANGE BETWEEN CURRENT ROW AND to_days(s.busy_days) FOLLOWING) AS next_count
    FROM moves CROSS JOIN settings s
)
SELECT account, currency, ts AS start_ts, date_diff('second', before_ts, ts) AS quiet_seconds, next_count
FROM spaced CROSS JOIN settings s
WHERE date_diff('second', before_ts, ts) >= s.quiet_days * 86400 AND next_count >= s.busy_transfers
QUALIFY row_number() OVER (PARTITION BY account ORDER BY next_count DESC, ts, id) = 1;

INSERT INTO reasons
SELECT account, currency, 'woke_up', (SELECT points FROM sign_info WHERE sign = 'woke_up'),
    'Nothing happened for ' || floor(quiet_seconds / 86400)::INT || ' days. Then it made or got '
        || next_count || ' transfers in ' || (SELECT busy_days FROM settings) || ' days.'
FROM woke_up;

INSERT INTO evidence
SELECT w.account, w.currency, 'woke_up', m.id
FROM woke_up w JOIN moves m
    ON m.account = w.account AND m.ts BETWEEN w.start_ts AND w.start_ts + to_days((SELECT busy_days FROM settings));
