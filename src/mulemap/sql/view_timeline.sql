-- The timeline for one account in one currency: how much came in and went out in each period.
-- The period grows with the time covered, so there are never more than about 60 bars.
WITH mine AS (SELECT * FROM moves WHERE account = ? AND currency = ?),
size AS (
    SELECT CASE
        WHEN s <= 60 * 3600 THEN 3600 WHEN s <= 60 * 21600 THEN 21600 WHEN s <= 60 * 86400 THEN 86400
        WHEN s <= 60 * 604800 THEN 604800 ELSE 2592000 END AS seconds
    FROM (SELECT date_diff('second', min(ts), max(ts)) AS s FROM mine)
)
SELECT
    time_bucket(to_seconds(z.seconds), m.ts, TIMESTAMP '2000-01-03') AS start_ts,
    epoch_ms(time_bucket(to_seconds(z.seconds), m.ts, TIMESTAMP '2000-01-03'))::DOUBLE AS start_ms,
    any_value(z.seconds)::INT AS seconds, is_out,
    count(*)::INT AS transfers, sum(amount)::DOUBLE AS amount, money_text(any_value(m.currency), sum(amount)) AS amount_text
FROM mine m CROSS JOIN size z
GROUP BY 1, 2, is_out
ORDER BY 1, is_out;
