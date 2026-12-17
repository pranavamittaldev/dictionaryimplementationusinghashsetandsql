import java.util.HashMap;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.InvalidPathException;
import java.nio.file.Paths;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Scanner;
//random comment
//h
//hiii
//test commit
class TrieNode {
    TrieNode[] childs = new TrieNode[26];
    boolean isEnd;
}

class Trie_map {

    TrieNode root = new TrieNode();

    HashMap<String, String> map = new HashMap<>();

    //insert
    void insert(String word, String def) throws SQLException{

        TrieNode cur = root;

        for(int i = 0; i<word.length(); i++) {

           int idx = word.charAt(i) - 'a';

           if(cur.childs[idx]==null) {
            cur.childs[idx] = new TrieNode();
           }

           cur = cur.childs[idx];
        }

        cur.isEnd = true;

        map.put(word,def);

    }

    //remove
    void remove(String word) {
        removeFromTrie(root, word, 0);
        map.remove(word);
    }

    // goes down to the last letter, unmarks the word,
    // then on the way back deletes nodes that no other word uses
    void removeFromTrie(TrieNode cur, String word, int i) {

        if(i==word.length()) {cur.isEnd = false; return;}

        int idx = word.charAt(i) - 'a';
        TrieNode child = cur.childs[idx];

        if(child==null) {return;}

        removeFromTrie(child, word, i+1);

        if(!child.isEnd && !hasChilds(child)) {cur.childs[idx] = null;}
    }

    //hasChilds
    boolean hasChilds(TrieNode cur) {
        for(int i = 0; i<26; i++) {
            if(cur.childs[i]!=null) {return true;}
        }
        return false;
    }


    // search
    boolean search(String word) {
        return map.containsKey(word);
    }

    //startsWith
    boolean startsWith(String word) {

        TrieNode cur = root;

        for(int i = 0; i<word.length(); i++) {

            int idx = word.charAt(i) - 'a';

            if(cur.childs[idx]==null) {return false;}

            cur = cur.childs[idx];
        }

        return true;
    }

    //getDefination
    String getDefination(String word) {

        if(!map.containsKey(word)) {return "no word named " + word + " exists in dictionary!";}

        return map.get(word);
    }

    // wordsWithThisPrefix
    ArrayList<String> allPrefixWords(String word) {

        ArrayList<String> res = new ArrayList<>();
        TrieNode cur = root;

        for(int i = 0; i<word.length(); i++) {

            int idx = word.charAt(i) - 'a';

            if(cur.childs[idx]==null) {return res;}

            cur = cur.childs[idx];
        }

        dfs(cur,word,res);

        return res;
    }

    // allWords (A-Z): every word starts with "", and dfs visits
    // the children from a to z, so the list comes out in alphabetical order
    ArrayList<String> allWords() {
        return allPrefixWords("");
    }

    //dfs
    void dfs(TrieNode cur, String word, ArrayList<String> res) {

        if(cur.isEnd==true) {res.add(word);}

        for(int i = 0; i<26; i++) {

            if(cur.childs[i]!=null) {

               char ch = (char)('a' + i);

               dfs(cur.childs[i],word+ch,res);

            }
        }
    }

    // isValidWord: the trie has only 26 slots, so only a-z is allowed
    // (the database column holds up to 100 letters)
    static boolean isValidWord(String word) {

        if(word.isEmpty() || word.length()>100) {return false;}

        for(int i = 0; i<word.length(); i++) {
            char ch = word.charAt(i);
            if(ch<'a' || ch>'z') {return false;}
        }
        return true;
    }

    // readWord: ignores upper/lower case and extra spaces, so " Apple " becomes "apple"
    static String readWord(Scanner sc) {
        return sc.nextLine().trim().toLowerCase();
    }

    //clear
    static void clear() {
        System.out.println("\u001b[H\u001b[2J");
        System.out.flush();
    }

