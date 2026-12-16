import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Map;

/**
 * Web version of the menu. It serves the pages in the web/ folder and a small JSON API
 * that calls the same Trie_map, database and FileManager code as the console program.
 *
 * Run:  java -cp "out;lib\mysql-connector-j-8.4.0.jar" WebServer   then open http://localhost:8080
 */
public class WebServer {

    static final int PORT = 8080;
    static final Path WEB_DIR = Paths.get("web");

    static Trie_map tm = new Trie_map();

    public static void main(String[] args) throws IOException, SQLException {

        try {
            database.loadWords(tm);
            System.out.println("Loaded " + tm.map.size() + " words from MySQL.");
        } catch(SQLException e) {
            // no database: keep working in memory with the starter words from setup.sql
            database.online = false;
            System.out.println("Could not reach MySQL (" + e.getMessage() + ").");
            System.out.println("Running in memory only: changes will not be saved.");
            String[][] starter = {
                {"apple", "a round fruit with red or green skin"},
                {"apply", "to put something to use"},
                {"apricot", "a small orange fruit"},
                {"banana", "a long curved yellow fruit"},
                {"book", "a set of printed pages bound together"},
                {"cat", "a small furry animal kept as a pet"}
            };
            for(String[] w : starter) {tm.insert(w[0], w[1]);}
        }

        int port = args.length > 0 ? Integer.parseInt(args[0]) : PORT;
        HttpServer server = HttpServer.create(new InetSocketAddress(port), 0);
        server.createContext("/api/", WebServer::handleApi);
        server.createContext("/", WebServer::handleStatic);
        server.start();
        System.out.println("Dictionary web app running at http://localhost:" + port);
    }

    // ---------- API ----------

