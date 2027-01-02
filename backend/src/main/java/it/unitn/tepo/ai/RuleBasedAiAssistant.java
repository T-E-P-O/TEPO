package it.unitn.tepo.ai;

import it.unitn.tepo.application.BuildingRepository;
import it.unitn.tepo.application.InterventionOptionRepository;
import it.unitn.tepo.domain.Building;
import it.unitn.tepo.domain.InterventionOption;
import org.springframework.beans.factory.annotation.Autowired;
import it.unitn.tepo.domain.Objective;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

// Assistente locale deterministico: estrae budget e obiettivo senza LLM.
// Ciò che non è scritto nella richiesta resta mancante: nessun default inventato.
@Service
public class RuleBasedAiAssistant implements AiAssistant {

    static final long MAX_BUDGET_CENTS = 10_000_000_000_00L; // 10 miliardi EUR

    // Numero con suffisso di unità ("500.000", "1,5", "80k") e controlli anti-falsi positivi.
    private static final Pattern NUMBER_WITH_UNIT = Pattern.compile(
            "(?<![\\d.,])(\\d{1,3}(?:[.,]\\d{3})+|\\d+(?:[.,]\\d+)?)\\s*"
            + "(k|mila|mille|mln|milione|milioni|m)?(?![\\p{L}])",
            Pattern.CASE_INSENSITIVE);

    // Parole chiave che indicano che un numero vicino è un budget.
    private static final Pattern BUDGET_KEYWORDS = Pattern.compile(
            "budget|spesa|investimento|stanziamento|importo|disponibilit|€|euro|eur",
            Pattern.CASE_INSENSITIVE);

    private final InterventionOptionRepository optionRepo;
    private final BuildingRepository buildingRepo;

    @Autowired
    public RuleBasedAiAssistant(InterventionOptionRepository optionRepo,
                                BuildingRepository buildingRepo) {
        this.optionRepo = optionRepo;
        this.buildingRepo = buildingRepo;
    }

    RuleBasedAiAssistant(InterventionOptionRepository optionRepo) {
        this(optionRepo, null);
    }

    @Override
    public ScenarioProposal propose(String text) {
        String lower = text == null ? "" : text.toLowerCase();

        Objective obj = detectObjective(lower);
        Optional<Long> parsedBudget = extractBudget(text);

        java.util.List<String> missing = new java.util.ArrayList<>();
        if (parsedBudget.isEmpty()) {
            missing.add("Budget: quanto vuoi spendere al massimo?");
        }
        if (obj == null) {
            missing.add("Obiettivo: risparmio energetico, risparmio economico o riduzione della CO2?");
        }

        List<InterventionOption> options = optionRepo.findAll();
        Integer maxNumber = extractMaxNumber(lower);
        List<String> excludeIds = excludeSchoolIds(lower, options);
        List<String> includeIds = new ArrayList<>();
        List<String> warnings = new ArrayList<>();
        String forcedNote = "";
        if (wantsForcedMostExpensive(lower) && !options.isEmpty()) {
            InterventionOption forced = options.stream()
                    .max(Comparator.comparingLong(InterventionOption::getInvestmentCostCents))
                    .orElseThrow();
            includeIds.add(forced.getId());
            excludeIds.remove(forced.getId());
            long cost = forced.getInvestmentCostCents();
            boolean feasibleAlone = parsedBudget.isEmpty() || cost <= parsedBudget.get();
            forcedNote = " Inclusione obbligatoria: " + forced.getName() + " (" + forced.getId()
                    + "), costo " + eur(cost) + (parsedBudget.isPresent()
                    ? (feasibleAlone ? ", entro il budget indicato da solo."
                            : ", superiore al budget indicato: scenario non ammissibile così com'è.")
                    : ", fattibilità da verificare rispetto al budget da indicare.");
            if (!feasibleAlone) {
                warnings.add("L'intervento obbligatorio " + forced.getId()
                        + " supera da solo il budget indicato.");
            }
        }
        List<String> ids = options.stream()
                .map(InterventionOption::getId)
                .filter(id -> !excludeIds.contains(id))
                .toList();
        String constraints = "";
        if (maxNumber != null) {
            constraints += " Massimo " + maxNumber
                    + " interventi: verrà impostato in Scenario solo se premi Applica in Scenario.";
        }
        if (!excludeIds.isEmpty()) {
            constraints += " Escluse le scuole: " + excludeIds.size()
                    + " interventi rimossi dai candidati, restano " + ids.size() + " candidati.";
        }
        String explanation = (missing.isEmpty()
                ? "Ho letto budget e obiettivo dalla tua richiesta. Controllali prima di applicare."
                : "Ho letto solo una parte della richiesta: completa i dati mancanti qui sotto.")
                + constraints + forcedNote;

        return new ScenarioProposal(
                parsedBudget.orElse(null),
                obj,
                ids,
                maxNumber,
                List.copyOf(includeIds),
                List.copyOf(excludeIds),
                explanation,
                ScenarioProposal.ProposalSource.RULE_BASED,
                missing,
                warnings,
                true
        );
    }