    //main
    public static void main(String[] args) throws SQLException {

        Trie_map tm = new Trie_map();
        Scanner sc = new Scanner(System.in);

        database.loadWords(tm);

        back:
        while(true) {

            clear();

            System.out.println("\u001b[5;32m"+"\u001b[1m"+"-=|Welcome to my Dictionary!!|=-"+"\u001b[0m");
            System.out.println();
            System.out.println("\u001b[35m" + "you can navigate your way by entring your choise number:-"+"\u001b[35m");
            System.out.println("\u001b[34m"+"1. Insert a word");
            System.out.println("2. Check if a word exists");
            System.out.println("3. Get defination of a word");
            System.out.println("4. Get all words that start with this prefix");
            System.out.println("5. Display all words (A-Z)");
            System.out.println("6. Remove a word");
            System.out.println("7. Import words from a file");
            System.out.println("8. Export words to a file");
            System.out.println("9. Exit" + "\u001b[0m");

            String choise = sc.nextLine().trim();
            String word;

            switch (choise) {
                case "1":
                    System.out.println("\u001b[38;5;28m"+"Enter a word to insert: "+"\u001b[32m");
                    word = readWord(sc);
                    if(!isValidWord(word)) {System.out.println("\u001b[38;5;28m"+"A word can only contain letters a-z."+"\u001b[32m"); break;}
                    if(tm.search(word)) {System.out.println("\u001b[38;5;28m"+"THis word already exists."+"\u001b[32m"); break;}
                    System.out.println("\u001b[38;5;28m"+"please enter defination for the word: "+"\u001b[32m");
                    String def = sc.nextLine().trim();
                    if(def.isEmpty()) {System.out.println("\u001b[38;5;28m"+"The defination cannot be empty."+"\u001b[32m"); break;}
                    tm.insert(word, def);
                    database.saveInDB(word, def);
                    System.out.println("\u001b[38;5;28m"+"word inserted successfully!"+"\u001b[32m");
                    break;
                case "2":
                    System.out.println("\u001b[38;5;28m"+"Enter the word to check: "+"\u001b[32m");
                    word = readWord(sc);
                    if(tm.search(word)) {System.out.println("\u001b[38;5;28m"+"This word exists!"+"\u001b[32m");}
                    else {System.out.println("\u001b[38;5;28m"+"This word does not exists."+"\u001b[32m");}
                    break;
                case "3":
                    System.out.println("\u001b[38;5;28m"+"Enter word to get defination for: "+"\u001b[32m");
                    word = readWord(sc);
                    if(!tm.search(word)) {System.out.println("\u001b[38;5;28m"+"This word does not exist."+"\u001b[32m"); break;}
                    System.out.println(tm.getDefination(word));
                    break;
                case "4":
                    System.out.println("\u001b[38;5;28m"+"Enter the prefix here: "+"\u001b[32m");
                    word = readWord(sc);
                    if(!isValidWord(word)) {System.out.println("\u001b[38;5;28m"+"A prefix can only contain letters a-z."+"\u001b[32m"); break;}
                    ArrayList<String> arr = tm.allPrefixWords(word);
                    if(arr.size()==0) {System.out.println("\u001b[38;5;28m"+"No words match this prefix."+"\u001b[32m");}
                    for(String i : arr) {
                        System.out.println("\u001b[38;5;28m"+i+" ");
                    }
                    break;
                case "5":
                    ArrayList<String> all = tm.allWords();
                    if(all.size()==0) {System.out.println("\u001b[38;5;28m"+"The dictionary is empty."+"\u001b[32m");}
                    for(String w : all) {
                        System.out.println("\u001b[38;5;28m"+w+" - "+tm.getDefination(w));
                    }
                    break;
                case "6":
                    System.out.println("\u001b[38;5;28m"+"Enter the word to remove: "+"\u001b[32m");
                    word = readWord(sc);
                    if(!tm.search(word)) {System.out.println("\u001b[38;5;28m"+"This word does not exist."+"\u001b[32m"); break;}
                    tm.remove(word);
                    database.deleteFromDB(word);
                    System.out.println("\u001b[38;5;28m"+"word removed successfully!"+"\u001b[32m");
                    break;
                case "7":
                    System.out.println("\u001b[38;5;28m"+"Enter the file name to import (each line is  word: defination): "+"\u001b[32m");
                    String inFile = sc.nextLine().trim();
                    try {
                        int added = FileManager.importFile(tm, inFile);
                        System.out.println("\u001b[38;5;28m"+added+" new words imported (existing or invalid lines were skipped)."+"\u001b[32m");
                    } catch(IOException | InvalidPathException e) {
                        System.out.println("\u001b[38;5;28m"+"Could not read the file: "+e.getMessage()+"\u001b[32m");
                    }
                    break;
                case "8":
                    System.out.println("\u001b[38;5;28m"+"Enter the file name to export to: "+"\u001b[32m");
                    String outFile = sc.nextLine().trim();
                    try {
                        if(Files.exists(Paths.get(outFile))) {
                            System.out.println("\u001b[38;5;28m"+"File already exists. Overwrite? (y/n): "+"\u001b[32m");
                            if(!sc.nextLine().trim().equalsIgnoreCase("y")) {System.out.println("\u001b[38;5;28m"+"Export cancelled."+"\u001b[32m"); break;}
                        }
                        int count = FileManager.exportFile(tm, outFile);
                        System.out.println("\u001b[38;5;28m"+count+" words exported to "+outFile+"\u001b[32m");
                    } catch(IOException | InvalidPathException e) {
                        System.out.println("\u001b[38;5;28m"+"Could not write the file: "+e.getMessage()+"\u001b[32m");
                    }
                    break;
                case "9":

                    break back;

                default:
                    System.out.println("Not a valid choise (choose between 1 to 9)");

            }
            System.out.println("\u001b[33m"+"press enter to continue..");
            sc.nextLine();

        }
        sc.close();
    }

}
