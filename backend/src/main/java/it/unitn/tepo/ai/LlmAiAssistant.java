package it.unitn.tepo.ai;

import it.unitn.tepo.ai.llm.*;
import it.unitn.tepo.application.BuildingRepository;
import it.unitn.tepo.application.InterventionOptionRepository;
import it.unitn.tepo.domain.Objective;
import it.unitn.tepo.optimization.CandidateOption;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Primary;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.HashMap;

// Assistente LLM: in errore torna alle regole locali; propone, non modifica mai i dati.
@Service
@Primary
public class LlmAiAssistant implements AiAssistant {

    private static final Logger log = LoggerFactory.getLogger(LlmAiAssistant.class);

    private final AiProviderProperties props;
    private final LlmClient client;
    private final LlmResponseParser parser;
    private final RuleBasedAiAssistant ruleBased;
    private final InterventionOptionRepository optionRepo;
    private final AiConfigService configService;
    private final BuildingRepository buildingRepo;

    @Autowired
    public LlmAiAssistant(AiProviderProperties props,
                          LlmClient client,
                          LlmResponseParser parser,
                          RuleBasedAiAssistant ruleBased,
                          InterventionOptionRepository optionRepo,
                          AiConfigService configService,
                          BuildingRepository buildingRepo) {
        this.props = props;
        this.client = client;
        this.parser = parser;
        this.ruleBased = ruleBased;
        this.optionRepo = optionRepo;
        this.configService = configService;
        this.buildingRepo = buildingRepo;
    }

    // Costruttore per test unitari senza db: configurazione da sole proprieta.
    LlmAiAssistant(AiProviderProperties props, LlmClient client, LlmResponseParser parser,
                   RuleBasedAiAssistant ruleBased, InterventionOptionRepository optionRepo) {
        this(props, client, parser, ruleBased, optionRepo, null, null);
    }

    @Override
    public ScenarioProposal propose(String naturalLanguageRequest) {
        String text = naturalLanguageRequest == null ? "" : naturalLanguageRequest.strip();

        if (text.isEmpty()) {
            return ruleBased.propose(text);
        }
        if (text.length() > props.getMaxInputLength()) {
            text = text.substring(0, props.getMaxInputLength());
            log.info("Richiesta AI troncata a {} caratteri", props.getMaxInputLength());
        }

        AiConfigService.EffectiveConfig config = configService != null
                ? configService.effective() : envOnlyConfig();
        if (!config.llmUsable()) {
            return fallback(text, "Provider LLM non configurato: uso assistente locale deterministico.",
                    null);
        }

        List<CandidateOption> candidates = snapshotCandidates();
        Map<String, String> maskedToReal = new HashMap<>();
        String userPrompt = buildPrompt(text, candidates, config, maskedToReal);
        if (configService != null) {
            configService.audit("PROPOSE", "sistema", config.provider(), config.model(), userPrompt);
        }

        String raw;
        try {
            raw = client.complete(LlmPromptTemplates.SYSTEM_PROMPT, userPrompt,
                    config, props.getTimeoutSeconds());
        } catch (LlmClientException ex) {
            log.info("LLM call failed: kind={} msg={}", ex.getKind(), ex.getMessage());
            return fallback(text, "Errore dal provider LLM (" + ex.getKind() + "): "
                    + ex.getMessage() + ". Uso assistente locale.", null);
        }

        LlmRawProposal parsed;
        try {
            parsed = parser.parse(raw);
        } catch (LlmClientException ex) {
            log.info("LLM response unparsable: {}", ex.getMessage());
            return fallback(text, "Risposta LLM non interpretabile: " + ex.getMessage()
                    + ". Uso assistente locale.", null);
        }

        try {
            return mergeWithValidation(parsed, candidates, text, maskedToReal);
        } catch (IllegalArgumentException ex) {
            log.info("LLM proposal invalid: {}", ex.getMessage());
            return fallback(text, "Proposta LLM non valida: " + ex.getMessage()
                    + ". Uso assistente locale.", null);
        }
    }

