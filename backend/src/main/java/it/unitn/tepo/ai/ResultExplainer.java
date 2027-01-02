package it.unitn.tepo.ai;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import it.unitn.tepo.ai.llm.AiConfigService;
import it.unitn.tepo.ai.llm.AiProviderProperties;
import it.unitn.tepo.ai.llm.LlmClient;
import it.unitn.tepo.ai.llm.LlmClientException;
import it.unitn.tepo.ai.llm.LlmPromptTemplates;
import it.unitn.tepo.ai.llm.LlmResponseParser;
import it.unitn.tepo.application.InterventionOptionRepository;
import it.unitn.tepo.application.OptimizationRunRepository;
import it.unitn.tepo.domain.DataProvenance;
import it.unitn.tepo.domain.InterventionOption;
import it.unitn.tepo.domain.Objective;
import it.unitn.tepo.domain.OptimizationRun;
import it.unitn.tepo.optimization.CandidateOption;
import it.unitn.tepo.optimization.Explanation;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.text.NumberFormat;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

// Spiega un run già calcolato citando solo lo snapshot immutabile salvato con
// il run (candidati, selezionati, esclusi, motivazioni, totali) e i nomi del
// catalogo presente. La spiegazione locale è sempre disponibile; se un
// provider AI è attivo può riformularla, ma la sua risposta viene accettata
// solo se ogni numero citato è presente nello snapshot (o è una soglia
// derivata dichiarata): altrimenti si usa la spiegazione locale, dichiarandolo.
@Service
public class ResultExplainer {

    private static final Logger log = LoggerFactory.getLogger(ResultExplainer.class);
    private static final Pattern NUMBER = Pattern.compile("\\d[\\d.]*(?:,\\d+)?");
    private static final int MAX_LISTED = 12;

    public record ExplanationAnswer(
            String answer,
            ScenarioProposal.ProposalSource source,
            String runId,
            String snapshotId,
            List<String> citedOptionIds,
            List<String> warnings,
            String dataNotice
    ) {}

    private record RawAnswer(String answer, List<String> citedOptionIds) {}

    private final OptimizationRunRepository runRepo;
    private final InterventionOptionRepository optionRepo;
    private final LlmClient client;
    private final LlmResponseParser parser;
    private final AiProviderProperties props;
    private final AiConfigService configService;
    private final ObjectMapper objectMapper;

    @Autowired
    public ResultExplainer(OptimizationRunRepository runRepo,
                           InterventionOptionRepository optionRepo,
                           LlmClient client,
                           LlmResponseParser parser,
                           AiProviderProperties props,
                           AiConfigService configService,
                           ObjectMapper objectMapper) {
        this.runRepo = runRepo;
        this.optionRepo = optionRepo;
        this.client = client;
        this.parser = parser;
        this.props = props;
        this.configService = configService;
        this.objectMapper = objectMapper;
    }

    // Costruttore per test senza Spring: configurazione da sole proprietà.
    ResultExplainer(OptimizationRunRepository runRepo,
                    InterventionOptionRepository optionRepo,
                    LlmClient client,
                    LlmResponseParser parser,
                    AiProviderProperties props,
                    ObjectMapper objectMapper) {
        this(runRepo, optionRepo, client, parser, props, null, objectMapper);
    }

