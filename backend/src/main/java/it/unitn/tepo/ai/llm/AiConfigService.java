package it.unitn.tepo.ai.llm;

import it.unitn.tepo.application.AiAuditRepository;
import it.unitn.tepo.application.AiProviderConfigRepository;
import it.unitn.tepo.domain.AiAuditEvent;
import it.unitn.tepo.domain.AiProviderConfig;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.Optional;

// Configurazioni AI salvate da UI: una per provider, una sola attiva.
// Risolve la configurazione effettiva (env > attiva salvata > nessuna) a ogni
// uso, così salvataggio e cambio provider valgono senza riavvio. La chiave in
// chiaro esiste solo in memoria lato server e non esce mai verso le API:
// fuori vanno solo stato e ultime 4 cifre.
@Service
public class AiConfigService {

    private static final Logger log = LoggerFactory.getLogger(AiConfigService.class);
    private static final int AUDIT_DETAIL_MAX = 8000;

    private final AiProviderProperties props;
    private final AiProviderConfigRepository configRepo;
    private final AiAuditRepository auditRepo;

    public AiConfigService(AiProviderProperties props,
                           AiProviderConfigRepository configRepo,
                           AiAuditRepository auditRepo) {
        this.props = props;
        this.configRepo = configRepo;
        this.auditRepo = auditRepo;
    }

    public record EffectiveConfig(
            String provider,
            String endpoint,
            String model,
            String apiKey,
            String source,
            boolean aggregateOnly,
            boolean keyConfigured,
            String keyLast4
    ) {
        public boolean llmUsable() {
            if (endpoint == null || endpoint.isBlank() || model == null || model.isBlank()) {
                return false;
            }
            // Ollama e personalizzato locale possono non avere chiave; i preset cloud la richiedono.
            AiProviders.Preset preset = AiProviders.PRESETS.get(provider);
            if (preset != null && preset.keyRequired()) {
                return apiKey != null && !apiKey.isBlank();
            }
            return true;
        }
    }

    // apiKey: null = invariata, "" = rimozione, valore = nuova chiave.
    // activate: rende questa configurazione quella attiva dopo il salvataggio.
    public record SaveCommand(String provider, String endpoint, String model,
                              String apiKey, Boolean aggregateOnly, boolean activate) {
        public SaveCommand(String provider, String endpoint, String model,
                           String apiKey, Boolean aggregateOnly) {
            this(provider, endpoint, model, apiKey, aggregateOnly, true);
        }
    }

    // Vista pubblica di una configurazione salvata: mai la chiave.
    public record SavedConfig(
            String provider,
            String endpoint,
            String model,
            boolean keyConfigured,
            String keyLast4,
            boolean aggregateOnly,
            boolean active,
            Instant updatedAt
    ) {}

    public EffectiveConfig effective() {
        if (props.isEnvConfigured()) {
            String provider = inferProvider(props.getProvider(), props.getEndpoint());
            String key = props.getApiKey() == null ? "" : props.getApiKey().trim();
            return new EffectiveConfig(provider, AiProviders.normalizeBase(props.getEndpoint()),
                    props.getModel(), key, "env", props.isAggregateOnly(),
                    !key.isBlank(), last4(key));
        }
        Optional<AiProviderConfig> active = configRepo.findByActiveTrue();
        if (active.isPresent()) {
            return toEffective(active.get());
        }
        return new EffectiveConfig(null, null, null, "", "none", true, false, null);
    }

    public List<SavedConfig> savedConfigs() {
        return configRepo.findAllByOrderByProviderAsc().stream()
                .map(c -> new SavedConfig(c.getProvider(), c.getEndpoint(), c.getModel(),
                        c.getApiKeyCiphertext() != null && !c.getApiKeyCiphertext().isBlank(),
                        c.getApiKeyLast4(), c.isAggregateOnly(), c.isActive(),
                        c.getUpdatedAt()))
                .toList();
    }

    @Transactional
    public EffectiveConfig save(SaveCommand cmd) {
        AiProviders.Preset preset = AiProviders.preset(cmd.provider());
        String endpoint = AiProviders.validateEndpoint(preset.id(), cmd.endpoint());
        String model = cmd.model() == null ? "" : cmd.model().trim();
        if (model.isBlank() || model.length() > 256) {
            throw new IllegalArgumentException("Modello AI mancante o troppo lungo");
        }
        AiProviderConfig config = configRepo.findById(preset.id())
                .orElseGet(AiProviderConfig::new);
        boolean wasActive = config.isActive();
        config.setProvider(preset.id());
        config.setEndpoint(endpoint);
        config.setModel(model);
        config.setAggregateOnly(cmd.aggregateOnly() == null || cmd.aggregateOnly());
        String keyChange = applyKey(config, cmd.apiKey());
        config.setUpdatedAt(Instant.now());
        if (cmd.activate() || wasActive || configRepo.findByActiveTrue().isEmpty()) {
            deactivateOthers(preset.id());
            config.setActive(true);
        }
        configRepo.save(config);
        audit("CONFIG_SAVED", "admin", preset.id(), model,
                "endpoint=" + endpoint + " chiave=" + keyChange
                        + " soloAggregati=" + config.isAggregateOnly()
                        + " attiva=" + config.isActive());
        log.info("Configurazione AI salvata: provider={} modello={} chiave={} attiva={}",
                preset.id(), model, keyChange, config.isActive());
        return effective();
    }

