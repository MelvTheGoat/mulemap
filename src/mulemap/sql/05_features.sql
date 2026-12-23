-- What we know about each transfer at the moment it happens. The trained model reads these numbers.
--
-- The rule: only use transfers that happened earlier. Nothing from the same moment or later.
-- "1 MICROSECOND PRECEDING" is what keeps the present and the future out.
-- No account name or bank number is ever a feature.
-- Money is always compared with other money in the same currency, so the size of a currency does not matter.

-- Has this account dealt with this other account before? (1 = this is the first time)
CREATE OR REPLACE TABLE meetings AS
SELECT account, is_out, id, ts, other, currency, amount,
    (row_number() OVER (PARTITION BY account, is_out, other ORDER BY ts, id) = 1)::INT AS is_new
FROM moves;

-- The history of the account behind each side of each transfer.
CREATE OR REPLACE TABLE history AS
SELECT id, is_out,
    count(*) FILTER (WHERE is_out = 0) OVER day1 AS in_1d,
    count(*) FILTER (WHERE is_out = 1) OVER day1 AS out_1d,
    count(*) FILTER (WHERE is_out = 0) OVER day4 AS in_4d,
    count(*) FILTER (WHERE is_out = 1) OVER day4 AS out_4d,
    count(*) FILTER (WHERE is_out = 0) OVER past AS in_all,
    count(*) FILTER (WHERE is_out = 1) OVER past AS out_all,
    coalesce(sum(is_new) FILTER (WHERE is_out = 0) OVER day4, 0)::INT AS new_in_4d,
    coalesce(sum(is_new) FILTER (WHERE is_out = 1) OVER day4, 0)::INT AS new_out_4d,
    coalesce(sum(is_new) FILTER (WHERE is_out = 0) OVER past, 0)::INT AS people_in,
    coalesce(sum(is_new) FILTER (WHERE is_out = 1) OVER past, 0)::INT AS people_out,
    date_diff('second', max(ts) FILTER (WHERE is_out = 0) OVER past, ts) AS since_in,
    date_diff('second', max(ts) FILTER (WHERE is_out = 1) OVER past, ts) AS since_out
FROM meetings
WINDOW
    day1 AS (PARTITION BY account ORDER BY ts RANGE BETWEEN INTERVAL 1 DAY PRECEDING AND INTERVAL 1 MICROSECOND PRECEDING),
    day4 AS (PARTITION BY account ORDER BY ts RANGE BETWEEN INTERVAL 4 DAYS PRECEDING AND INTERVAL 1 MICROSECOND PRECEDING),
    past AS (PARTITION BY account ORDER BY ts RANGE BETWEEN UNBOUNDED PRECEDING AND INTERVAL 1 MICROSECOND PRECEDING);

-- The same for money, one currency at a time. Every number is a share of this transfer's amount.
CREATE OR REPLACE TABLE money_history AS
SELECT id, is_out,
    (sum(amount) FILTER (WHERE is_out = 0) OVER m_day1)::DOUBLE / amount::DOUBLE AS got_1d,
    (sum(amount) FILTER (WHERE is_out = 1) OVER m_day1)::DOUBLE / amount::DOUBLE AS sent_1d,
    (sum(amount) FILTER (WHERE is_out = 0) OVER m_day4)::DOUBLE / amount::DOUBLE AS got_4d,
    (sum(amount) FILTER (WHERE is_out = 1) OVER m_day4)::DOUBLE / amount::DOUBLE AS sent_4d,
    (sum(amount) FILTER (WHERE is_out = 0) OVER m_past)::DOUBLE / (count(*) FILTER (WHERE is_out = 0) OVER m_past) / amount::DOUBLE AS usual_in,
    (sum(amount) FILTER (WHERE is_out = 1) OVER m_past)::DOUBLE / (count(*) FILTER (WHERE is_out = 1) OVER m_past) / amount::DOUBLE AS usual_out,
    (max(amount) FILTER (WHERE is_out = 0) OVER m_past)::DOUBLE / amount::DOUBLE AS biggest_in,
    (max(amount) FILTER (WHERE is_out = 1) OVER m_past)::DOUBLE / amount::DOUBLE AS biggest_out
FROM moves
WINDOW
    m_day1 AS (PARTITION BY account, currency ORDER BY ts RANGE BETWEEN INTERVAL 1 DAY PRECEDING AND INTERVAL 1 MICROSECOND PRECEDING),
    m_day4 AS (PARTITION BY account, currency ORDER BY ts RANGE BETWEEN INTERVAL 4 DAYS PRECEDING AND INTERVAL 1 MICROSECOND PRECEDING),
    m_past AS (PARTITION BY account, currency ORDER BY ts RANGE BETWEEN UNBOUNDED PRECEDING AND INTERVAL 1 MICROSECOND PRECEDING);

-- How often these two accounts have dealt with each other, in each direction.
CREATE OR REPLACE TABLE pairs AS
SELECT id, is_out,
    count(*) FILTER (WHERE is_out = 1) OVER p_past AS same_way,
    count(*) FILTER (WHERE is_out = 0) OVER p_past AS other_way,
    date_diff('second', max(ts) OVER p_past, ts) AS since_pair
FROM moves
WINDOW p_past AS (PARTITION BY account, other ORDER BY ts RANGE BETWEEN UNBOUNDED PRECEDING AND INTERVAL 1 MICROSECOND PRECEDING);

-- One row for each transfer. "s_" is the sender's history. "r_" is the receiver's.
CREATE OR REPLACE TABLE features AS
SELECT s.id,
    s.in_1d AS s_in_1d, s.out_1d AS s_out_1d, s.in_4d AS s_in_4d, s.out_4d AS s_out_4d, s.in_all AS s_in_all, s.out_all AS s_out_all,
    s.new_in_4d AS s_new_in_4d, s.new_out_4d AS s_new_out_4d, s.people_in AS s_people_in, s.people_out AS s_people_out,
    s.since_in AS s_since_in, s.since_out AS s_since_out,
    r.in_1d AS r_in_1d, r.out_1d AS r_out_1d, r.in_4d AS r_in_4d, r.out_4d AS r_out_4d, r.in_all AS r_in_all, r.out_all AS r_out_all,
    r.new_in_4d AS r_new_in_4d, r.new_out_4d AS r_new_out_4d, r.people_in AS r_people_in, r.people_out AS r_people_out,
    r.since_in AS r_since_in, r.since_out AS r_since_out,
    sm.got_1d AS s_got_1d, sm.sent_1d AS s_sent_1d, sm.got_4d AS s_got_4d, sm.sent_4d AS s_sent_4d,
    sm.usual_in AS s_usual_in, sm.usual_out AS s_usual_out, sm.biggest_in AS s_biggest_in, sm.biggest_out AS s_biggest_out,
    rm.got_1d AS r_got_1d, rm.sent_1d AS r_sent_1d, rm.got_4d AS r_got_4d, rm.sent_4d AS r_sent_4d,
    rm.usual_in AS r_usual_in, rm.usual_out AS r_usual_out, rm.biggest_in AS r_biggest_in, rm.biggest_out AS r_biggest_out,
    p.same_way, p.other_way, p.since_pair
FROM history s
JOIN history r ON r.id = s.id AND r.is_out = 0
JOIN money_history sm ON sm.id = s.id AND sm.is_out = 1
JOIN money_history rm ON rm.id = s.id AND rm.is_out = 0
JOIN pairs p ON p.id = s.id AND p.is_out = 1
WHERE s.is_out = 1;