    public ExplanationAnswer explain(String runId, String question) {
        OptimizationRun run = runRepo.findById(runId)
                .orElseThrow(() -> new NoSuchElementException(
                        "Risultato non trovato: esegui prima un'ottimizzazione."));
        String q = question == null ? "" : question.strip();
        Snapshot snapshot = Snapshot.of(run, objectMapper);
        Map<String, InterventionOption> catalog = catalogById();
        String dataNotice = dataNotice(snapshot, catalog);

        String refusal = refusalFor(q);
        if (refusal != null) {
            return new ExplanationAnswer(refusal, ScenarioProposal.ProposalSource.RULE_BASED,
                    run.getRunId(), run.getSnapshotId(), List.of(), List.of(), dataNotice);
        }

        Deterministic deterministic = deterministicAnswer(run, snapshot, catalog, q);
        AiConfigService.EffectiveConfig config = effectiveConfig();
        if (!config.llmUsable()) {
            return answer(deterministic, ScenarioProposal.ProposalSource.RULE_BASED,
                    run, dataNotice, List.of());
        }
        try {
            return llmAnswer(run, snapshot, catalog, q, deterministic, config, dataNotice);
        } catch (RuntimeException ex) {
            log.info("Explain LLM non utilizzabile: {}", ex.getMessage());
            return answer(deterministic,
                    ScenarioProposal.ProposalSource.LLM_FALLBACK_RULE_BASED, run, dataNotice,
                    List.of("Il provider AI non ha dato una risposta utilizzabile: "
                            + "questa spiegazione è calcolata localmente dai dati salvati del risultato."));
        }
    }

    // --- Rifiuti brevi, prima di qualsiasi chiamata al provider ---

    private static String refusalFor(String question) {
        String lower = question.toLowerCase(Locale.ITALIAN);
        if (lower.contains("dati reali") || lower.contains("dati veri")
                || lower.contains("veri dati")) {
            return "Non ho dati reali del Comune: posso spiegare solo il risultato "
                    + "salvato, calcolato sui dati presenti in TEPO.";
        }
        if (lower.contains("garant") || lower.contains("sicuro che risparmi")
                || lower.contains("certezza del risparmio")) {
            return "Non posso garantire un risparmio: i valori del risultato sono "
                    + "stime del modello, da verificare prima di decidere.";
        }
        return null;
    }

    // --- Spiegazione locale deterministica, solo numeri dello snapshot ---

    private record Deterministic(String text, List<String> citedOptionIds) {}

    private Deterministic deterministicAnswer(OptimizationRun run, Snapshot snapshot,
                                              Map<String, InterventionOption> catalog,
                                              String question) {
        String lower = question.toLowerCase(Locale.ITALIAN);
        if ((lower.contains("costi") || lower.contains("prezzi")
                || lower.contains("tariffe"))
                && (lower.contains("30") || lower.contains("aument")
                        || lower.contains("saliss") || lower.contains("salgono"))) {
            return costIncreaseAnswer(run, snapshot, lower);
        }
        if (lower.contains("budget") && (lower.contains("20") || lower.contains("+")
                || lower.contains("-") || lower.contains("più") || lower.contains("meno")
                || lower.contains("aument") || lower.contains("riduc")
                || lower.contains("diminu"))) {
            return budgetChangeAnswer(run, snapshot);
        }
        if (lower.contains("costa di più") || lower.contains("costa di piu")
                || lower.contains("più costoso") || lower.contains("piu costoso")) {
            return mostExpensiveAnswer(snapshot, catalog);
        }
        if (lower.contains("tempo di rientro") || lower.contains("rientro medio")
                || lower.contains("payback")) {
            return paybackAnswer(run, snapshot);
        }
        if (lower.contains("esclus") || lower.contains("scartat") || lower.contains("fuori")
                || ((lower.contains("perché") || lower.contains("perche"))
                        && (lower.contains("non") || lower.contains("esclus")))) {
            return excludedAnswer(run, snapshot, catalog, question);
        }
        return portfolioAnswer(run, snapshot, catalog);
    }

    private Deterministic mostExpensiveAnswer(Snapshot snapshot,
                                              Map<String, InterventionOption> catalog) {
        CandidateOption chosen = snapshot.candidates().stream()
                .filter(c -> snapshot.selected().contains(c.id()))
                .max(java.util.Comparator.comparingLong(CandidateOption::investmentCostCents))
                .orElse(null);
        if (chosen == null) {
            return new Deterministic("Nel risultato selezionato non ci sono interventi "
                    + "selezionati da confrontare.", List.of());
        }
        String text = "L'intervento selezionato più costoso è " + label(chosen.id(), catalog)
                + ": investimento " + eur(chosen.investmentCostCents())
                + ", risparmio energetico stimato " + num(chosen.annualEnergySavingScaled())
                + " kWh/anno, risparmio economico stimato "
                + eur(chosen.annualEconomicSavingCents())
                + "/anno, riduzione CO2 stimata " + num(chosen.annualCo2ReductionScaled())
                + " kg/anno. Numeri salvati nello snapshot del risultato.";
        return new Deterministic(text, List.of(chosen.id()));
    }

