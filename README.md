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

## Web front end

![Lexicon web front end](docs/screenshot.png)

The same 8 menu options are also available in the browser. `WebServer.java` uses Java's built-in
HTTP server (no extra libraries) and calls the same `Trie_map`, `database` and `FileManager` code.

- **Option 1-8 in a side menu** (you can also press the keys 1-8), with live suggestions from the Trie as you type.
- **Under the hood** card: after each action it shows the steps the Java code ran
  (`map.containsKey`, the Trie walk `a[0] → p[15]`, the SQL `PreparedStatement`, ...),
  colour coded: amber = HashMap, green = Trie, blue = MySQL.
- **Trie view**: draws the real `TrieNode` structure from the server and highlights the path for
  the current word or prefix. Click a node to open that word or prefix.
- **Import / export**: drop or paste a `word: definition` file and preview which lines will be added
  or skipped; export downloads `dictionary-export.txt`.

Run it with `run-web.cmd` (Windows), or:

```
javac -encoding UTF-8 -d out src/*.java
java -cp "out:lib/mysql-connector-j-8.4.0.jar" WebServer
```

then open <http://localhost:8080>. If MySQL is not running, the web app still starts in
**in-memory mode** with the starter words (shown in the top bar) and changes are not saved.

## Files

```
src/Trie_map.java     Trie + HashMap + the menu (main)
src/database.java     MySQL: load, save and delete words (JDBC)
src/FileManager.java  import / export text files
src/WebServer.java    web version: JSON API + serves the web/ folder
web/                  the web front end (index.html, styles.css, app.js)
run-web.cmd           compile and start the web version on Windows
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
