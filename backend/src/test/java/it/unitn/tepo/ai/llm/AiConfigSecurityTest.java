package it.unitn.tepo.ai.llm;

import it.unitn.tepo.application.AiAuditRepository;
import it.unitn.tepo.application.AiProviderConfigRepository;
import it.unitn.tepo.domain.AiProviderConfig;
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

    // Repository in memoria: comportamento reale di salvataggio/attivazione.
    private AiProviderConfigRepository inMemoryRepo() {
        java.util.Map<String, AiProviderConfig> store = new java.util.LinkedHashMap<>();
        AiProviderConfigRepository repo = Mockito.mock(AiProviderConfigRepository.class);
        when(repo.findById(Mockito.anyString())).thenAnswer(inv ->
                Optional.ofNullable(store.get(inv.getArgument(0, String.class))));
        when(repo.findByActiveTrue()).thenAnswer(inv -> store.values().stream()
                .filter(AiProviderConfig::isActive).findFirst());
        when(repo.findAll()).thenAnswer(inv -> new java.util.ArrayList<>(store.values()));
        when(repo.findAllByOrderByProviderAsc()).thenAnswer(inv -> store.values().stream()
                .sorted(java.util.Comparator.comparing(AiProviderConfig::getProvider))
                .toList());
        when(repo.save(Mockito.any(AiProviderConfig.class))).thenAnswer(inv -> {
            AiProviderConfig config = inv.getArgument(0, AiProviderConfig.class);
            store.put(config.getProvider(), config);
            return config;
        });
        Mockito.doAnswer(inv -> store.remove(
                inv.getArgument(0, AiProviderConfig.class).getProvider()))
                .when(repo).delete(Mockito.any(AiProviderConfig.class));
        return repo;
    }

    @Test
    void saveEncryptsKeyAndStatusDataNeverContainsIt() {
        AiProviderConfigRepository repo = inMemoryRepo();
        AiConfigService service = new AiConfigService(props(), repo,
                Mockito.mock(AiAuditRepository.class));

        service.save(new AiConfigService.SaveCommand(
                "openrouter", "https://openrouter.ai/api/v1", "openai/gpt-4o-mini",
                FAKE_KEY, true));

        AiProviderConfig saved = repo.findById("openrouter").orElseThrow();
        assertNotNull(saved.getApiKeyCiphertext());
        assertFalse(saved.getApiKeyCiphertext().contains(FAKE_KEY));
        assertEquals("1234", saved.getApiKeyLast4());
        assertEquals(FAKE_KEY, AiKeyCipher.decrypt(saved.getApiKeyCiphertext(), MASTER));
        assertTrue(saved.isActive());
        assertFalse(service.savedConfigs().toString().contains(FAKE_KEY));
    }

    @Test
    void multipleProvidersCoexistOneActiveSwitchAndRemove() {
        AiProviderConfigRepository repo = inMemoryRepo();
        AiConfigService service = new AiConfigService(props(), repo,
                Mockito.mock(AiAuditRepository.class));

        service.save(new AiConfigService.SaveCommand(
                "openrouter", "https://openrouter.ai/api/v1", "openai/gpt-4o-mini",
                FAKE_KEY, true, true));
        // Secondo provider salvato senza attivarlo: il primo resta attivo.
        service.save(new AiConfigService.SaveCommand(
                "groq", "https://api.groq.com/openai/v1", "llama-3.3-70b-versatile",
                "chiave-finta-groq-9876", true, false));
        assertEquals(2, service.savedConfigs().size());
        assertEquals("openrouter", service.effective().provider());

        // Cambio con una azione, senza reinserire chiavi.
        service.activate("groq");
        assertEquals("groq", service.effective().provider());
        assertEquals("9876", service.effective().keyLast4());
        assertEquals(1, service.savedConfigs().stream()
                .filter(AiConfigService.SavedConfig::active).count());

        // La chiave dell'altro provider è ancora salvata.
        service.activate("openrouter");
        assertEquals(FAKE_KEY, service.effective().apiKey());

        // Rimozione singola dell'attivo: torna la modalità locale.
        service.remove("openrouter");
        assertEquals(1, service.savedConfigs().size());
        assertNull(service.effective().provider());
        assertFalse(service.effective().llmUsable());
    }

    @Test
    void envWinsOverDb() {
        AiProviderProperties p = props();
        p.setApiKey("chiave-env-finta-9999");
        p.setEndpoint("https://api.openai.com/v1/chat/completions");
        p.setModel("gpt-4o-mini");
        AiProviderConfigRepository repo = Mockito.mock(AiProviderConfigRepository.class);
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
        AiProviderConfigRepository repo = inMemoryRepo();
        AiConfigService service = new AiConfigService(props(), repo,
                Mockito.mock(AiAuditRepository.class));
        service.save(new AiConfigService.SaveCommand(
                "openrouter", "https://openrouter.ai/api/v1", "openai/gpt-4o-mini",
                FAKE_KEY, true));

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