    private Deterministic paybackAnswer(OptimizationRun run, Snapshot snapshot) {
        long investment = run.getTotalInvestmentCents();
        long saving = run.getTotalEconomicSavingCents();
        if (saving <= 0) {
            return new Deterministic("Il tempo di rientro non è calcolabile da questo "
                    + "risultato: investimento " + eur(investment)
                    + " e risparmio economico annuo stimato " + eur(saving) + ".",
                    snapshot.selected());
        }
        double years = (double) investment / saving;
        String formatted = String.format(Locale.ITALIAN, "%.1f", years);
        String text = "Tempo di rientro medio stimato: circa " + formatted + " anni. "
                + "Calcolo dai numeri salvati: investimento " + eur(investment)
                + " diviso risparmio economico annuo stimato " + eur(saving)
                + ". È una stima semplice, senza attualizzazione, manutenzione o variazioni "
                + "dei prezzi energetici.";
        return new Deterministic(text, snapshot.selected());
    }

    private Deterministic portfolioAnswer(OptimizationRun run, Snapshot snapshot,
                                          Map<String, InterventionOption> catalog) {
        StringBuilder text = new StringBuilder();
        text.append("Con un budget di ").append(eur(run.getBudgetCents()))
                .append(" e obiettivo ").append(objectiveLabel(run.getObjective()))
                .append(", il calcolo ha selezionato ")
                .append(snapshot.selected().size()).append(" interventi su ")
                .append(snapshot.candidates().size()).append(" candidati, per un investimento di ")
                .append(eur(run.getTotalInvestmentCents())).append(" e un residuo di ")
                .append(eur(run.getRemainingBudgetCents())).append(". ");
        text.append("Stime annue del modello: risparmio energetico ")
                .append(num(run.getTotalEnergySaving())).append(" kWh, risparmio economico ")
                .append(eur(run.getTotalEconomicSavingCents()))
                .append(", riduzione CO2 ").append(num(run.getTotalCo2Reduction()))
                .append(" kg. ");
        if (run.isOptimalityProven()) {
            text.append("È la combinazione migliore trovata e dimostrata dal calcolo "
                    + "con questi dati e vincoli. ");
        } else {
            text.append("Il calcolo non ha dimostrato che sia la combinazione migliore "
                    + "possibile: è la migliore trovata nel tempo disponibile. ");
        }
        List<String> listed = snapshot.selected().stream().limit(MAX_LISTED).toList();
        if (!listed.isEmpty()) {
            text.append("Selezionati: ");
            text.append(listed.stream()
                    .map(id -> costOf(snapshot, id) > 0
                            ? label(id, catalog) + " (" + eur(costOf(snapshot, id)) + ")"
                            : label(id, catalog))
                    .collect(Collectors.joining(", ")));
            if (snapshot.selected().size() > listed.size()) {
                text.append(" e altri ").append(snapshot.selected().size() - listed.size());
            }
            text.append(".");
        }
        return new Deterministic(text.toString(), snapshot.selected());
    }