    static synchronized void handleApi(HttpExchange ex) throws IOException {
        String path = ex.getRequestURI().getPath();
        String method = ex.getRequestMethod();
        Map<String, String> q = parseQuery(ex.getRequestURI().getRawQuery());

        try {
            switch(path) {

                // status: how many words, and whether MySQL is connected
                case "/api/status":
                    sendJson(ex, 200, "{\"count\":" + tm.map.size() + ",\"db\":" + database.online + "}");
                    return;

                // 5. all words A-Z  (GET)   |   1. insert a word  (POST word, def)
                case "/api/words":
                    if(method.equals("POST")) {
                        Map<String, String> form = parseQuery(readBody(ex));
                        String word = clean(form.get("word"));
                        String def = form.getOrDefault("def", "").trim();
                        if(!Trie_map.isValidWord(word)) {sendError(ex, 400, "A word can only contain letters a-z."); return;}
                        if(tm.search(word)) {sendError(ex, 409, "This word already exists."); return;}
                        if(def.isEmpty()) {sendError(ex, 400, "The definition cannot be empty."); return;}
                        tm.insert(word, def);
                        database.saveInDB(word, def);
                        sendJson(ex, 201, "{\"word\":" + str(word) + ",\"def\":" + str(def) + ",\"saved\":" + database.online + "}");
                        return;
                    }
                    if(method.equals("DELETE")) {
                        // 6. remove a word
                        String word = clean(q.get("word"));
                        if(!tm.search(word)) {sendError(ex, 404, "This word does not exist."); return;}
                        tm.remove(word);
                        database.deleteFromDB(word);
                        sendJson(ex, 200, "{\"removed\":" + str(word) + ",\"saved\":" + database.online + "}");
                        return;
                    }
                    sendJson(ex, 200, wordList(tm.allWords(), true));
                    return;

                // 2. check if a word exists
                case "/api/exists": {
                    String word = clean(q.get("word"));
                    sendJson(ex, 200, "{\"word\":" + str(word) + ",\"exists\":" + tm.search(word) + "}");
                    return;
                }

                // 3. get the definition of a word
                case "/api/define": {
                    String word = clean(q.get("word"));
                    if(!tm.search(word)) {sendError(ex, 404, "This word does not exist."); return;}
                    sendJson(ex, 200, "{\"word\":" + str(word) + ",\"def\":" + str(tm.getDefination(word)) + "}");
                    return;
                }

                // 4. all words that start with a prefix
                case "/api/prefix": {
                    String prefix = clean(q.get("p"));
                    if(!prefix.isEmpty() && !Trie_map.isValidWord(prefix)) {sendError(ex, 400, "A prefix can only contain letters a-z."); return;}
                    boolean defs = "1".equals(q.get("defs"));
                    sendJson(ex, 200, "{\"prefix\":" + str(prefix) + ",\"startsWith\":" + tm.startsWith(prefix)
                            + ",\"words\":" + wordList(tm.allPrefixWords(prefix), defs) + "}");
                    return;
                }

                // the real TrieNode structure, used to draw the tree
                case "/api/trie": {
                    String prefix = clean(q.get("p"));
                    int depth = Math.min(parseInt(q.get("depth"), 4), 8);
                    TrieNode cur = tm.root;
                    for(int i = 0; i<prefix.length() && cur!=null; i++) {
                        int idx = prefix.charAt(i) - 'a';
                        cur = (idx>=0 && idx<26) ? cur.childs[idx] : null;
                    }
                    if(cur==null) {sendJson(ex, 200, "null"); return;}
                    StringBuilder sb = new StringBuilder();
                    trieJson(cur, prefix.isEmpty() ? "" : String.valueOf(prefix.charAt(prefix.length()-1)), prefix, depth, sb);
                    sendJson(ex, 200, sb.toString());
                    return;
                }

                // 7. import: the uploaded text is saved to a temp file and read by FileManager.importFile
                case "/api/import": {
                    if(!method.equals("POST")) {sendError(ex, 405, "Use POST."); return;}
                    Path tmp = Files.createTempFile("dictionary-import", ".txt");
                    try {
                        Files.write(tmp, readBody(ex).getBytes(StandardCharsets.UTF_8));
                        long lines = Files.readAllLines(tmp, StandardCharsets.UTF_8).stream().filter(l -> !l.trim().isEmpty()).count();
                        int added = FileManager.importFile(tm, tmp.toString());
                        sendJson(ex, 200, "{\"added\":" + added + ",\"skipped\":" + (lines - added) + ",\"saved\":" + database.online + "}");
                    } finally {
                        Files.deleteIfExists(tmp);
                    }
                    return;
                }

                // 8. export: FileManager.exportFile writes a temp file, which is sent as a download
                case "/api/export": {
                    Path tmp = Files.createTempFile("dictionary-export", ".txt");
                    try {
                        FileManager.exportFile(tm, tmp.toString());
                        byte[] data = Files.readAllBytes(tmp);
                        ex.getResponseHeaders().set("Content-Type", "text/plain; charset=utf-8");
                        ex.getResponseHeaders().set("Content-Disposition", "attachment; filename=\"dictionary-export.txt\"");
                        send(ex, 200, data);
                    } finally {
                        Files.deleteIfExists(tmp);
                    }
                    return;
                }

                default:
                    sendError(ex, 404, "Unknown API path.");
            }
        } catch(SQLException e) {
            sendError(ex, 500, "Database error: " + e.getMessage());
        } catch(Exception e) {
            sendError(ex, 500, "Server error: " + e.getMessage());
        }
    }

    static void trieJson(TrieNode node, String ch, String path, int depth, StringBuilder sb) {
        sb.append("{\"ch\":").append(str(ch)).append(",\"path\":").append(str(path))
          .append(",\"end\":").append(node.isEnd);
        ArrayList<Integer> kids = new ArrayList<>();
        for(int i = 0; i<26; i++) {if(node.childs[i]!=null) {kids.add(i);}}
        sb.append(",\"childCount\":").append(kids.size());
        if(depth>0) {
            sb.append(",\"children\":[");
            for(int k = 0; k<kids.size(); k++) {
                if(k>0) {sb.append(',');}
                char c = (char)('a' + kids.get(k));
                trieJson(node.childs[kids.get(k)], String.valueOf(c), path + c, depth - 1, sb);
            }
            sb.append(']');
        }
        sb.append('}');
    }

