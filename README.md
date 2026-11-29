# Dictionary Implementation using HashMap, Trie and SQL

A menu-driven Java console dictionary. Words are kept in memory in a **HashMap** (fast search)
and a **Trie** (prefix suggestions and A-Z order), and saved permanently in a **MySQL** database.

## Requirements covered

| Requirement | Where in the code |
|---|---|
| Store words and definitions | `HashMap map` + `Trie` in `Trie_map.java`, MySQL table `storage` (`database.java`) |
| Search for words using HashMap | `search()` and `getDefination()` use `map.containsKey()` / `map.get()` |
| Suggestions based on prefixes | `allPrefixWords()` + `dfs()` walk the Trie |
| Display words in alphabetical order | `allWords()`: `dfs` visits a to z, so words come out sorted |
| Add and remove entries | `insert()` / `remove()` + `saveInDB()` / `deleteFromDB()` |
| Import and export data | `FileManager.importFile()` / `exportFile()`, one `word: definition` per line |

## Menu

```
1. Insert a word
2. Check if a word exists
3. Get defination of a word
4. Get all words that start with this prefix
5. Display all words (A-Z)
6. Remove a word
7. Import words from a file
8. Export words to a file
9. Exit
```

Words may contain only the letters a-z. Input is changed to lowercase, so `Apple` is stored as `apple`.

## Files

```
src/Trie_map.java     Trie + HashMap + the menu (main)
src/database.java     MySQL: load, save and delete words (JDBC)
src/FileManager.java  import / export text files
setup.sql             creates the database, table, user and starter words
sample-import.txt     example file for menu option 7
lib/                  MySQL Connector/J driver (JDBC)
run.cmd               compile and run on Windows
```

## How to run

1. Install **Java** (JDK 17 or newer) and **MySQL 8**, running on port 3306.
2. Create the database (once), entering your MySQL root password:
   ```
   mysql -u root -p < setup.sql
   ```
3. Double-click `run.cmd`, or run:
   ```
   javac -encoding UTF-8 -d out src\*.java
   java -cp "out;lib\mysql-connector-j-8.4.0.jar" Trie_map
   ```
   On macOS/Linux, use `:` instead of `;` in the classpath.

## How it works (short)

- **Trie**: every node has 26 child slots (`childs[0]` = 'a' ... `childs[25]` = 'z') and an `isEnd` flag.
  The slot for a letter is `ch - 'a'`. Words with the same start share the same path.
- **HashMap**: `word -> definition`, for O(1) search.
- **MySQL**: on start, `loadWords()` reads every row into the HashMap and Trie. Every insert or remove
  also updates the table, so words are kept after the program closes. Queries use `PreparedStatement`
  with `?` placeholders (safe from SQL injection).
