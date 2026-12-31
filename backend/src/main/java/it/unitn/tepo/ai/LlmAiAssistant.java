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
            return fallback(text, "Nessun provider AI attivo: ho usato le regole locali.",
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
            return fallback(text, "Il provider AI non ha risposto: ho usato le regole locali.",
                    null);
        }

        LlmRawProposal parsed;
        try {
            parsed = parseWithOneRetry(raw, userPrompt, config);
        } catch (LlmClientException ex) {
            log.info("LLM response unparsable: {}", ex.getMessage());
            return fallback(text, "La risposta del provider AI non era utilizzabile: "
                    + "ho usato le regole locali.", null);
        }

        try {
            return mergeWithValidation(parsed, candidates, text, maskedToReal);
        } catch (IllegalArgumentException ex) {
            log.info("LLM proposal invalid: {}", ex.getMessage());
            return fallback(text, "La proposta del provider AI non era valida: "
                    + "ho usato le regole locali.", null);
        }
    }

    // JSON non valido: un secondo tentativo chiedendo solo JSON, poi ripiego.
    private LlmRawProposal parseWithOneRetry(String raw, String userPrompt,
                                             AiConfigService.EffectiveConfig config) {
        try {
            return parser.parse(raw);
        } catch (LlmClientException first) {
            log.info("LLM response unparsable, retry once: {}", first.getMessage());
            String retryRaw = client.complete(LlmPromptTemplates.SYSTEM_PROMPT,
                    userPrompt + "\n\nLa risposta precedente non era JSON valido. "
                            + "Rispondi con il solo oggetto JSON richiesto, senza altro testo.",
                    config, props.getTimeoutSeconds());
            return parser.parse(retryRaw);
        }
    }

    private ScenarioProposal mergeWithValidation(LlmRawProposal parsed,
                                                 List<CandidateOption> candidates,
                                                 String originalText,
                                                 Map<String, String> maskedToReal) {
        List<String> warnings = new ArrayList<>(PlainText.cleanAll(parsed.warnings()));
        List<String> missing = new ArrayList<>(PlainText.cleanAll(parsed.missingInformation())
                .stream()
                .filter(m -> !m.equalsIgnoreCase("budget") && !m.equalsIgnoreCase("obiettivo"))
                .toList());

        // 1) Obiettivo: riconosciuto oppure mancante, mai un default presentato come scelta.
        Objective objective = parser.parseObjective(parsed.objective());
        if (objective == null) {
            addMissing(missing, "Obiettivo: risparmio energetico, risparmio economico "
                    + "o riduzione della CO2?");
        }

        // 2) Budget: positivo se specificato, altrimenti mancante da chiedere.
        Long budget = parsed.budgetCents();
        if (budget == null) {
            addMissing(missing, "Budget: quanto vuoi spendere al massimo?");
        } else if (budget <= 0) {
            throw new IllegalArgumentException("budget non positivo");
        }

        // 3) maxNumber opzionale e positivo; non è in ScenarioProposal, ma va negli avvisi.
        if (parsed.maxNumber() != null) {
            if (parsed.maxNumber() <= 0) {
                warnings.add("Numero massimo di interventi non valido: ignorato.");
            } else {
                warnings.add("Numero massimo di interventi indicato (" + parsed.maxNumber()
                        + "): non viene applicato da solo, impostalo tu nello scenario.");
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
            warnings.add(dropped + " interventi da escludere non erano nel catalogo "
                    + "e sono stati ignorati.");
        }
        if (!excluded.isEmpty()) {
            warnings.add("Interventi che il provider propone di escludere: " + excluded
                    + ". Verifica prima di applicare.");
        }

        // 5) Lista candidati finale: tutti gli ID del catalogo, meno gli esclusi validi.
        List<String> candidateIds = new ArrayList<>();
        for (CandidateOption c : candidates) {
            if (!excluded.contains(c.id())) candidateIds.add(c.id());
        }

        String explanation = parsed.reasoning() == null || parsed.reasoning().isBlank()
                ? "Proposta del provider AI: controlla i parametri prima di applicare."
                : PlainText.clean(parsed.reasoning());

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

    private static void addMissing(List<String> missing, String question) {
        String prefix = question.substring(0, question.indexOf(':')).toLowerCase() + ":";
        boolean alreadyAsked = missing.stream()
                .anyMatch(m -> m.toLowerCase().startsWith(prefix));
        if (!alreadyAsked) missing.add(question);
    }

    private ScenarioProposal fallback(String text, String reason, Throwable cause) {
        ScenarioProposal base = ruleBased.propose(text);
        List<String> warnings = new ArrayList<>(base.warnings());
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