    private Deterministic excludedAnswer(OptimizationRun run, Snapshot snapshot,
                                         Map<String, InterventionOption> catalog,
                                         String question) {
        String askedId = findAskedOption(snapshot, catalog, question);
        if (askedId != null) {
            if (snapshot.selected().contains(askedId)) {
                return new Deterministic(label(askedId, catalog)
                        + " non è escluso: è tra i selezionati, con costo "
                        + eur(costOf(snapshot, askedId)) + " su un budget di "
                        + eur(run.getBudgetCents()) + ".", List.of(askedId));
            }
            if (!snapshot.candidateIds().contains(askedId)) {
                return new Deterministic(label(askedId, catalog)
                        + " non era tra i candidati di questo calcolo, quindi non è stato "
                        + "né selezionato né escluso dal solver. Per valutarlo va incluso "
                        + "tra i candidati e il calcolo va ripetuto.", List.of(askedId));
            }
            String reason = plainReason(snapshot.reasonByOption().get(askedId));
            return new Deterministic(label(askedId, catalog) + " è rimasto fuori: " + reason
                    + " Il suo costo nello snapshot è " + eur(costOf(snapshot, askedId))
                    + ", con residuo finale di " + eur(run.getRemainingBudgetCents())
                    + " su un budget di " + eur(run.getBudgetCents()) + ".",
                    List.of(askedId));
        }
        if (snapshot.excluded().isEmpty()) {
            return new Deterministic("Nessun candidato è rimasto fuori: tutti i "
                    + snapshot.candidates().size() + " candidati sono stati selezionati, "
                    + "per un investimento di " + eur(run.getTotalInvestmentCents()) + ".",
                    snapshot.selected());
        }
        List<String> listed = snapshot.excluded().stream().limit(3).toList();
        StringBuilder text = new StringBuilder("Sono rimasti fuori ")
                .append(snapshot.excluded().size()).append(" candidati su ")
                .append(snapshot.candidates().size())
                .append(", con residuo finale di ").append(eur(run.getRemainingBudgetCents()))
                .append(" su un budget di ").append(eur(run.getBudgetCents())).append(". ");
        Map<String, Long> reasonCounts = snapshot.excluded().stream()
                .collect(Collectors.groupingBy(
                        id -> plainReason(snapshot.reasonByOption().get(id)),
                        Collectors.counting()));
        text.append("Motivi salvati: ").append(reasonCounts.entrySet().stream()
                .map(e -> e.getValue() + " perché " + e.getKey())
                .collect(Collectors.joining("; "))).append(" ");
        text.append("Esempi: ").append(listed.stream()
                .map(id -> label(id, catalog) + " (" + eur(costOf(snapshot, id)) + "): "
                        + plainReason(snapshot.reasonByOption().get(id)))
                .collect(Collectors.joining(" ")));
        if (snapshot.excluded().size() > listed.size()) {
            text.append(" E altri ").append(snapshot.excluded().size() - listed.size())
                    .append(" esclusi con motivazioni salvate nel risultato.");
        }
        return new Deterministic(text.toString(), snapshot.excluded());
    }

    private Deterministic budgetChangeAnswer(OptimizationRun run, Snapshot snapshot) {
        long budget = run.getBudgetCents();
        long plus = Math.round(budget * 1.2);
        long minus = Math.round(budget * 0.8);
        String text = "Il budget di questo calcolo è " + eur(budget)
                + ", con investimento di " + eur(run.getTotalInvestmentCents())
                + " e residuo di " + eur(run.getRemainingBudgetCents()) + ". "
                + "Con il 20% in più la soglia salirebbe a " + eur(plus)
                + ": potrebbero entrare altri interventi tra i " + snapshot.excluded().size()
                + " esclusi, ma quali entrerebbero lo decide solo un nuovo calcolo. "
                + "Con il 20% in meno la soglia scenderebbe a " + eur(minus)
                + ", sotto l'investimento attuale di " + eur(run.getTotalInvestmentCents())
                + ": alcuni dei " + snapshot.selected().size()
                + " selezionati dovrebbero uscire. "
                + "Queste sono soglie aritmetiche, non nuovi risultati: per la nuova "
                + "selezione serve ricalcolare (analisi di sensibilità o nuova ottimizzazione).";
        return new Deterministic(text, snapshot.selected());
    }

