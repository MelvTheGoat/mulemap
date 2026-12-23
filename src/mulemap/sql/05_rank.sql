-- Put the accounts in order. More points means "look here first". It does not mean guilt.
-- An account is on the list if the rules or the learned normal give it enough points.
-- The order uses both together. The trained model has no say here. It is only a second opinion.
-- If the same sign shows in two currencies, it counts once, using the stronger one.

CREATE OR REPLACE TABLE ranked AS
WITH best AS (
    SELECT r.*, i.method, i.sign_order, i.title
    FROM reasons r JOIN sign_info i USING (sign)
    QUALIFY row_number() OVER (PARTITION BY r.account, r.sign ORDER BY r.points DESC, r.currency) = 1
),
scored AS (
    SELECT account,
        coalesce(sum(points::DECIMAL(9, 2)) FILTER (WHERE method = 'rules'), 0)::DOUBLE AS rule_points,
        coalesce(sum(points::DECIMAL(9, 2)) FILTER (WHERE method = 'normal'), 0)::DOUBLE AS normal_points,
        -- A rule reason reads better first, because it names amounts and times.
        first(sentence ORDER BY method DESC, points DESC, sign_order) AS main_reason,
        first(currency ORDER BY method DESC, points DESC, sign_order) AS main_currency,
        list(title ORDER BY sign_order) AS signs
    FROM best GROUP BY account
)
SELECT row_number() OVER (ORDER BY rule_points + normal_points DESC, account) AS place, account,
    round(rule_points + normal_points, 2) AS score, rule_points, normal_points,
    rule_points >= s.list_line AS by_rules, normal_points >= s.list_line AS by_normal,
    main_reason, main_currency, signs
FROM scored CROSS JOIN settings s
WHERE rule_points >= s.list_line OR normal_points >= s.list_line
ORDER BY place;
