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

// Configurazioni AI salvate da UI: più configurazioni anche per lo stesso
// provider (chiavi diverse coesistono, distinguibili per etichetta/modello/
// ultime 4 cifre), una sola attiva. La deduplica blocca solo la chiave
// identica a una già salvata, tramite impronta HMAC: mai sovrascritture
// silenziose di una chiave esistente.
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

    // id: null = nuova configurazione, valore = modifica di quella esistente.
    // label: etichetta libera per distinguere le configurazioni dello stesso
    // provider; vuota = generata da provider e ultime 4 cifre.
    // apiKey: null = invariata (solo in modifica), "" = rimozione,
    // valore = nuova chiave. activate: rende attiva dopo il salvataggio.
    public record SaveCommand(Long id, String provider, String label, String endpoint,
                              String model, String apiKey, Boolean aggregateOnly,
                              boolean activate) {
        public SaveCommand(String provider, String endpoint, String model,
                           String apiKey, Boolean aggregateOnly, boolean activate) {
            this(null, provider, null, endpoint, model, apiKey, aggregateOnly, activate);
        }

        public SaveCommand(String provider, String endpoint, String model,
                           String apiKey, Boolean aggregateOnly) {
            this(null, provider, null, endpoint, model, apiKey, aggregateOnly, true);
        }
    }

    // Vista pubblica di una configurazione salvata: mai la chiave.
    public record SavedConfig(
            Long id,
            String provider,
            String label,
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
        return configRepo.findAllByOrderByProviderAscLabelAscIdAsc().stream()
                .map(c -> new SavedConfig(c.getId(), c.getProvider(), displayLabel(c),
                        c.getEndpoint(), c.getModel(),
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
        String label = cmd.label() == null ? "" : cmd.label().trim();
        if (label.length() > 80) {
            throw new IllegalArgumentException("Etichetta troppo lunga (massimo 80 caratteri)");
        }
        AiProviderConfig config;
        if (cmd.id() != null) {
            config = configRepo.findById(cmd.id())
                    .orElseThrow(() -> new NoSuchElementException(
                            "Configurazione AI non trovata: potrebbe essere stata rimossa."));
        } else {
            config = new AiProviderConfig();
        }
        boolean wasActive = config.isActive();
        // Deduplica prima di toccare qualsiasi campo: chiave identica a una
        // già salvata in un'altra configurazione = rifiuto, nessuna
        // duplicazione e nessuna sovrascrittura.
        String newKey = cmd.apiKey() == null ? null : cmd.apiKey().trim();
        if (newKey != null && !newKey.isEmpty()) {
            if (newKey.length() > 512) {
                throw new IllegalArgumentException("Chiave API troppo lunga");
            }
            rejectIfDuplicateKey(newKey, config.getId());
        }
        config.setProvider(preset.id());
        config.setEndpoint(endpoint);
        config.setModel(model);
        config.setAggregateOnly(cmd.aggregateOnly() == null || cmd.aggregateOnly());
        String keyChange = applyKey(config, cmd.apiKey());
        config.setLabel(label.isEmpty() ? defaultLabel(config) : label);
        config.setUpdatedAt(Instant.now());
        if (cmd.activate() || wasActive || configRepo.findByActiveTrue().isEmpty()) {
            deactivateOthers(config.getId());
            config.setActive(true);
        }
        try {
            configRepo.saveAndFlush(config);
        } catch (org.springframework.dao.DataIntegrityViolationException ex) {
            // Corsa tra due salvataggi simultanei della stessa chiave:
            // l'indice unico sull'impronta è l'ultima linea di difesa.
            throw new IllegalArgumentException(
                    "Questa chiave è già salvata in un'altra configurazione: "
                            + "non viene duplicata né sovrascritta.");
        }
        audit("CONFIG_SAVED", "admin", preset.id(), model,
                "etichetta=" + config.getLabel() + " endpoint=" + endpoint
                        + " chiave=" + keyChange
                        + " soloAggregati=" + config.isAggregateOnly()
                        + " attiva=" + config.isActive());
        log.info("Configurazione AI salvata: provider={} etichetta={} modello={} chiave={} attiva={}",
                preset.id(), config.getLabel(), model, keyChange, config.isActive());
        return effective();
    }

    // Cambio configurazione attiva con una azione, senza reinserire la chiave.
    @Transactional
    public EffectiveConfig activate(Long id) {
        AiProviderConfig config = configRepo.findById(id)
                .orElseThrow(() -> new NoSuchElementException(
                        "Nessuna configurazione salvata con questo identificativo: salvala prima."));
        deactivateOthers(config.getId());
        config.setActive(true);
        config.setUpdatedAt(Instant.now());
        configRepo.save(config);
        audit("CONFIG_ACTIVATED", "admin", config.getProvider(), config.getModel(),
                "etichetta=" + displayLabel(config) + " attiva=true");
        log.info("Configurazione AI attiva: provider={} etichetta={}",
                config.getProvider(), displayLabel(config));
        return effective();
    }

    // Rimozione di una singola configurazione; se era attiva, nessuna attiva
    // resta e l'assistente torna alle regole locali. Le altre configurazioni,
    // anche dello stesso provider, non vengono toccate.
    @Transactional
    public EffectiveConfig remove(Long id) {
        AiProviderConfig config = configRepo.findById(id)
                .orElseThrow(() -> new NoSuchElementException(
                        "Nessuna configurazione salvata con questo identificativo."));
        boolean wasActive = config.isActive();
        configRepo.delete(config);
        audit("CONFIG_REMOVED", "admin", config.getProvider(), config.getModel(),
                "etichetta=" + displayLabel(config) + " eraAttiva=" + wasActive);
        log.info("Configurazione AI rimossa: provider={} etichetta={} eraAttiva={}",
                config.getProvider(), displayLabel(config), wasActive);
        return effective();
    }

    // Configurazione candidata per il test di connessione, senza salvare nulla.
    // Senza chiave nel form si riusa quella della configurazione in modifica
    // (id presente) solo se l'endpoint coincide: mai inviare una chiave
    // salvata a un endpoint diverso, né quella di un'altra configurazione.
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
        if (key.isBlank() && cmd.id() != null) {
            Optional<AiProviderConfig> stored = configRepo.findById(cmd.id());
            if (stored.isPresent() && preset.id().equals(stored.get().getProvider())
                    && endpoint.equals(stored.get().getEndpoint())) {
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
            config.setApiKeyFingerprint(null);
            return "rimossa";
        }
        config.setApiKeyCiphertext(AiKeyCipher.encrypt(key, props.getMasterKey()));
        config.setApiKeyLast4(last4(key));
        config.setApiKeyFingerprint(AiKeyCipher.fingerprint(key, props.getMasterKey()));
        return "aggiornata";
    }

    // Rifiuta una chiave identica a una già salvata in un'altra
    // configurazione. Confronto per impronta HMAC; le righe precedenti alla
    // migrazione non hanno impronta (la master key non è nel database):
    // per quelle si confronta lato server il valore decifrato, senza mai
    // restituirlo, e si retrocompila l'impronta per i confronti futuri
    // (persistita quando il salvataggio va a buon fine).
    private void rejectIfDuplicateKey(String key, Long selfId) {
        String fingerprint = AiKeyCipher.fingerprint(key, props.getMasterKey());
        for (AiProviderConfig other : configRepo.findAll()) {
            if (selfId != null && selfId.equals(other.getId())) continue;
            if (other.getApiKeyCiphertext() == null
                    || other.getApiKeyCiphertext().isBlank()) continue;
            boolean same;
            if (other.getApiKeyFingerprint() != null) {
                same = fingerprint != null
                        && constantTimeEquals(fingerprint, other.getApiKeyFingerprint());
            } else {
                String stored = AiKeyCipher.decrypt(
                        other.getApiKeyCiphertext(), props.getMasterKey());
                same = stored != null && constantTimeEquals(key, stored);
                if (stored != null && fingerprint != null) {
                    String storedFingerprint =
                            AiKeyCipher.fingerprint(stored, props.getMasterKey());
                    if (storedFingerprint != null) {
                        other.setApiKeyFingerprint(storedFingerprint);
                        configRepo.save(other);
                    }
                }
            }
            if (same) {
                throw new IllegalArgumentException(
                        "Questa chiave è già salvata nella configurazione \""
                                + displayLabel(other) + "\" (" + other.getProvider()
                                + ", modello " + other.getModel()
                                + ", chiave ••••" + other.getApiKeyLast4()
                                + "): non viene duplicata né sovrascritta. "
                                + "Attiva o modifica quella configurazione, "
                                + "oppure usa una chiave diversa.");
            }
        }
    }

    private static boolean constantTimeEquals(String a, String b) {
        return java.security.MessageDigest.isEqual(
                a.getBytes(java.nio.charset.StandardCharsets.UTF_8),
                b.getBytes(java.nio.charset.StandardCharsets.UTF_8));
    }

    // Etichetta mostrata in elenco: quella scelta, o provider + ultime 4
    // cifre per le configurazioni migrate senza etichetta.
    static String displayLabel(AiProviderConfig config) {
        if (config.getLabel() != null && !config.getLabel().isBlank()) {
            return config.getLabel();
        }
        return defaultLabel(config);
    }

    private static String defaultLabel(AiProviderConfig config) {
        if (config.getApiKeyLast4() != null) {
            return config.getProvider() + " ••••" + config.getApiKeyLast4();
        }
        return config.getProvider() + " · " + config.getModel();
    }

    private void deactivateOthers(Long idToKeep) {
        for (AiProviderConfig other : configRepo.findAll()) {
            if (other.isActive()
                    && (idToKeep == null || !idToKeep.equals(other.getId()))) {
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