    static String wordList(ArrayList<String> words, boolean withDefs) {
        StringBuilder sb = new StringBuilder("[");
        for(int i = 0; i<words.size(); i++) {
            if(i>0) {sb.append(',');}
            String w = words.get(i);
            if(withDefs) {sb.append("{\"word\":").append(str(w)).append(",\"def\":").append(str(tm.getDefination(w))).append('}');}
            else {sb.append(str(w));}
        }
        return sb.append(']').toString();
    }

    // ---------- static files ----------

    static void handleStatic(HttpExchange ex) throws IOException {
        String p = ex.getRequestURI().getPath();
        if(p.equals("/")) {p = "/index.html";}
        Path file = WEB_DIR.resolve(p.substring(1)).normalize();
        if(!file.startsWith(WEB_DIR) || !Files.isRegularFile(file)) {
            sendError(ex, 404, "Not found");
            return;
        }
        String name = file.getFileName().toString();
        String type = name.endsWith(".html") ? "text/html" : name.endsWith(".css") ? "text/css"
                    : name.endsWith(".js") ? "application/javascript" : name.endsWith(".svg") ? "image/svg+xml"
                    : "application/octet-stream";
        ex.getResponseHeaders().set("Content-Type", type + "; charset=utf-8");
        send(ex, 200, Files.readAllBytes(file));
    }

    // ---------- helpers ----------

    // same rule as readWord in the console: ignore case and extra spaces
    static String clean(String s) {
        return s == null ? "" : s.trim().toLowerCase();
    }

    static int parseInt(String s, int def) {
        try {return Integer.parseInt(s);} catch(Exception e) {return def;}
    }

    static String readBody(HttpExchange ex) throws IOException {
        try(InputStream in = ex.getRequestBody()) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    static Map<String, String> parseQuery(String raw) {
        Map<String, String> m = new HashMap<>();
        if(raw == null || raw.isEmpty()) {return m;}
        for(String pair : raw.split("&")) {
            int eq = pair.indexOf('=');
            String k = eq < 0 ? pair : pair.substring(0, eq);
            String v = eq < 0 ? "" : pair.substring(eq + 1);
            m.put(URLDecoder.decode(k, StandardCharsets.UTF_8), URLDecoder.decode(v, StandardCharsets.UTF_8));
        }
        return m;
    }

    // JSON string with escaping
    static String str(String s) {
        StringBuilder sb = new StringBuilder("\"");
        for(char c : s.toCharArray()) {
            switch(c) {
                case '"': sb.append("\\\""); break;
                case '\\': sb.append("\\\\"); break;
                case '\n': sb.append("\\n"); break;
                case '\r': sb.append("\\r"); break;
                case '\t': sb.append("\\t"); break;
                default:
                    if(c < 0x20) {sb.append(String.format("\\u%04x", (int)c));}
                    else {sb.append(c);}
            }
        }
        return sb.append('"').toString();
    }

    static void sendJson(HttpExchange ex, int code, String json) throws IOException {
        ex.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
        send(ex, code, json.getBytes(StandardCharsets.UTF_8));
    }

    static void sendError(HttpExchange ex, int code, String msg) throws IOException {
        sendJson(ex, code, "{\"error\":" + str(msg) + "}");
    }

    static void send(HttpExchange ex, int code, byte[] data) throws IOException {
        ex.getResponseHeaders().set("Cache-Control", "no-store");
        ex.sendResponseHeaders(code, data.length == 0 ? -1 : data.length);
        try(OutputStream out = ex.getResponseBody()) {
            if(data.length > 0) {out.write(data);}
        }
    }
}