    static Integer extractMaxNumber(String lower) {
        Matcher m = Pattern.compile(
                "(?:massimo|max|al massimo)\s+(?:di\s+)?(\\d{1,3})\\s+interventi"
                        + "|(\\d{1,3})\\s+interventi\\s+(?:massimo|al massimo)")
                .matcher(lower);
        if (!m.find()) return null;
        String value = m.group(1) != null ? m.group(1) : m.group(2);
        int parsed = Integer.parseInt(value);
        return parsed > 0 ? parsed : null;
    }

    private List<String> excludeSchoolIds(String lower, List<InterventionOption> options) {
        if (!(lower.contains("escludi") || lower.contains("escludere")
                || lower.contains("senza")) || !lower.contains("scuol")) {
            return new ArrayList<>();
        }
        Map<String, Building> buildings = buildingRepo == null ? Map.of()
                : buildingRepo.findAll().stream()
                        .collect(Collectors.toMap(Building::getId, Function.identity()));
        return options.stream()
                .filter(option -> {
                    Building building = buildings.get(option.getBuildingId());
                    String type = building == null ? "" : String.valueOf(building.getBuildingType());
                    String name = String.valueOf(option.getName());
                    return type.toLowerCase(Locale.ITALIAN).contains("scuol")
                            || name.toLowerCase(Locale.ITALIAN).contains("scuola");
                })
                .map(InterventionOption::getId)
                .collect(Collectors.toCollection(ArrayList::new));
    }

    private static boolean wantsForcedMostExpensive(String lower) {
        return (lower.contains("includi") || lower.contains("includere")
                || lower.contains("forza"))
                && (lower.contains("obbligatori") || lower.contains("forzat"))
                && lower.contains("costoso");
    }

    private static String eur(long cents) {
        return "€ " + String.format(Locale.ITALIAN, "%,d", Math.round(cents / 100.0));
    }

    private Objective detectObjective(String lower) {
        if (lower.contains("co2") || lower.contains("co₂") || lower.contains("emission")) {
            return Objective.CO2_REDUCTION;
        }
        if (lower.contains("econom") || lower.contains("risparmio in bolletta")
                || lower.contains("bolletta")) {
            return Objective.ECONOMIC_SAVING;
        }
        if (lower.contains("energet") || lower.contains("energia")
                || lower.contains("consum")) {
            return Objective.ENERGY_SAVING;
        }
        return null;
    }

    // Estrae un budget in centesimi dal testo; visibile al package per i test.
    Optional<Long> extractBudget(String text) {
        if (text == null || text.isBlank()) return Optional.empty();

        Matcher m = NUMBER_WITH_UNIT.matcher(text);

        long bestEuros = -1;
        int bestScore = -1;

        while (m.find()) {
            String numPart = m.group(1);
            String unitPart = m.group(2);
            String unit = unitPart == null ? "" : unitPart.toLowerCase();

            Long euros = parseNumberWithUnit(numPart, unit);
            if (euros == null || euros <= 0) continue;

            long cents = euros * 100;
            if (cents > MAX_BUDGET_CENTS) continue;

            if (unit.isEmpty() && isYear(numPart)) continue;

            int score = scoreCandidate(text, m.start(), m.end(), !unit.isEmpty());
            if (score < 10) continue;

            if (score > bestScore) {
                bestScore = score;
                bestEuros = euros;
            }
        }

        return bestEuros > 0 ? Optional.of(bestEuros * 100) : Optional.empty();
    }

    private static boolean isYear(String numPart) {
        if (numPart.length() != 4) return false;
        if (numPart.contains(".") || numPart.contains(",")) return false;
        try {
            long n = Long.parseLong(numPart);
            return n >= 1900 && n <= 2100;
        } catch (NumberFormatException e) {
            return false;
        }
    }

    private Long parseNumberWithUnit(String numPart, String unit) {
        String normalized;
        if (numPart.matches("\\d{1,3}([.,]\\d{3})+")) {
            normalized = numPart.replaceAll("[.,]", "");
        } else {
            normalized = numPart.replace(',', '.');
        }

        double value;
        try {
            value = Double.parseDouble(normalized);
        } catch (NumberFormatException e) {
            return null;
        }

        return switch (unit) {
            case "k", "mila", "mille" -> Math.round(value * 1_000);
            case "m", "mln", "milione", "milioni" -> Math.round(value * 1_000_000);
            default -> Math.round(value);
        };
    }

    private int scoreCandidate(String text, int start, int end, boolean hasUnit) {
        int score = hasUnit ? 10 : 0;

        // Contesto di budget entro 30 caratteri a sinistra
        int ctxStart = Math.max(0, start - 30);
        if (BUDGET_KEYWORDS.matcher(text.substring(ctxStart, end)).find()) {
            score += 20;
        }

        // "budget", "euro" o "€" entro 20 caratteri a destra
        int afterEnd = Math.min(text.length(), end + 20);
        String after = text.substring(end, afterEnd);
        if (BUDGET_KEYWORDS.matcher(after).find()) {
            score += 15;
        }

        return score;
    }
}