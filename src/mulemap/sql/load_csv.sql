-- Read the file as plain text. Nothing is guessed here, so a bad cell cannot stop the load.
CREATE OR REPLACE TABLE raw_rows AS
SELECT row_number() OVER () AS row_no, date, sender, receiver, amount, currency
FROM read_csv('FILE_NAME', header = true, all_varchar = true, delim = ',', quote = '"', escape = '"');
