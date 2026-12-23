-- The money map for one account: who sent it money, and who it sent money to.
-- The five biggest on each side are named. The rest are grouped as "others".
WITH by_other AS (
    SELECT currency, is_out, other, sum(amount) AS total, count(*) AS transfers,
        row_number() OVER (PARTITION BY currency, is_out ORDER BY sum(amount) DESC, other) AS n
    FROM moves WHERE account = ?
    GROUP BY currency, is_out, other
)
SELECT currency, is_out, least(n, 6)::INT AS slot,
    CASE WHEN min(n) <= 5 THEN min(other) END AS other,
    count(*)::INT AS accounts,
    sum(transfers)::INT AS transfers,
    sum(total)::DOUBLE AS amount,
    money_text(currency, sum(total)) AS amount_text
FROM by_other
GROUP BY currency, is_out, slot
ORDER BY currency, is_out, slot;
