-- For testing only. Which rule signs could we see at the moment of each transfer?
-- The website looks back over the whole file. A fair test on single transfers may not do that,
-- so here every sign only uses this transfer and earlier ones. The settings are the same.

-- The usual size of a transfer, worked out only from earlier days.
CREATE OR REPLACE TABLE usual_so_far AS
SELECT d.day, t.currency, median(t.amount) AS amount
FROM (SELECT DISTINCT date_trunc('day', ts) AS day FROM transfers) d
JOIN transfers t ON t.ts < d.day AND t.sender <> t.receiver
GROUP BY d.day, t.currency;

CREATE OR REPLACE TABLE moment AS
WITH funded AS (   -- how much of the money going out had only just come in
    SELECT out_id AS id, sum(amount) AS fast_amount, sum(amount * held_seconds) / sum(amount) AS held
    FROM flows WHERE held_seconds <= (SELECT fast_hours * 3600 FROM settings) GROUP BY out_id
),
seen AS (          -- how much the account has received so far, and how many transfers it has made
    SELECT id, total_in, 1 - (own_money_used / total_out)::DOUBLE AS source_share, row_number() OVER (PARTITION BY account, currency ORDER BY ts, is_out, id) AS n
    FROM running QUALIFY is_out = 1
),
people AS (
    SELECT account, currency, is_out, id, ts,
        count(DISTINCT other) OVER (PARTITION BY account, currency, is_out ORDER BY ts
            RANGE BETWEEN to_hours(crowd_hours) PRECEDING AND CURRENT ROW) AS n
    FROM moves CROSS JOIN settings
),
close_ones AS (
    SELECT m.id, max(n) AS n FROM (
        SELECT m.id, count(*) OVER (PARTITION BY m.account, m.currency, m.is_out, l.amount ORDER BY m.ts
            RANGE BETWEEN to_days(s.limit_days) PRECEDING AND CURRENT ROW) AS n
        FROM moves m JOIN reporting_limits l ON l.currency = m.currency CROSS JOIN settings s
        WHERE m.amount < l.amount AND m.amount >= l.amount * s.limit_share
    ) m GROUP BY m.id
),
trips AS (SELECT DISTINCT coalesce(fourth_id, third_id) AS id FROM round_trips)
SELECT t.id, e.source_share,
    coalesce(f.fast_amount::DOUBLE / t.amount::DOUBLE, 0) AS fast_share, f.held AS fast_held,
    po.n AS people_out_3d, pi.n AS people_in_3d,
    CASE WHEN f.fast_amount >= t.amount * s.pass_share AND e.n >= s.pass_transfers AND e.total_in >= y.amount * s.pass_size
            AND e.source_share >= s.pass_source
        THEN 10 * e.source_share * f.fast_amount::DOUBLE / t.amount::DOUBLE
            * CASE WHEN f.held <= 21600 THEN 1.0 WHEN f.held <= 86400 THEN 0.9 ELSE 0.8 END ELSE 0 END
    + CASE WHEN r.id IS NOT NULL THEN 7 ELSE 0 END
    + CASE WHEN po.n >= s.crowd_people THEN 3 ELSE 0 END
    + CASE WHEN pi.n >= s.crowd_people THEN 3 ELSE 0 END
    + CASE WHEN c.n >= s.limit_count THEN 3 ELSE 0 END AS rule_points
FROM transfers t
JOIN people po ON po.id = t.id AND po.is_out = 1
JOIN people pi ON pi.id = t.id AND pi.is_out = 0
JOIN seen e ON e.id = t.id
CROSS JOIN settings s
LEFT JOIN usual_so_far y ON y.currency = t.currency AND y.day = date_trunc('day', t.ts)
LEFT JOIN funded f ON f.id = t.id
LEFT JOIN close_ones c ON c.id = t.id
LEFT JOIN trips r ON r.id = t.id;
