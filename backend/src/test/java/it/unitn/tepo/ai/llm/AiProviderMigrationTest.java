package it.unitn.tepo.ai.llm;

import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.Base64;

import static org.junit.jupiter.api.Assertions.*;

// Migrazione V6 su H2: la configurazione singola esistente passa alla tabella
// multi-provider con chiave cifrata intatta e risulta attiva.
class AiProviderMigrationTest {

    @Test
    void legacySingleConfigMigratesWithoutLosingKey() throws Exception {
        String master = Base64.getEncoder().encodeToString(new byte[32]);
        String fakeKey = "chiave-finta-di-test-1234";
        String ciphertext = AiKeyCipher.encrypt(fakeKey, master);

        try (Connection connection = DriverManager.getConnection(
                "jdbc:h2:mem:ai-migration;DB_CLOSE_DELAY=-1")) {
            runScript(connection, "V4__ai_config.sql");
            try (Statement statement = connection.createStatement()) {
                statement.execute("INSERT INTO ai_config (id, provider, endpoint, model,"
                        + " api_key_ciphertext, api_key_last4, aggregate_only, updated_at)"
                        + " VALUES (1, 'openrouter', 'https://openrouter.ai/api/v1',"
                        + " 'openai/gpt-4o-mini', '" + ciphertext + "', '1234', TRUE,"
                        + " CURRENT_TIMESTAMP)");
            }
            runScript(connection, "V6__ai_provider_config.sql");

            try (Statement statement = connection.createStatement();
                 ResultSet rs = statement.executeQuery(
                         "SELECT provider, model, api_key_ciphertext, api_key_last4, active"
                                 + " FROM ai_provider_config")) {
                assertTrue(rs.next(), "La configurazione migrata deve esistere");
                assertEquals("openrouter", rs.getString(1));
                assertEquals("openai/gpt-4o-mini", rs.getString(2));
                assertEquals(ciphertext, rs.getString(3), "Chiave cifrata copiata com'è");
                assertEquals(fakeKey, AiKeyCipher.decrypt(rs.getString(3), master));
                assertEquals("1234", rs.getString(4));
                assertTrue(rs.getBoolean(5), "La configurazione migrata è attiva");
                assertFalse(rs.next(), "Una sola riga migrata");
            }
        }
    }

    private void runScript(Connection connection, String file) throws Exception {
        Path path = Path.of("src/main/resources/db/migration", file);
        String sql = Files.readString(path);
        try (Statement statement = connection.createStatement()) {
            for (String part : sql.split(";")) {
                String cleaned = part.replaceAll("(?m)^--.*$", "").strip();
                if (!cleaned.isEmpty()) statement.execute(cleaned);
            }
        }
    }
}