    private Deterministic costIncreaseAnswer(OptimizationRun run, Snapshot snapshot,
                                             String lower) {
        // Prezzi energetici +30%: l'investimento non cambia, cambia la
        // stima di risparmio economico. Diverso dai costi degli interventi.
        if (lower.contains("energetic") || lower.contains("energia")
                || lower.contains("tariffe")) {
            long saving = run.getTotalEconomicSavingCents();
            long increasedSaving = Math.round(saving * 1.3);
            String text = "Se i prezzi energetici salissero del 30%, l'investimento "
                    + "resterebbe " + eur(run.getTotalInvestmentCents())
                    + " dentro il budget di " + eur(run.getBudgetCents())
                    + ": il portafoglio resterebbe valido rispetto al budget. "
                    + "Cambierebbe la stima di risparmio economico annuo, da circa "
                    + eur(saving) + " a circa " + eur(increasedSaving)
                    + " a parità di risparmio energetico di "
                    + num(run.getTotalEnergySaving()) + " kWh. "
                    + "È una stima proporzionale, non un nuovo risultato: con prezzi "
                    + "diversi la combinazione migliore per l'obiettivo economico può "
                    + "cambiare e va ricalcolata. Le stime restano stime, non valori "
                    + "garantiti.";
            return new Deterministic(text, snapshot.selected());
        }
        long increased = Math.round(run.getTotalInvestmentCents() * 1.3);
        long budget = run.getBudgetCents();
        String comparison = increased <= budget
                ? "resterebbe dentro il budget di " + eur(budget)
                        + ", con residuo stimato di " + eur(budget - increased) + "."
                : "supererebbe il budget di " + eur(budget)
                        + " di " + eur(increased - budget) + ".";
        String text = "Se i costi di tutti gli interventi salissero del 30%, la stessa "
                + "selezione di " + snapshot.selected().size() + " interventi costerebbe circa "
                + eur(increased) + " invece di " + eur(run.getTotalInvestmentCents())
                + " e " + comparison + " "
                + "È una stima a parità di selezione, non un nuovo risultato: con costi "
                + "diversi la combinazione migliore può cambiare e va ricalcolata. "
                + "Anche le stime di risparmio (" + eur(run.getTotalEconomicSavingCents())
                + " l'anno) restano stime, non valori garantiti.";
        return new Deterministic(text, snapshot.selected());
    }

    private static String plainReason(String reasonCode) {
        if (reasonCode == null) {
            return "la combinazione scelta dal calcolo ha dato un risultato migliore "
                    + "con lo stesso budget.";
        }
        return switch (reasonCode) {
            case "ESCLUSO_ESPLICITO" -> "era escluso da un vincolo impostato nello scenario.";
            case "ESCLUSO_INCOMPATIBILITA" ->
                    "è incompatibile con un intervento selezionato.";
            case "ESCLUSO_PREREQUISITO" ->
                    "richiede un altro intervento che non è stato selezionato.";
            case "ESCLUSO_BUDGET_TOTALE" -> "il suo costo supera da solo il budget totale.";
            case "ESCLUSO_MAX_NUMBER" ->
                    "è stato raggiunto il numero massimo di interventi impostato.";
            case "ESCLUSO_BUDGET_RESIDUO" ->
                    "non entrava nel budget residuo dopo le altre selezioni.";
            case "SELEZIONATO", "SELEZIONATO_PREREQUISITO" -> "è tra i selezionati.";
            default -> "la combinazione scelta dal calcolo ha dato un risultato migliore "
                    + "con lo stesso budget.";
        };
    }

    // --- Riformulazione LLM validata numero per numero ---

