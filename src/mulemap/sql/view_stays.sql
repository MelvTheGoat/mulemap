-- How long money stayed in one account: each payment in, matched with where it went.
-- The biggest pieces come first. See 02_trace.sql for how the matching works.
SELECT f.in_id, f.out_id,
    strftime(a.ts, '%-d %b %Y, %H:%M') AS came, a.sender,
    CASE WHEN b.ts IS NULL THEN 'Still there' ELSE strftime(b.ts, '%-d %b %Y, %H:%M') END AS went, b.receiver,
    money_text(f.currency, f.amount) AS amount_text,
    CASE WHEN f.held_seconds IS NULL THEN '' ELSE time_text(f.held_seconds) END AS stayed
FROM flows f JOIN transfers a ON a.id = f.in_id LEFT JOIN transfers b ON b.id = f.out_id
WHERE f.account = ? AND f.currency = ?
ORDER BY f.amount DESC, a.ts, f.in_id, f.out_id
LIMIT 200;
