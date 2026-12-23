-- The trained model scores transfers. Turn that into a place for each account.
-- "model_scores" holds one row for each transfer: id, score.
-- An account is as striking as its three highest transfers, in or out, taken together.
-- We only show the place, never a chance of fraud: the model learned from made-up data,
-- so nobody can say what its score means in a real file.

CREATE OR REPLACE TABLE model_view AS
WITH top AS (
    SELECT m.account, s.score FROM moves m JOIN model_scores s USING (id)
    QUALIFY row_number() OVER (PARTITION BY m.account ORDER BY s.score DESC, m.id) <= 3
),
scored AS (
    -- Fewer than three transfers is weaker proof, so a missing one counts as the middle score.
    SELECT account, (sum(score) + (3 - count(*)) * (SELECT median(score) FROM model_scores)) / 3 AS score
    FROM top GROUP BY account
)
SELECT account, score, rank() OVER (ORDER BY score DESC) AS place, count(*) OVER () AS accounts
FROM scored;
