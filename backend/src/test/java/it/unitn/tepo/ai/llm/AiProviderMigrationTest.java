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

// Migrazioni AI su H2: V6 porta la configurazione singola alla tabella
// multi-provider; V7 (più chiavi per provider) conserva configurazioni e
// chiavi cifrate e permette una seconda riga dello stesso provider.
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


    @Test
    void v7KeepsExistingConfigsAndAllowsSecondKeySameProvider() throws Exception {
        String master = Base64.getEncoder().encodeToString(new byte[32]);
        String fakeKey = "chiave-finta-di-test-1234";
        String ciphertext = AiKeyCipher.encrypt(fakeKey, master);
        String secondCiphertext = AiKeyCipher.encrypt("chiave-finta-riserva-5678", master);

        try (Connection connection = DriverManager.getConnection(
                "jdbc:h2:mem:ai-migration-v7;DB_CLOSE_DELAY=-1")) {
            runScript(connection, "V4__ai_config.sql");
            runScript(connection, "V6__ai_provider_config.sql");
            try (Statement statement = connection.createStatement()) {
                statement.execute("INSERT INTO ai_provider_config (provider, endpoint, model,"
                        + " api_key_ciphertext, api_key_last4, aggregate_only, active, updated_at)"
                        + " VALUES ('openrouter', 'https://openrouter.ai/api/v1',"
                        + " 'openai/gpt-4o-mini', '" + ciphertext + "', '1234', TRUE, TRUE,"
                        + " CURRENT_TIMESTAMP)");
                statement.execute("INSERT INTO ai_provider_config (provider, endpoint, model,"
                        + " api_key_ciphertext, api_key_last4, aggregate_only, active, updated_at)"
                        + " VALUES ('groq', 'https://api.groq.com/openai/v1',"
                        + " 'llama-3.3-70b-versatile', '" + secondCiphertext + "', '5678', TRUE, FALSE,"
                        + " CURRENT_TIMESTAMP)");
            }
            runScript(connection, "V7__ai_chiavi_multiple.sql");

            try (Statement statement = connection.createStatement();
                 ResultSet rs = statement.executeQuery(
                         "SELECT id, provider, label, api_key_ciphertext, api_key_last4,"
                                 + " api_key_fingerprint, active FROM ai_provider_config"
                                 + " ORDER BY provider")) {
                assertTrue(rs.next());
                assertEquals("groq", rs.getString(2));
                assertEquals(secondCiphertext, rs.getString(4), "Chiave cifrata intatta");
                assertFalse(rs.getBoolean(7));
                assertTrue(rs.next());
                assertEquals("openrouter", rs.getString(2));
                assertEquals(ciphertext, rs.getString(4), "Chiave cifrata intatta");
                assertEquals(fakeKey, AiKeyCipher.decrypt(rs.getString(4), master));
                assertEquals("1234", rs.getString(5));
                assertNull(rs.getString(6), "Impronta assente finché il server non la calcola");
                assertTrue(rs.getBoolean(7), "La configurazione attiva resta attiva");
                assertFalse(rs.next(), "Nessuna riga persa o duplicata");
            }

            // Seconda configurazione OpenRouter con chiave diversa: possibile.
            String fingerprint = AiKeyCipher.fingerprint("chiave-finta-terza-9012", master);
            try (Statement statement = connection.createStatement()) {
                statement.execute("INSERT INTO ai_provider_config (provider, label, endpoint,"
                        + " model, api_key_ciphertext, api_key_last4, api_key_fingerprint,"
                        + " aggregate_only, active, updated_at) VALUES ('openrouter', 'Riserva',"
                        + " 'https://openrouter.ai/api/v1', 'anthropic/claude-3.5-sonnet', '"
                        + AiKeyCipher.encrypt("chiave-finta-terza-9012", master)
                        + "', '9012', '" + fingerprint + "', TRUE, FALSE, CURRENT_TIMESTAMP)");
            }
            // Stessa impronta una seconda volta: l'indice unico la rifiuta.
            try (Statement statement = connection.createStatement()) {
                assertThrows(java.sql.SQLException.class, () -> statement.execute(
                        "INSERT INTO ai_provider_config (provider, label, endpoint, model,"
                                + " api_key_fingerprint, aggregate_only, active, updated_at)"
                                + " VALUES ('openrouter', 'Copia',"
                                + " 'https://openrouter.ai/api/v1', 'openai/gpt-4o-mini', '"
                                + fingerprint + "', TRUE, FALSE, CURRENT_TIMESTAMP)"));
            }
            try (Statement statement = connection.createStatement();
                 ResultSet rs = statement.executeQuery(
                         "SELECT COUNT(*) FROM ai_provider_config"
                                 + " WHERE provider = 'openrouter'")) {
                assertTrue(rs.next());
                assertEquals(2, rs.getInt(1));
            }
        }
    }

    private void runScript(Connection connection, String file) throws Exception {
        Path path = Path.of("src/main/resources/db/migration", file);
        String sql = Files.readString(path).replaceAll("(?m)^--.*$", "");
        try (Statement statement = connection.createStatement()) {
            for (String part : sql.split(";")) {
                String cleaned = part.strip();
                if (!cleaned.isEmpty()) statement.execute(cleaned);
            }
        }
    }
}