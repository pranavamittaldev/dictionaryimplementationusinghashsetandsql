import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
//hihi
/** Imports and exports dictionary data. Each line of the file is "word: definition". */
public class FileManager {

    /** Adds the words from a file to the dictionary and the database. Returns how many were added. */
    static int importFile(Trie_map tm, String fileName) throws IOException, SQLException {
        int added = 0;
        List<String> lines = Files.readAllLines(Paths.get(fileName), StandardCharsets.UTF_8);

        for (String line : lines) {
            line = line.replace("﻿", "").trim(); // Notepad may add a hidden BOM character
            int colon = line.indexOf(':');
            if (colon < 0) {
                continue; // empty line or no "word: definition"
            }
            String word = line.substring(0, colon).trim().toLowerCase();
            String def = line.substring(colon + 1).trim();

            if (!Trie_map.isValidWord(word) || def.isEmpty() || tm.search(word)) {
                continue; // invalid word, no definition, or already in the dictionary
            }
            tm.insert(word, def);
            database.saveInDB(word, def);
            added++;
        }
        return added;
    }

    /** Writes all words to a file in alphabetical order. Returns how many were written. */
    static int exportFile(Trie_map tm, String fileName) throws IOException {
        List<String> lines = new ArrayList<>();
        for (String word : tm.allWords()) {
            lines.add(word + ": " + tm.getDefination(word));
        }
        Files.write(Paths.get(fileName), lines, StandardCharsets.UTF_8);
        return lines.size();
    }
}
