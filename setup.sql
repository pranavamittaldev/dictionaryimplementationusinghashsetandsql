-- Creates the database, table and user that database.java connects with.
-- Run once:  mysql -u root -p < setup.sql

CREATE DATABASE IF NOT EXISTS dictionary;
USE dictionary;

CREATE TABLE IF NOT EXISTS storage (
    word VARCHAR(100) PRIMARY KEY,
    def  TEXT NOT NULL
);

CREATE USER IF NOT EXISTS 'java_dictionary'@'localhost' IDENTIFIED BY 'naman123';
GRANT SELECT, INSERT, DELETE ON dictionary.* TO 'java_dictionary'@'localhost';
FLUSH PRIVILEGES;

-- A few starter words (lowercase only: the Trie handles a-z only)
INSERT IGNORE INTO storage VALUES
    ('apple',   'a round fruit with red or green skin'),
    ('apply',   'to put something to use'),
    ('apricot', 'a small orange fruit'),
    ('banana',  'a long curved yellow fruit'),
    ('book',    'a set of printed pages bound together'),
    ('cat',     'a small furry animal kept as a pet');
