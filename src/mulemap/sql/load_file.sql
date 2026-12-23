-- Read the file as plain text. Nothing is changed here, so a bad cell cannot stop the load.
-- DuckDB works out if the columns are split by a comma, a semicolon or a tab.
CREATE OR REPLACE TABLE file_rows AS
SELECT row_number() OVER () AS row_no, *
FROM read_csv('FILE_NAME', header = false, all_varchar = true, quote = '"', escape = '"',
    encoding = 'FILE_ENCODING', null_padding = true, ignore_errors = true, strict_mode = false);