    private ExplanationAnswer llmAnswer(OptimizationRun run, Snapshot snapshot,
                                        Map<String, InterventionOption> catalog, String question,
                                        Deterministic deterministic,
                                        AiConfigService.EffectiveConfig config,
                                        String dataNotice) {
        Map<String, String> maskedToReal = new LinkedHashMap<>();
        String maskedDraft = config.aggregateOnly()
                ? maskIds(deterministic.text(), snapshot, catalog, maskedToReal)
                : deterministic.text();
        String userPrompt = "Domanda dell'operatore:\n<domanda>\n" + question + "\n</domanda>\n\n"
                + "Fatti salvati del risultato (unici numeri citabili, già in forma di bozza):\n"
                + "<fatti>\n" + maskedDraft + "\n</fatti>\n\n"
                + "Rispondi alla domanda riformulando questi fatti in modo chiaro. "
                + (config.aggregateOnly()
                        ? "Gli interventi sono indicati con codici INT-: usa quei codici."
                        : "Usa i codici intervento come compaiono nei fatti.");
        if (configService != null) {
            configService.audit("EXPLAIN", "sistema", config.provider(), config.model(),
                    "run=" + run.getRunId());
        }
        String raw = client.complete(LlmPromptTemplates.EXPLAIN_SYSTEM_PROMPT, userPrompt,
                config, props.getTimeoutSeconds());
        RawAnswer parsed;
        try {
            parsed = parser.parseAs(raw, RawAnswer.class);
        } catch (LlmClientException first) {
            log.info("Explain LLM JSON non valido, retry once: {}", first.getMessage());
            String retryRaw = client.complete(LlmPromptTemplates.EXPLAIN_SYSTEM_PROMPT,
                    userPrompt + "\n\nLa risposta precedente non era JSON valido. "
                            + "Rispondi con il solo oggetto JSON richiesto, senza altro testo.",
                    config, props.getTimeoutSeconds());
            parsed = parser.parseAs(retryRaw, RawAnswer.class);
        }
        String answerText = parsed.answer() == null ? "" : PlainText.clean(parsed.answer());
        String answerLower = answerText.toLowerCase(Locale.ITALIAN);
        if (answerText.isBlank() || PlainText.promisesGuaranteedSaving(answerText)
                || answerLower.contains("non ho visibilità")
                || answerLower.contains("non ho visibilita")
                || answerLower.contains("incolla")
                || answerLower.contains("seleziona prima")
                || answerLower.contains("dimmi lo scenario")) {
            throw new IllegalStateException("risposta provider non accettabile");
        }
        Set<Long> allowed = allowedNumbers(run, snapshot, question);
        for (long cited : numbersIn(answerText)) {
            if (!allowed.contains(cited)) {
                log.info("Explain LLM numero non nello snapshot: {}", cited);
                throw new IllegalStateException("numero non presente nello snapshot");
            }
        }
        List<String> cited = new ArrayList<>();
        if (parsed.citedOptionIds() != null) {
            for (String id : parsed.citedOptionIds()) {
                String real = maskedToReal.getOrDefault(id, id);
                if (snapshot.candidateIds().contains(real) && !cited.contains(real)) {
                    cited.add(real);
                }
            }
        }
        String unmasked = unmaskIds(answerText, maskedToReal, catalog);
        return new ExplanationAnswer(unmasked, ScenarioProposal.ProposalSource.LLM,
                run.getRunId(), run.getSnapshotId(),
                cited.isEmpty() ? deterministic.citedOptionIds() : cited,
                List.of(), dataNotice);
    }

    // Numeri citabili: valori dello snapshot in euro e in centesimi, conteggi,
    // soglie derivate dichiarate (+/-20% budget, +30% costi) e numeri della domanda.
    private Set<Long> allowedNumbers(OptimizationRun run, Snapshot snapshot, String question) {
        Set<Long> allowed = new HashSet<>();
        allowed.add(2L); // CO2
        for (long cents : List.of(run.getBudgetCents(), run.getTotalInvestmentCents(),
                run.getRemainingBudgetCents(), run.getTotalEconomicSavingCents(),
                Math.round(run.getBudgetCents() * 1.2), Math.round(run.getBudgetCents() * 0.8),
                Math.round(run.getTotalInvestmentCents() * 1.3),
                Math.round(run.getTotalEconomicSavingCents() * 1.3),
                Math.abs(Math.round(run.getTotalInvestmentCents() * 1.3) - run.getBudgetCents()))) {
            allowed.add(cents);
            allowed.add(Math.round(cents / 100.0));
        }
        allowed.add(run.getTotalEnergySaving());
        allowed.add(run.getTotalCo2Reduction());
        allowed.add(run.getObjectiveValue());
        allowed.add((long) snapshot.candidates().size());
        allowed.add((long) snapshot.selected().size());
        allowed.add((long) snapshot.excluded().size());
        allowed.add((long) Math.max(0, snapshot.selected().size() - MAX_LISTED));
        allowed.add((long) Math.max(0, snapshot.excluded().size() - MAX_LISTED));
        for (CandidateOption c : snapshot.candidates()) {
            allowed.add(c.investmentCostCents());
            allowed.add(Math.round(c.investmentCostCents() / 100.0));
            allowed.add(c.annualEnergySavingScaled());
            allowed.add(c.annualCo2ReductionScaled());
            allowed.add(c.annualEconomicSavingCents());
            allowed.add(Math.round(c.annualEconomicSavingCents() / 100.0));
            Matcher suffix = Pattern.compile("(\\d+)$").matcher(c.id());
            if (suffix.find()) allowed.add(Long.parseLong(suffix.group(1)));
        }
        allowed.addAll(numbersIn(question));
        allowed.add(20L);
        if (run.getTotalEconomicSavingCents() > 0) {
            allowed.add(Math.round((double) run.getTotalInvestmentCents()
                    / run.getTotalEconomicSavingCents()));
        }
        allowed.add(30L);
        return allowed;
    }

