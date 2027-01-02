package it.unitn.tepo.ai;

import it.unitn.tepo.domain.Objective;

import java.util.List;

// Proposta di scenario da revisionare: non è un comando e non viene applicata da sola.
// Budget e obiettivo possono mancare (null): nessun valore di default viene
// presentato come proposta; i mancanti vanno chiesti all'utente.
public record ScenarioProposal(
        Long budgetCents,
        Objective objective,
        List<String> candidateOptionIds,
        Integer maxNumber,
        List<String> includeOptionIds,
        List<String> excludeOptionIds,
        String explanation,
        ProposalSource source,
        List<String> missingInformation,
        List<String> warnings,
        boolean requiresHumanReview
) {

    public enum ProposalSource {
        RULE_BASED,
        LLM,
        LLM_FALLBACK_RULE_BASED
    }
}