    private ScenarioProposal mergeWithValidation(LlmRawProposal parsed,
                                                 List<CandidateOption> candidates,
                                                 String originalText,
                                                 Map<String, String> maskedToReal) {
        List<String> warnings = new ArrayList<>(safe(parsed.warnings()));
        List<String> missing = new ArrayList<>(safe(parsed.missingInformation()));

        // 1) Obiettivo: stringa nota o null.
        Objective objective = parser.parseObjective(parsed.objective());
        if (objective == null) {
            warnings.add("Obiettivo non riconosciuto nella risposta LLM: uso il valore di default ENERGY_SAVING.");
            objective = Objective.ENERGY_SAVING;
        }

        // 2) Budget: deve essere > 0 se specificato.
        long budget;
        if (parsed.budgetCents() == null) {
            budget = 500_000_00L;
            missing.add("budgetCents");
            warnings.add("Budget non specificato: uso il default 500000 EUR (50000000 cent).");
        } else if (parsed.budgetCents() <= 0) {
            throw new IllegalArgumentException("budgetCents non positivo: " + parsed.budgetCents());
        } else {
            budget = parsed.budgetCents();
        }

        // 3) maxNumber opzionale e positivo; non è in ScenarioProposal, ma va negli avvisi.
        if (parsed.maxNumber() != null) {
            if (parsed.maxNumber() <= 0) {
                warnings.add("maxNumber non positivo: ignorato.");
            } else {
                warnings.add("maxNumber = " + parsed.maxNumber()
                        + " rilevato ma non ancora applicato automaticamente; verifica manualmente.");
            }
        }

        // 4) excludedOptionIds: filtra solo ID presenti nel catalogo.
        Set<String> validIds = new HashSet<>();
        for (CandidateOption c : candidates) validIds.add(c.id());
        List<String> translated = safe(parsed.excludedOptionIds()).stream()
                .map(id -> maskedToReal.getOrDefault(id, id)).toList();
        List<String> excluded = parser.filterValidIds(translated, validIds);
        int dropped = (parsed.excludedOptionIds() == null ? 0
                : parsed.excludedOptionIds().size()) - excluded.size();
        if (dropped > 0) {
            warnings.add(dropped + " ID di esclusione non presenti nel catalogo sono stati ignorati.");
        }
        if (!excluded.isEmpty()) {
            warnings.add("Esclusioni proposte dall'LLM: " + excluded
                    + ". Verifica prima di applicare.");
        }

        // 5) Lista candidati finale: tutti gli ID del catalogo, meno gli esclusi validi.
        List<String> candidateIds = new ArrayList<>();
        for (CandidateOption c : candidates) {
            if (!excluded.contains(c.id())) candidateIds.add(c.id());
        }

        String explanation = parsed.reasoning() == null || parsed.reasoning().isBlank()
                ? "Proposta generata dal provider LLM."
                : parsed.reasoning().strip();

        return new ScenarioProposal(
                budget,
                objective,
                candidateIds,
                explanation,
                ScenarioProposal.ProposalSource.LLM,
                missing,
                warnings,
                true
        );
    }

    private ScenarioProposal fallback(String text, String reason, Throwable cause) {
        ScenarioProposal base = ruleBased.propose(text);
        List<String> warnings = new ArrayList<>();
        warnings.add(reason);
        return new ScenarioProposal(
                base.budgetCents(),
                base.objective(),
                base.candidateOptionIds(),
                base.explanation(),
                ScenarioProposal.ProposalSource.LLM_FALLBACK_RULE_BASED,
                base.missingInformation(),
                warnings,
                true
        );
    }

    private AiConfigService.EffectiveConfig envOnlyConfig() {
        String key = props.getApiKey() == null ? "" : props.getApiKey().trim();
        if (!props.isEnvConfigured()) {
            return new AiConfigService.EffectiveConfig(null, null, null, "", "none",
                    props.isAggregateOnly(), false, null);
        }
        return new AiConfigService.EffectiveConfig(
                props.getProvider() == null || props.getProvider().isBlank() ? "custom" : props.getProvider(),
                AiProviders.normalizeBase(props.getEndpoint()), props.getModel(), key,
                "env", props.isAggregateOnly(), !key.isBlank(), null);
    }

    // Solo aggregati (default): edifici ED-001, interventi INT-001, fascia di consumo.
    // La mappatura resta lato server e le esclusioni tornano agli ID reali.
    private String buildPrompt(String text, List<CandidateOption> candidates,
                               AiConfigService.EffectiveConfig config,
                               Map<String, String> maskedToReal) {
        if (!config.aggregateOnly()) {
            return LlmPromptTemplates.userPrompt(text, candidates);
        }
        Map<String, String> buildingCodes = new TreeMap<>();
        Map<String, String> optionCodes = new HashMap<>();
        int ed = 0;
        for (CandidateOption c : candidates) {
            if (!buildingCodes.containsKey(c.buildingId())) {
                buildingCodes.put(c.buildingId(), String.format("ED-%03d", ++ed));
            }
        }
        int in = 0;
        for (CandidateOption c : candidates) {
            String code = String.format("INT-%03d", ++in);
            optionCodes.put(c.id(), code);
            maskedToReal.put(code, c.id());
        }
        Map<String, String> bands = new HashMap<>();
        if (buildingRepo != null) {
            buildingRepo.findAll().forEach(b -> bands.put(b.getId(), consumptionBand(
                    b.getAnnualEnergyConsumptionKwh())));
        }
        return LlmPromptTemplates.maskedUserPrompt(text, candidates, buildingCodes, optionCodes, bands);
    }

    static String consumptionBand(Double kwh) {
        if (kwh == null) return "n/d";
        if (kwh < 50_000) return "sotto 50 MWh/anno";
        if (kwh < 150_000) return "50-150 MWh/anno";
        if (kwh < 400_000) return "150-400 MWh/anno";
        return "oltre 400 MWh/anno";
    }

    private List<CandidateOption> snapshotCandidates() {
        List<CandidateOption> list = new ArrayList<>();
        optionRepo.findAll().forEach(o -> list.add(new CandidateOption(
                o.getId(),
                o.getBuildingId(),
                o.getInterventionTypeId(),
                o.getInvestmentCostCents(),
                o.getAnnualEnergySavingScaled(),
                o.getAnnualEconomicSavingCents(),
                o.getAnnualCo2ReductionScaled()
        )));
        return list;
    }

    private static <T> List<T> safe(List<T> l) {
        return l == null ? List.of() : l;
    }
}