    static List<Long> numbersIn(String text) {
        List<Long> out = new ArrayList<>();
        Matcher matcher = NUMBER.matcher(text == null ? "" : text);
        while (matcher.find()) {
            String token = matcher.group().replace(".", "").replace(",", ".");
            try {
                out.add(Math.round(Double.parseDouble(token)));
            } catch (NumberFormatException ignored) {
                // Token non numerico: ignorato.
            }
        }
        return out;
    }

    // Solo aggregati: via nomi e ID reali, restano codici INT- e numeri.
    private String maskIds(String text, Snapshot snapshot,
                           Map<String, InterventionOption> catalog,
                           Map<String, String> maskedToReal) {
        String out = text;
        int index = 0;
        for (CandidateOption c : snapshot.candidates()) {
            String code = String.format("INT-%03d", ++index);
            maskedToReal.put(code, c.id());
            InterventionOption option = catalog.get(c.id());
            if (option != null && option.getName() != null && !option.getName().isBlank()) {
                out = out.replace(option.getName() + " (" + c.id() + ")", code);
                out = out.replace(option.getName(), code);
            }
            out = out.replace(c.id(), code);
        }
        return out;
    }

    private String unmaskIds(String text, Map<String, String> maskedToReal,
                             Map<String, InterventionOption> catalog) {
        String out = text;
        for (Map.Entry<String, String> entry : maskedToReal.entrySet()) {
            out = out.replace(entry.getKey(), label(entry.getValue(), catalog));
        }
        return out;
    }

    // --- Snapshot e catalogo ---

    private record Snapshot(List<CandidateOption> candidates, List<String> selected,
                            List<String> excluded, Map<String, String> reasonByOption) {
        Set<String> candidateIds() {
            return candidates.stream().map(CandidateOption::id).collect(Collectors.toSet());
        }

        static Snapshot of(OptimizationRun run, ObjectMapper mapper) {
            List<CandidateOption> candidates = read(run.getCandidatesJson(), mapper,
                    new TypeReference<List<CandidateOption>>() {});
            List<String> selected = read(run.getSelectedOptionsJson(), mapper,
                    new TypeReference<List<String>>() {});
            List<String> excluded = read(run.getExcludedOptionsJson(), mapper,
                    new TypeReference<List<String>>() {});
            List<Explanation> explanations = read(run.getExplanationsJson(), mapper,
                    new TypeReference<List<Explanation>>() {});
            Map<String, String> reasons = new HashMap<>();
            explanations.forEach(e -> reasons.put(e.optionId(), e.reasonCode()));
            if (candidates.isEmpty()) {
                // Run precedenti allo snapshot immutabile: candidati = selezionati + esclusi.
                List<CandidateOption> derived = new ArrayList<>();
                selected.forEach(id -> derived.add(new CandidateOption(id, "", "", 0, 0, 0, 0)));
                excluded.forEach(id -> derived.add(new CandidateOption(id, "", "", 0, 0, 0, 0)));
                candidates = derived;
            }
            return new Snapshot(candidates, selected, excluded, reasons);
        }

        private static <T> List<T> read(String json, ObjectMapper mapper,
                                        TypeReference<List<T>> type) {
            if (json == null || json.isBlank()) return List.of();
            try {
                List<T> value = mapper.readValue(json, type);
                return value == null ? List.of() : value;
            } catch (Exception ex) {
                return List.of();
            }
        }
    }

