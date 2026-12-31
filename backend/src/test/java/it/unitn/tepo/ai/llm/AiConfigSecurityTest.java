package it.unitn.tepo.ai.llm;

import it.unitn.tepo.application.AiAuditRepository;
import it.unitn.tepo.application.AiConfigRepository;
import it.unitn.tepo.domain.AiConfig;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.Mockito;

import java.util.Base64;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

// Sicurezza impostazioni AI con chiavi finte dichiarate: cifratura, SSRF,
// precedenza env, chiave mai nel testo restituito.
class AiConfigSecurityTest {

    private static final String FAKE_KEY = "chiave-finta-di-test-1234";
    private static final String MASTER = Base64.getEncoder().encodeToString(new byte[32]);

    private AiProviderProperties props() {
        AiProviderProperties p = new AiProviderProperties();
        p.setMasterKey(MASTER);
        return p;
    }

    @Test
    void cipherRoundTripAndWrongMasterKey() {
        String encrypted = AiKeyCipher.encrypt(FAKE_KEY, MASTER);
        assertFalse(encrypted.contains(FAKE_KEY));
        assertEquals(FAKE_KEY, AiKeyCipher.decrypt(encrypted, MASTER));
        assertNull(AiKeyCipher.decrypt(encrypted, "passphrase-master-diversa-lunga"));
    }

    @Test
    void encryptWithoutMasterKeyFailsClosed() {
        assertThrows(IllegalStateException.class, () -> AiKeyCipher.encrypt(FAKE_KEY, ""));
        assertNull(AiKeyCipher.decrypt("qualsiasi", ""));
    }

    @Test
    void presetEndpointIsLocked() {
        assertEquals("https://openrouter.ai/api/v1",
                AiProviders.validateEndpoint("openrouter", "https://openrouter.ai/api/v1/"));
        assertEquals("https://openrouter.ai/api/v1",
                AiProviders.validateEndpoint("openrouter",
                        "https://openrouter.ai/api/v1/chat/completions"));
        assertThrows(IllegalArgumentException.class, () ->
                AiProviders.validateEndpoint("openrouter", "https://evil.example/v1"));
        assertThrows(IllegalArgumentException.class, () ->
                AiProviders.validateEndpoint("sconosciuto", "https://api.openai.com/v1"));
    }

    @Test
    void customEndpointAntiSsrf() {
        assertThrows(IllegalArgumentException.class, () ->
                AiProviders.validateEndpoint("custom", "http://api.example.com/v1"));
        assertThrows(IllegalArgumentException.class, () ->
                AiProviders.validateEndpoint("custom", "https://169.254.169.254/latest"));
        assertThrows(IllegalArgumentException.class, () ->
                AiProviders.validateEndpoint("custom", "https://10.0.0.5/v1"));
        assertThrows(IllegalArgumentException.class, () ->
                AiProviders.validateEndpoint("custom", "https://127.0.0.1/v1"));
        assertThrows(IllegalArgumentException.class, () ->
                AiProviders.validateEndpoint("custom", "https://user:pass@api.example.com/v1"));
        assertThrows(IllegalArgumentException.class, () ->
                AiProviders.validateEndpoint("custom", "https://localhost/v1"));
    }

    @Test
    void ollamaOnlyLoopback() {
        assertEquals("http://localhost:11434/v1",
                AiProviders.validateEndpoint("ollama", "http://localhost:11434/v1"));
        assertThrows(IllegalArgumentException.class, () ->
                AiProviders.validateEndpoint("ollama", "http://192.168.1.10:11434/v1"));
    }

    @Test
    void saveEncryptsKeyAndStatusDataNeverContainsIt() {
        AiConfigRepository repo = Mockito.mock(AiConfigRepository.class);
        AiAuditRepository audit = Mockito.mock(AiAuditRepository.class);
        when(repo.findById(1)).thenReturn(Optional.empty());
        AiConfigService service = new AiConfigService(props(), repo, audit);

        service.save(new AiConfigService.SaveCommand(
                "openrouter", "https://openrouter.ai/api/v1", "openai/gpt-4o-mini",
                FAKE_KEY, true));

        ArgumentCaptor<AiConfig> captor = ArgumentCaptor.forClass(AiConfig.class);
        Mockito.verify(repo).save(captor.capture());
        AiConfig saved = captor.getValue();
        assertNotNull(saved.getApiKeyCiphertext());
        assertFalse(saved.getApiKeyCiphertext().contains(FAKE_KEY));
        assertEquals("1234", saved.getApiKeyLast4());
        assertEquals(FAKE_KEY, AiKeyCipher.decrypt(saved.getApiKeyCiphertext(), MASTER));
    }

    @Test
    void envWinsOverDb() {
        AiProviderProperties p = props();
        p.setApiKey("chiave-env-finta-9999");
        p.setEndpoint("https://api.openai.com/v1/chat/completions");
        p.setModel("gpt-4o-mini");
        AiConfigRepository repo = Mockito.mock(AiConfigRepository.class);
        AiConfigService service = new AiConfigService(p, repo,
                Mockito.mock(AiAuditRepository.class));
        AiConfigService.EffectiveConfig effective = service.effective();
        assertEquals("env", effective.source());
        assertEquals("openai", effective.provider());
        assertEquals("https://api.openai.com/v1", effective.endpoint());
        Mockito.verifyNoInteractions(repo);
    }

    @Test
    void candidateDoesNotReuseStoredKeyForDifferentEndpoint() {
        AiConfigRepository repo = Mockito.mock(AiConfigRepository.class);
        AiConfig stored = new AiConfig();
        stored.setId(1);
        stored.setProvider("openrouter");
        stored.setEndpoint("https://openrouter.ai/api/v1");
        stored.setModel("openai/gpt-4o-mini");
        stored.setApiKeyCiphertext(AiKeyCipher.encrypt(FAKE_KEY, MASTER));
        stored.setApiKeyLast4("1234");
        stored.setAggregateOnly(true);
        when(repo.findById(1)).thenReturn(Optional.of(stored));
        AiConfigService service = new AiConfigService(props(), repo,
                Mockito.mock(AiAuditRepository.class));

        AiConfigService.EffectiveConfig other = service.candidate(
                new AiConfigService.SaveCommand("groq", "https://api.groq.com/openai/v1",
                        "llama-3.3-70b-versatile", null, true));
        assertEquals("", other.apiKey());
        assertFalse(other.llmUsable());

        AiConfigService.EffectiveConfig same = service.candidate(
                new AiConfigService.SaveCommand("openrouter", "https://openrouter.ai/api/v1",
                        "openai/gpt-4o-mini", null, true));
        assertEquals(FAKE_KEY, same.apiKey());
    }
}