    // Cambio provider con una azione: la configurazione deve già essere salvata.
    @Transactional
    public EffectiveConfig activate(String provider) {
        AiProviders.Preset preset = AiProviders.preset(provider);
        AiProviderConfig config = configRepo.findById(preset.id())
                .orElseThrow(() -> new NoSuchElementException(
                        "Nessuna configurazione salvata per questo provider: salvala prima."));
        deactivateOthers(preset.id());
        config.setActive(true);
        config.setUpdatedAt(Instant.now());
        configRepo.save(config);
        audit("CONFIG_ACTIVATED", "admin", preset.id(), config.getModel(), "attiva=true");
        log.info("Provider AI attivo: {}", preset.id());
        return effective();
    }

    // Rimozione di una singola configurazione; se era attiva, nessuna attiva
    // resta e l'assistente torna alle regole locali.
    @Transactional
    public EffectiveConfig remove(String provider) {
        AiProviders.Preset preset = AiProviders.preset(provider);
        AiProviderConfig config = configRepo.findById(preset.id())
                .orElseThrow(() -> new NoSuchElementException(
                        "Nessuna configurazione salvata per questo provider."));
        boolean wasActive = config.isActive();
        configRepo.delete(config);
        audit("CONFIG_REMOVED", "admin", preset.id(), config.getModel(),
                "eraAttiva=" + wasActive);
        log.info("Configurazione AI rimossa: provider={} eraAttiva={}", preset.id(), wasActive);
        return effective();
    }

    // Configurazione candidata per il test di connessione, senza salvare nulla.
    // Senza chiave nel form si riusa quella salvata per lo stesso provider solo
    // se l'endpoint coincide: mai inviare una chiave salvata a un endpoint diverso.
    public EffectiveConfig candidate(SaveCommand cmd) {
        if (cmd == null || cmd.provider() == null || cmd.provider().isBlank()) {
            return effective();
        }
        AiProviders.Preset preset = AiProviders.preset(cmd.provider());
        String endpoint = AiProviders.validateEndpoint(preset.id(), cmd.endpoint());
        String model = cmd.model() == null ? "" : cmd.model().trim();
        if (model.isBlank()) {
            throw new IllegalArgumentException("Modello AI mancante");
        }
        String key = cmd.apiKey() == null ? "" : cmd.apiKey().trim();
        if (key.isBlank()) {
            Optional<AiProviderConfig> stored = configRepo.findById(preset.id());
            if (stored.isPresent() && endpoint.equals(stored.get().getEndpoint())) {
                String decrypted = AiKeyCipher.decrypt(
                        stored.get().getApiKeyCiphertext(), props.getMasterKey());
                key = decrypted == null ? "" : decrypted;
            }
        }
        return new EffectiveConfig(preset.id(), endpoint, model, key, "candidate",
                cmd.aggregateOnly() == null || cmd.aggregateOnly(),
                !key.isBlank(), last4(key));
    }

    public void audit(String eventType, String actor, String provider, String model, String detail) {
        try {
            String safe = detail == null ? null
                    : detail.substring(0, Math.min(detail.length(), AUDIT_DETAIL_MAX));
            auditRepo.save(new AiAuditEvent(eventType, actor, provider, model, safe));
        } catch (RuntimeException ex) {
            log.warn("Audit AI non registrato: {}", ex.getClass().getSimpleName());
        }
    }

    public boolean masterKeyConfigured() {
        return AiKeyCipher.masterKeyConfigured(props.getMasterKey());
    }

    static String last4(String key) {
        if (key == null || key.length() < 4) return null;
        return key.substring(key.length() - 4);
    }

    private EffectiveConfig toEffective(AiProviderConfig config) {
        String key = AiKeyCipher.decrypt(config.getApiKeyCiphertext(), props.getMasterKey());
        boolean keyConfigured = config.getApiKeyCiphertext() != null
                && !config.getApiKeyCiphertext().isBlank();
        return new EffectiveConfig(config.getProvider(), config.getEndpoint(), config.getModel(),
                key == null ? "" : key, "db", config.isAggregateOnly(),
                keyConfigured, config.getApiKeyLast4());
    }

    private String applyKey(AiProviderConfig config, String apiKey) {
        if (apiKey == null) return "invariata";
        String key = apiKey.trim();
        if (key.isEmpty()) {
            config.setApiKeyCiphertext(null);
            config.setApiKeyLast4(null);
            return "rimossa";
        }
        if (key.length() > 512) {
            throw new IllegalArgumentException("Chiave API troppo lunga");
        }
        config.setApiKeyCiphertext(AiKeyCipher.encrypt(key, props.getMasterKey()));
        config.setApiKeyLast4(last4(key));
        return "aggiornata";
    }

    private void deactivateOthers(String providerToKeep) {
        for (AiProviderConfig other : configRepo.findAll()) {
            if (other.isActive() && !other.getProvider().equals(providerToKeep)) {
                other.setActive(false);
                configRepo.save(other);
            }
        }
    }

    private static String inferProvider(String declared, String endpoint) {
        if (declared != null && AiProviders.PRESETS.containsKey(declared.trim().toLowerCase())) {
            return declared.trim().toLowerCase();
        }
        String base = AiProviders.normalizeBase(endpoint);
        for (AiProviders.Preset p : AiProviders.PRESETS.values()) {
            if (!p.endpoint().isBlank() && base.equals(p.endpoint())) return p.id();
        }
        return base.contains("localhost") || base.contains("127.0.0.1") ? "ollama" : "custom";
    }
}
