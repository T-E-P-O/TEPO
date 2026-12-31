package it.unitn.tepo.ai.llm;

import it.unitn.tepo.application.AiAuditRepository;
import it.unitn.tepo.application.AiConfigRepository;
import it.unitn.tepo.domain.AiAuditEvent;
import it.unitn.tepo.domain.AiConfig;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Optional;

// Risolve la configurazione AI effettiva (env > db > nessuna) a ogni uso,
// cosi un salvataggio da UI vale senza riavvio. La chiave in chiaro esiste
// solo in memoria lato server e non esce mai da questo servizio verso le API.
@Service
public class AiConfigService {

    private static final Logger log = LoggerFactory.getLogger(AiConfigService.class);
    private static final int SINGLETON_ID = 1;
    private static final int AUDIT_DETAIL_MAX = 8000;

    private final AiProviderProperties props;
    private final AiConfigRepository configRepo;
    private final AiAuditRepository auditRepo;

    public AiConfigService(AiProviderProperties props,
                           AiConfigRepository configRepo,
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

    public record SaveCommand(String provider, String endpoint, String model,
                              String apiKey, Boolean aggregateOnly) {}

    public EffectiveConfig effective() {
        if (props.isEnvConfigured()) {
            String provider = inferProvider(props.getProvider(), props.getEndpoint());
            String key = props.getApiKey() == null ? "" : props.getApiKey().trim();
            return new EffectiveConfig(provider, AiProviders.normalizeBase(props.getEndpoint()),
                    props.getModel(), key, "env", props.isAggregateOnly(),
                    !key.isBlank(), last4(key));
        }
        Optional<AiConfig> stored = configRepo.findById(SINGLETON_ID);
        if (stored.isPresent()) {
            AiConfig c = stored.get();
            String key = AiKeyCipher.decrypt(c.getApiKeyCiphertext(), props.getMasterKey());
            boolean keyConfigured = c.getApiKeyCiphertext() != null
                    && !c.getApiKeyCiphertext().isBlank();
            return new EffectiveConfig(c.getProvider(), c.getEndpoint(), c.getModel(),
                    key == null ? "" : key, "db", c.isAggregateOnly(),
                    keyConfigured, c.getApiKeyLast4());
        }
        return new EffectiveConfig(null, null, null, "", "none", true, false, null);
    }

    @Transactional
    public EffectiveConfig save(SaveCommand cmd) {
        AiProviders.Preset preset = AiProviders.preset(cmd.provider());
        String endpoint = AiProviders.validateEndpoint(preset.id(), cmd.endpoint());
        String model = cmd.model() == null ? "" : cmd.model().trim();
        if (model.isBlank() || model.length() > 256) {
            throw new IllegalArgumentException("Modello AI mancante o troppo lungo");
        }
        AiConfig config = configRepo.findById(SINGLETON_ID).orElseGet(AiConfig::new);
        config.setId(SINGLETON_ID);
        config.setProvider(preset.id());
        config.setEndpoint(endpoint);
        config.setModel(model);
        config.setAggregateOnly(cmd.aggregateOnly() == null || cmd.aggregateOnly());
        // apiKey: null = invariata, "" = rimozione, valore = nuova chiave cifrata.
        String keyChange = "invariata";
        if (cmd.apiKey() != null) {
            String key = cmd.apiKey().trim();
            if (key.isEmpty()) {
                config.setApiKeyCiphertext(null);
                config.setApiKeyLast4(null);
                keyChange = "rimossa";
            } else {
                if (key.length() > 512) {
                    throw new IllegalArgumentException("Chiave API troppo lunga");
                }
                config.setApiKeyCiphertext(AiKeyCipher.encrypt(key, props.getMasterKey()));
                config.setApiKeyLast4(last4(key));
                keyChange = "aggiornata";
            }
        }
        config.setUpdatedAt(Instant.now());
        configRepo.save(config);
        audit("CONFIG_SAVED", "admin", preset.id(), model,
                "endpoint=" + endpoint + " chiave=" + keyChange
                        + " soloAggregati=" + config.isAggregateOnly());
        log.info("Configurazione AI salvata: provider={} modello={} chiave={}",
                preset.id(), model, keyChange);
        return effective();
    }

    // Configurazione candidata per il test di connessione, senza salvare nulla.
    // Senza chiave nel form si riusa quella salvata solo se l'endpoint coincide
    // con quello effettivo: mai inviare la chiave salvata a un endpoint diverso.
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
            EffectiveConfig current = effective();
            if (endpoint.equals(current.endpoint())) {
                key = current.apiKey() == null ? "" : current.apiKey();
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
