import java.sql.*;

public class database {

    // false when MySQL could not be reached: the web app then keeps words in memory only
    static boolean online = true;

    static Connection connect() throws SQLException {
        return DriverManager.getConnection(
            "jdbc:mysql://localhost:3306/dictionary",
            "java_dictionary",
            "naman123"
        );
    }

    static void saveInDB(String word, String def) throws SQLException {

        if(!online) {return;}

        String sql = "insert into storage values(?,?);";

        try(Connection con = connect()) {
            PreparedStatement ps = con.prepareStatement(sql);

            ps.setString(1,word);
            ps.setString(2,def);

            ps.executeUpdate();
        }
    }

    static void deleteFromDB(String word) throws SQLException {

        if(!online) {return;}

        String sql = "delete from storage where word = ?;";

        try(Connection con = connect()) {
            PreparedStatement ps = con.prepareStatement(sql);

            ps.setString(1,word);

            ps.executeUpdate();
        }
    }

    static void loadWords(Trie_map tm) throws SQLException {

        String sql = "select * from storage;";

        try(Connection con = connect()) {
          PreparedStatement ps = con.prepareStatement(sql);
          ResultSet result = ps.executeQuery();
          while(result.next()) {
            String word = result.getString("word");
            String def = result.getString("def");

            tm.insert(word,def);
          }
        }
    }
}
