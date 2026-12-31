package it.unitn.tepo.optimization;

import org.springframework.stereotype.Service;

import java.util.*;

// Diagnosi deterministiche: barriere locali dimostrate e causa non determinata.
@Service
public class ExplanationService {

    public List<Explanation> explain(OptimizationProblem problem, OptimizationResult result) {
        List<Explanation> explanations = new ArrayList<>();
        Set<String> selected = new HashSet<>(result.selectedOptionsId());
        Map<String, CandidateOption> byId = new HashMap<>();
        for (CandidateOption c : problem.candidateOptions()) {
            byId.put(c.id(), c);
        }

        // Pre-calcolo dei vincoli per una consultazione rapida
        Map<String, Set<String>> incompatibilities = new HashMap<>();
        Map<String, String> prerequisites = new HashMap<>();
        Set<String> explicitExclusions = new HashSet<>();
        List<ScenarioConstraint.MaxNumberConstraint> maxNumberConstraints = new ArrayList<>();

        for (ScenarioConstraint constraint : problem.constraints()) {
            if (constraint instanceof ScenarioConstraint.IncompatibilityConstraint inc) {
                incompatibilities.computeIfAbsent(inc.optionA(), k -> new HashSet<>()).add(inc.optionB());
                incompatibilities.computeIfAbsent(inc.optionB(), k -> new HashSet<>()).add(inc.optionA());
            } else if (constraint instanceof ScenarioConstraint.PrerequisiteConstraint pre) {
                prerequisites.put(pre.option(), pre.requiredOption());
            } else if (constraint instanceof ScenarioConstraint.ExcludeConstraint exc) {
                explicitExclusions.add(exc.optionId());
            } else if (constraint instanceof ScenarioConstraint.MaxNumberConstraint max) {
                maxNumberConstraints.add(max);
            }
        }

        long budgetResidual = problem.budgetCents() - result.totalInvestmentCents();

        for (String excludedId : result.excludedOptionsId()) {
            CandidateOption c = byId.get(excludedId);
            if (c == null) continue;
            explanations.add(diagnoseLocal(c, selected, incompatibilities, prerequisites,
                    explicitExclusions, maxNumberConstraints,
                    problem.budgetCents(), budgetResidual));
        }

        for (String selectedId : result.selectedOptionsId()) {
            CandidateOption c = byId.get(selectedId);
            if (c == null) continue;
            explanations.add(explainSelected(c, prerequisites, selected));
        }

        return explanations;
    }

    private Explanation diagnoseLocal(CandidateOption c,
                                      Set<String> selected,
                                      Map<String, Set<String>> incompatibilities,
                                      Map<String, String> prerequisites,
                                      Set<String> explicitExclusions,
                                      List<ScenarioConstraint.MaxNumberConstraint> maxNumberConstraints,
                                      long totalBudget,
                                      long budgetResidual) {

        // 1) Esclusione esplicita: il vincolo stesso nomina l'opzione
        if (explicitExclusions.contains(c.id())) {
            return new Explanation(c.id(), "ESCLUSO_ESPLICITO",
                    "Escluso da te nello scenario. Per farlo rientrare, rimuovi la forzatura di esclusione.");
        }

        // 2) Incompatibilità con un selezionato
        Set<String> incomp = incompatibilities.getOrDefault(c.id(), Set.of());
        for (String other : incomp) {
            if (selected.contains(other)) {
                return new Explanation(c.id(), "ESCLUSO_INCOMPATIBILITA",
                        "Non può convivere con " + other + ", già selezionato, secondo un vincolo fornito da chi conosce gli edifici. Cambierebbe solo rimuovendo quel vincolo o forzando l'esclusione dell'altro.");
            }
        }

        // 3) Prerequisito non soddisfatto
        String required = prerequisites.get(c.id());
        if (required != null && !selected.contains(required)) {
            return new Explanation(c.id(), "ESCLUSO_PREREQUISITO",
                    "Richiede anche " + required + ", che non è nel portafoglio, secondo un vincolo fornito da chi conosce gli edifici. A parità di budget e obiettivo il risultato non cambia: servirebbe più budget o forzare l'inclusione di entrambi.");
        }

        // 4) Budget totale insufficiente per l'opzione da sola
        if (c.investmentCostCents() > totalBudget) {
            return new Explanation(c.id(), "ESCLUSO_BUDGET_TOTALE",
                    "Da solo costa più dell'intero budget: può entrare solo aumentando il budget.");
        }

        // 5) Limite massimo raggiunto, solo con MaxNumberConstraint già saturo.
        for (ScenarioConstraint.MaxNumberConstraint max : maxNumberConstraints) {
            if (!max.optionIds().contains(c.id())) continue;
            long selectedInScope = max.optionIds().stream().filter(selected::contains).count();
            if (selectedInScope >= max.maxNumber()) {
                return new Explanation(c.id(), "ESCLUSO_MAX_NUMBER",
                        "Il limite massimo di " + max.maxNumber() + " interventi scelto nello scenario è già raggiunto: cambierebbe alzando o rimuovendo quel limite.");
            }
        }

        // 6) Budget residuo insufficiente per l'aggiunta singola
        if (c.investmentCostCents() > budgetResidual) {
            return new Explanation(c.id(), "ESCLUSO_BUDGET_RESIDUO",
                    "Non entra nel budget rimasto: cambierebbe con più budget o escludendo altri interventi.");
        }

        // 7) Nessuna barriera locale dimostrabile
        return new Explanation(c.id(), "ESCLUSO_NON_OTTIMALE",
                "Con questo budget e questo obiettivo, altri interventi rendono di più. A parità di input il risultato è lo stesso: cambierebbe variando budget, obiettivo o forzature.");
    }

    private Explanation explainSelected(CandidateOption c,
                                        Map<String, String> prerequisites,
                                        Set<String> selected) {
        // Serve almeno un richiedente selezionato: altrimenti c non abilita nulla.
        boolean enablesSelectedOption = prerequisites.entrySet().stream()
                .anyMatch(e -> e.getValue().equals(c.id()) && selected.contains(e.getKey()));

        boolean zeroBenefit = c.annualEnergySavingScaled() == 0
                && c.annualEconomicSavingCents() == 0
                && c.annualCo2ReductionScaled() == 0;

        if (enablesSelectedOption && zeroBenefit) {
            return new Explanation(c.id(), "SELEZIONATO_PREREQUISITO",
                    "Incluso perché un altro intervento selezionato lo richiede; da solo non contribuisce all'obiettivo.");
        }
        return new Explanation(c.id(), "SELEZIONATO",
                "Selezionato perché contribuisce all'obiettivo scelto entro il budget.");
    }
}