    private Map<String, InterventionOption> catalogById() {
        Map<String, InterventionOption> catalog = new HashMap<>();
        optionRepo.findAll().forEach(o -> catalog.put(o.getId(), o));
        return catalog;
    }

    private String dataNotice(Snapshot snapshot, Map<String, InterventionOption> catalog) {
        boolean synthetic = snapshot.candidates().stream()
                .map(c -> catalog.get(c.id()))
                .anyMatch(o -> o != null && o.getProvenance() == DataProvenance.SYNTHETIC);
        return synthetic
                ? "Dati sintetici da demo: numeri di esempio, non dati reali del Comune. "
                        + "Le stime di risparmio non sono garantite."
                : "Valori salvati con questo risultato: le stime di risparmio non sono "
                        + "garantite e vanno verificate prima di decidere.";
    }

    private String findAskedOption(Snapshot snapshot, Map<String, InterventionOption> catalog,
                                   String question) {
        String lower = question.toLowerCase(Locale.ITALIAN);
        for (CandidateOption c : snapshot.candidates()) {
            if (lower.contains(c.id().toLowerCase(Locale.ITALIAN))) return c.id();
        }
        for (InterventionOption option : catalog.values()) {
            if (option.getName() != null && option.getName().length() >= 4
                    && lower.contains(option.getName().toLowerCase(Locale.ITALIAN))) {
                return option.getId();
            }
        }
        return null;
    }

    private static long costOf(Snapshot snapshot, String optionId) {
        return snapshot.candidates().stream()
                .filter(c -> c.id().equals(optionId))
                .mapToLong(CandidateOption::investmentCostCents)
                .findFirst().orElse(0L);
    }

    private static String label(String optionId, Map<String, InterventionOption> catalog) {
        InterventionOption option = catalog.get(optionId);
        return option != null && option.getName() != null && !option.getName().isBlank()
                ? option.getName() + " (" + optionId + ")"
                : optionId;
    }

    private ExplanationAnswer answer(Deterministic deterministic,
                                     ScenarioProposal.ProposalSource source,
                                     OptimizationRun run, String dataNotice,
                                     List<String> warnings) {
        return new ExplanationAnswer(deterministic.text(), source, run.getRunId(),
                run.getSnapshotId(), deterministic.citedOptionIds(), warnings, dataNotice);
    }

    private AiConfigService.EffectiveConfig effectiveConfig() {
        if (configService != null) return configService.effective();
        String key = props.getApiKey() == null ? "" : props.getApiKey().trim();
        if (!props.isEnvConfigured()) {
            return new AiConfigService.EffectiveConfig(null, null, null, "", "none",
                    props.isAggregateOnly(), false, null);
        }
        return new AiConfigService.EffectiveConfig(
                props.getProvider() == null || props.getProvider().isBlank()
                        ? "custom" : props.getProvider(),
                props.getEndpoint(), props.getModel(), key, "env",
                props.isAggregateOnly(), !key.isBlank(), null);
    }

    static String eur(long cents) {
        return "€ " + num(Math.round(cents / 100.0));
    }

    static String num(long value) {
        return NumberFormat.getIntegerInstance(Locale.ITALIAN).format(value);
    }

    private static String objectiveLabel(Objective objective) {
        if (objective == null) return "non indicato";
        return switch (objective) {
            case ENERGY_SAVING -> "risparmio energetico";
            case ECONOMIC_SAVING -> "risparmio economico";
            case CO2_REDUCTION -> "riduzione della CO2";
        };
    }
}
