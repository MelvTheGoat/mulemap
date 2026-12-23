-- Every number that decides a result lives here, so it is easy to find and question.
-- These are starting values. Later tests will tell us which ones to change.

CREATE OR REPLACE TABLE settings AS SELECT
    48  AS fast_hours,          -- money that leaves within this time counts as "fast"
    0.5 AS pass_share,          -- this much of the money in must leave fast
    0.5 AS pass_source,         -- and this much of the money out must be money that came in, not the account's own
    3   AS pass_size,           -- money in must be at least this many typical transfers
    3   AS pass_transfers,      -- and the account must have at least this many transfers
    72  AS crowd_hours,         -- the window for counting many senders or receivers
    8   AS crowd_people,        -- this many different senders or receivers is "many"
    7   AS trip_days,           -- each step of a round trip must happen within this time
    0.5 AS trip_share,          -- this much of the first amount must survive each step
    0.9 AS limit_share,         -- "just under" starts at this share of the limit
    7   AS limit_days,          -- the window for counting amounts just under a limit
    3   AS limit_count,         -- this many amounts just under a limit is a sign
    30  AS quiet_days,          -- no activity for this long is "quiet"
    7   AS busy_days,           -- the window for counting activity after the quiet time
    5   AS busy_transfers,      -- this many transfers in that window is "busy"
    20  AS rare_from,           -- something is "rare" if fewer than 1 in 20 accounts do it
    0.25 AS rare_passing_from,  -- rare things only count for accounts that pass on at least this much
    7.0 AS list_line;           -- an account is listed if either method gives it this many points

-- Points for each sign. Money in and out fast is the main one, so it can score the most.
-- Two weaker signs (3 + 3) are not enough to reach the line of 7 on their own.
-- The "normal" signs have no fixed points. They depend on how rare the behaviour is in this file.
CREATE OR REPLACE TABLE sign_info AS
SELECT * FROM (VALUES
    ('pass_through', 'rules', 1, 10.0, 'Money in and out fast',
     'A shared pot, a savings group (ajo or esusu), a payment agent or a wages account also passes money on fast. Ask what the account is for.'),
    ('round_trip', 'rules', 2, 7.0, 'Money that comes back',
     'Friends who lend to each other, or linked companies that move their own money around, can look the same.'),
    ('many_senders', 'rules', 3, 3.0, 'Many senders',
     'A shop, a school, a church, a landlord or a collection for an event also gets money from many people.'),
    ('many_receivers', 'rules', 4, 3.0, 'Many receivers',
     'An employer paying salaries, or a business paying its suppliers, also pays many people at once.'),
    ('under_limit', 'rules', 5, 3.0, 'Amounts just under a limit',
     'Rent, school fees or a fixed price can sit just under a limit by chance. A bank may also set its own transfer limit.'),
    ('woke_up', 'rules', 6, 3.0, 'Quiet account gets busy',
     'A person may start a business, plan a wedding or get a new job, and use an old account again.'),
    ('rare_passing', 'normal', 7, NULL, 'Passes on more than others do',
     'Most accounts in this file may simply be of another kind. In a file of shoppers, one honest payment agent will stand out.'),
    ('rare_people', 'normal', 8, NULL, 'More new contacts than others',
     'A new shop, a trader at a fair or a person collecting for an event also meets many new people at once.'),
    ('rare_day', 'normal', 9, NULL, 'A day unlike its other days',
     'A birthday, a sale, a payday or a one-off project can make one day very busy.')
) AS t(sign, method, sign_order, points, title, innocent);

-- Reporting limits set by law. Sources are in docs/method.md.
CREATE OR REPLACE TABLE reporting_limits AS
SELECT currency, amount::DECIMAL(20, 6) AS amount FROM (VALUES
    ('NGN', 5000000),
    ('NGN', 10000000),
    ('USD', 10000)
) AS t(currency, amount);

-- Money as people read it: "NGN 4,200,000". Small amounts keep their decimals.
CREATE OR REPLACE MACRO money_text(currency, amount) AS
    CASE WHEN currency = '' THEN '' ELSE currency || ' ' END || CASE
        WHEN amount >= 1000 THEN format('{:,}', round(amount)::BIGINT)
        WHEN amount >= 1 THEN format('{:,.2f}', amount::DOUBLE)
        ELSE format('{:.6f}', amount::DOUBLE)
    END;

CREATE OR REPLACE MACRO count_text(n, one, many) AS
    format('{:,}', n::BIGINT) || ' ' || CASE WHEN n = 1 THEN one ELSE many END;

-- Time as people say it: "3 hours", "2 days".
CREATE OR REPLACE MACRO time_text(seconds) AS
    CASE
        WHEN seconds < 60 THEN 'a minute'
        WHEN seconds < 5400 THEN count_text(ceil(seconds / 60), 'minute', 'minutes')
        WHEN seconds < 172800 THEN count_text(ceil(seconds / 3600), 'hour', 'hours')
        ELSE count_text(ceil(seconds / 86400), 'day', 'days')
    END;
