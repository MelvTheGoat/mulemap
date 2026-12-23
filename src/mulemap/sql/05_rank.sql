-- Put the accounts in order. More points means "look here first". It does not mean guilt.
-- If the same sign shows in two currencies, it counts once, using the stronger one.

CREATE OR REPLACE TABLE ranked AS
WITH best AS (
    SELECT r.*, i.sign_order, i.title,
        row_number() OVER (PARTITION BY account, sign ORDER BY r.points DESC, currency) AS n
    FROM reasons r JOIN sign_info i USING (sign)
),
scored AS (
    SELECT account,
        round(sum(points::DECIMAL(9, 2)), 2)::DOUBLE AS score,
        first(sentence ORDER BY points DESC, sign_order) AS main_reason,
        first(currency ORDER BY points DESC, sign_order) AS main_currency,
        list(title ORDER BY points DESC, sign_order) AS signs
    FROM best WHERE n = 1 GROUP BY account
)
SELECT row_number() OVER (ORDER BY score DESC, account) AS place, *
FROM scored WHERE score >= (SELECT list_line FROM settings)
ORDER BY place;
