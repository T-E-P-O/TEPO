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
    // Gli id vengono assegnati come farebbe il database (identità crescente).
    private AiProviderConfigRepository inMemoryRepo() {
        java.util.Map<Long, AiProviderConfig> store = new java.util.LinkedHashMap<>();
        java.util.concurrent.atomic.AtomicLong sequence =
                new java.util.concurrent.atomic.AtomicLong(1);
        AiProviderConfigRepository repo = Mockito.mock(AiProviderConfigRepository.class);
        when(repo.findById(Mockito.anyLong())).thenAnswer(inv ->
                Optional.ofNullable(store.get(inv.getArgument(0, Long.class))));
        when(repo.findByActiveTrue()).thenAnswer(inv -> store.values().stream()
                .filter(AiProviderConfig::isActive).findFirst());
        when(repo.findAll()).thenAnswer(inv -> new java.util.ArrayList<>(store.values()));
        when(repo.findAllByOrderByProviderAscLabelAscIdAsc()).thenAnswer(inv ->
                store.values().stream()
                        .sorted(java.util.Comparator
                                .comparing(AiProviderConfig::getProvider)
                                .thenComparing(c -> c.getLabel() == null ? "" : c.getLabel())
                                .thenComparing(AiProviderConfig::getId))
                        .toList());
        java.util.function.Function<AiProviderConfig, AiProviderConfig> persist = config -> {
            if (config.getId() == null) config.setId(sequence.getAndIncrement());
            store.put(config.getId(), config);
            return config;
        };
        when(repo.save(Mockito.any(AiProviderConfig.class))).thenAnswer(inv ->
                persist.apply(inv.getArgument(0, AiProviderConfig.class)));
        when(repo.saveAndFlush(Mockito.any(AiProviderConfig.class))).thenAnswer(inv ->
                persist.apply(inv.getArgument(0, AiProviderConfig.class)));
        Mockito.doAnswer(inv -> store.remove(
                inv.getArgument(0, AiProviderConfig.class).getId()))
                .when(repo).delete(Mockito.any(AiProviderConfig.class));
        return repo;
    }

    private Long idOf(AiConfigService service, String label) {
        return service.savedConfigs().stream()
                .filter(c -> c.label().equals(label))
                .findFirst().orElseThrow().id();
    }

    @Test
    void saveEncryptsKeyAndStatusDataNeverContainsIt() {
        AiProviderConfigRepository repo = inMemoryRepo();
        AiConfigService service = new AiConfigService(props(), repo,
                Mockito.mock(AiAuditRepository.class));

        service.save(new AiConfigService.SaveCommand(
                "openrouter", "https://openrouter.ai/api/v1", "openai/gpt-4o-mini",
                FAKE_KEY, true));

        AiProviderConfig saved = repo.findAll().get(0);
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
        service.activate(idOf(service, "groq ••••9876"));
        assertEquals("groq", service.effective().provider());
        assertEquals("9876", service.effective().keyLast4());
        assertEquals(1, service.savedConfigs().stream()
                .filter(AiConfigService.SavedConfig::active).count());

        // La chiave dell'altro provider è ancora salvata.
        service.activate(idOf(service, "openrouter ••••1234"));
        assertEquals(FAKE_KEY, service.effective().apiKey());

        // Rimozione singola dell'attivo: torna la modalità locale.
        service.remove(idOf(service, "openrouter ••••1234"));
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

        Long storedId = service.savedConfigs().get(0).id();
        AiConfigService.EffectiveConfig same = service.candidate(
                new AiConfigService.SaveCommand(storedId, "openrouter", null,
                        "https://openrouter.ai/api/v1", "openai/gpt-4o-mini",
                        null, true, true));
        assertEquals(FAKE_KEY, same.apiKey());
    }

    @Test
    void secondKeySameProviderCoexistsDistinguishableSwitchAndRemove() {
        AiProviderConfigRepository repo = inMemoryRepo();
        AiConfigService service = new AiConfigService(props(), repo,
                Mockito.mock(AiAuditRepository.class));

        service.save(new AiConfigService.SaveCommand(null, "openrouter", "Principale",
                "https://openrouter.ai/api/v1", "openai/gpt-4o-mini",
                FAKE_KEY, true, true));
        // Seconda chiave OpenRouter diversa: coesiste, non sovrascrive la prima.
        service.save(new AiConfigService.SaveCommand(null, "openrouter", "Riserva",
                "https://openrouter.ai/api/v1", "anthropic/claude-3.5-sonnet",
                "chiave-finta-riserva-5678", true, false));

        assertEquals(2, service.savedConfigs().size());
        assertEquals(FAKE_KEY, service.effective().apiKey());
        assertEquals("1234", service.effective().keyLast4());
        var labels = service.savedConfigs().stream()
                .map(c -> c.label() + "|" + c.model() + "|" + c.keyLast4()).toList();
        assertTrue(labels.contains("Principale|openai/gpt-4o-mini|1234"));
        assertTrue(labels.contains("Riserva|anthropic/claude-3.5-sonnet|5678"));
        assertFalse(service.savedConfigs().toString().contains("chiave-finta"));

        // Cambio attivo sulla seconda, poi rimozione singola della prima.
        service.activate(idOf(service, "Riserva"));
        assertEquals("chiave-finta-riserva-5678", service.effective().apiKey());
        assertEquals(1, service.savedConfigs().stream()
                .filter(AiConfigService.SavedConfig::active).count());
        service.remove(idOf(service, "Principale"));
        assertEquals(1, service.savedConfigs().size());
        assertEquals("Riserva", service.savedConfigs().get(0).label());
        assertEquals("5678", service.effective().keyLast4());
    }

    @Test
    void identicalKeyRejectedWithoutDuplicationOrOverwrite() {
        AiProviderConfigRepository repo = inMemoryRepo();
        AiConfigService service = new AiConfigService(props(), repo,
                Mockito.mock(AiAuditRepository.class));
        service.save(new AiConfigService.SaveCommand(null, "openrouter", "Principale",
                "https://openrouter.ai/api/v1", "openai/gpt-4o-mini",
                FAKE_KEY, true, true));

        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class, () ->
                service.save(new AiConfigService.SaveCommand(null, "openrouter", "Copia",
                        "https://openrouter.ai/api/v1", "anthropic/claude-3.5-sonnet",
                        FAKE_KEY, true, true)));
        assertTrue(ex.getMessage().contains("già salvata"));
        assertTrue(ex.getMessage().contains("Principale"));
        assertTrue(ex.getMessage().contains("••••1234"));
        assertFalse(ex.getMessage().contains(FAKE_KEY));
        // Nessuna duplicazione, nessuna sovrascrittura: modello e chiave intatti.
        assertEquals(1, service.savedConfigs().size());
        assertEquals("openai/gpt-4o-mini", service.savedConfigs().get(0).model());
        assertEquals(FAKE_KEY, service.effective().apiKey());

        // In modifica della stessa configurazione, reinserire la propria
        // chiave non è un duplicato.
        Long id = idOf(service, "Principale");
        service.save(new AiConfigService.SaveCommand(id, "openrouter", "Principale",
                "https://openrouter.ai/api/v1", "openai/gpt-4o-mini",
                FAKE_KEY, true, true));
        assertEquals(1, service.savedConfigs().size());
    }

    @Test
    void legacyConfigWithoutFingerprintStillDeduplicatedAndBackfilled() {
        AiProviderConfigRepository repo = inMemoryRepo();
        // Riga come dopo la migrazione V7: chiave cifrata, impronta assente.
        AiProviderConfig legacy = new AiProviderConfig();
        legacy.setProvider("openrouter");
        legacy.setEndpoint("https://openrouter.ai/api/v1");
        legacy.setModel("openai/gpt-4o-mini");
        legacy.setApiKeyCiphertext(AiKeyCipher.encrypt(FAKE_KEY, MASTER));
        legacy.setApiKeyLast4("1234");
        legacy.setAggregateOnly(true);
        legacy.setActive(true);
        legacy.setUpdatedAt(java.time.Instant.now());
        repo.save(legacy);

        AiConfigService service = new AiConfigService(props(), repo,
                Mockito.mock(AiAuditRepository.class));
        assertThrows(IllegalArgumentException.class, () ->
                service.save(new AiConfigService.SaveCommand(null, "openrouter", "Copia",
                        "https://openrouter.ai/api/v1", "openai/gpt-4o-mini",
                        FAKE_KEY, true, false)));
        assertEquals(1, service.savedConfigs().size());
        assertNotNull(legacy.getApiKeyFingerprint(),
                "Impronta retrocompilata al primo confronto");
        assertFalse(legacy.getApiKeyFingerprint().contains(FAKE_KEY));

        // Una chiave diversa dello stesso provider resta sempre possibile.
        service.save(new AiConfigService.SaveCommand(null, "openrouter", "Riserva",
                "https://openrouter.ai/api/v1", "openai/gpt-4o-mini",
                "chiave-finta-riserva-5678", true, false));
        assertEquals(2, service.savedConfigs().size());
    }

    @Test
    void fingerprintIsKeyedAndStable() {
        String fp = AiKeyCipher.fingerprint(FAKE_KEY, MASTER);
        assertNotNull(fp);
        assertEquals(64, fp.length());
        assertEquals(fp, AiKeyCipher.fingerprint(FAKE_KEY, MASTER));
        assertNotEquals(fp, AiKeyCipher.fingerprint("chiave-finta-diversa-0000", MASTER));
        assertNotEquals(fp, AiKeyCipher.fingerprint(FAKE_KEY,
                "passphrase-master-diversa-lunga"));
        assertFalse(fp.contains(FAKE_KEY));
        assertNull(AiKeyCipher.fingerprint(FAKE_KEY, ""));
    }
}
