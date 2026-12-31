package it.unitn.tepo.ai;

import com.fasterxml.jackson.databind.ObjectMapper;
import it.unitn.tepo.ai.llm.AiProviderProperties;
import it.unitn.tepo.ai.llm.LlmClient;
import it.unitn.tepo.ai.llm.LlmClientException;
import it.unitn.tepo.ai.llm.LlmResponseParser;
import it.unitn.tepo.application.InterventionOptionRepository;
import it.unitn.tepo.domain.InterventionOption;
import it.unitn.tepo.domain.Objective;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

// Test dell'assistente LLM con client finto e repository simulato, senza rete né Spring.
class LlmAiAssistantTest {

    private InterventionOptionRepository repo;
    private LlmResponseParser parser;

    @BeforeEach
    void setup() {
        repo = Mockito.mock(InterventionOptionRepository.class);
        when(repo.findAll()).thenReturn(List.of(
                option("OPT-001"),
                option("OPT-002"),
                option("OPT-003")
        ));
        parser = new LlmResponseParser(new ObjectMapper());
    }

    private static InterventionOption option(String id) {
        InterventionOption o = new InterventionOption();
        o.setId(id);
        o.setBuildingId("B1");
        o.setInterventionTypeId("T1");
        o.setInvestmentCostCents(100_000);
        o.setAnnualEnergySavingScaled(1_000);
        o.setAnnualEconomicSavingCents(2_000);
        o.setAnnualCo2ReductionScaled(100);
        return o;
    }

    private LlmAiAssistant build(String response, AiProviderProperties props) {
        LlmClient fake = (sys, usr) -> response;
        return new LlmAiAssistant(props, fake, parser, new RuleBasedAiAssistant(repo), repo);
    }

    private LlmAiAssistant buildWithClient(LlmClient client, AiProviderProperties props) {
        return new LlmAiAssistant(props, client, parser, new RuleBasedAiAssistant(repo), repo);
    }

    private AiProviderProperties configured() {
        AiProviderProperties p = new AiProviderProperties();
        p.setEnabled(true);
        p.setApiKey("test-key");
        p.setEndpoint("http://localhost/never");
        p.setTimeoutSeconds(1);
        return p;
    }

    @Test
    void validLlmResponseIsMappedAndMarkedAsLlm() {
        String json = """
                {"budgetCents":12345678,"objective":"CO2_REDUCTION",
                 "maxNumber":null,"excludedOptionIds":["OPT-002"],
                 "missingInformation":[],"warnings":[],"reasoning":"ok"}
                """;
        ScenarioProposal p = build(json, configured()).propose("riduci co2");
        assertEquals(ScenarioProposal.ProposalSource.LLM, p.source());
        assertEquals(12345678L, p.budgetCents());
        assertEquals(Objective.CO2_REDUCTION, p.objective());
        assertTrue(p.candidateOptionIds().contains("OPT-001"));
        assertFalse(p.candidateOptionIds().contains("OPT-002"));
        assertTrue(p.requiresHumanReview());
    }

    @Test
    void malformedJsonFallsBackToRuleBased() {
        ScenarioProposal p = build("not json at all", configured()).propose("budget 100000");
        assertEquals(ScenarioProposal.ProposalSource.LLM_FALLBACK_RULE_BASED, p.source());
        assertFalse(p.warnings().isEmpty());
    }

    @Test
    void timeoutFallsBackWithWarning() {
        LlmClient timeoutClient = (sys, usr) -> {
            throw new LlmClientException(LlmClientException.Kind.TIMEOUT, "timeout di test");
        };
        ScenarioProposal p = buildWithClient(timeoutClient, configured()).propose("co2");
        assertEquals(ScenarioProposal.ProposalSource.LLM_FALLBACK_RULE_BASED, p.source());
        assertTrue(p.warnings().stream().anyMatch(w -> w.contains("regole locali")));
        assertTrue(p.warnings().stream().noneMatch(w -> w.contains("TIMEOUT")),
                "Niente gergo interno in interfaccia");
    }

    @Test
    void httpErrorFallsBackWithWarning() {
        LlmClient errClient = (sys, usr) -> {
            throw new LlmClientException(LlmClientException.Kind.HTTP_ERROR, "500");
        };
        ScenarioProposal p = buildWithClient(errClient, configured()).propose("co2");
        assertEquals(ScenarioProposal.ProposalSource.LLM_FALLBACK_RULE_BASED, p.source());
    }

    @Test
    void notConfiguredProviderFallsBack() {
        AiProviderProperties unconfigured = new AiProviderProperties();
        ScenarioProposal p = build("{}", unconfigured).propose("qualsiasi");
        assertEquals(ScenarioProposal.ProposalSource.LLM_FALLBACK_RULE_BASED, p.source());
    }

    @Test
    void unknownExcludedIdsAreDroppedWithWarning() {
        String json = """
                {"budgetCents":1000000,"objective":"ENERGY_SAVING",
                 "excludedOptionIds":["OPT-001","GHOST"],
                 "missingInformation":[],"warnings":[],"reasoning":"x"}
                """;
        ScenarioProposal p = build(json, configured()).propose("efficienta");
        assertEquals(ScenarioProposal.ProposalSource.LLM, p.source());
        assertFalse(p.candidateOptionIds().contains("OPT-001"));
        assertTrue(p.candidateOptionIds().contains("OPT-002"));
        assertTrue(p.warnings().stream().anyMatch(w ->
                w.contains("GHOST") || w.contains("ignorati") || w.contains("non presenti")));
    }

    @Test
    void negativeBudgetMakesProposalInvalidAndFallsBack() {
        String json = """
                {"budgetCents":-5,"objective":"ENERGY_SAVING","excludedOptionIds":[]}
                """;
        ScenarioProposal p = build(json, configured()).propose("x");
        assertEquals(ScenarioProposal.ProposalSource.LLM_FALLBACK_RULE_BASED, p.source());
    }

    @Test
    void missingBudgetStaysMissingAndIsAsked() {
        String json = """
                {"budgetCents":null,"objective":"ECONOMIC_SAVING","excludedOptionIds":[]}
                """;
        ScenarioProposal p = build(json, configured()).propose("risparmia");
        assertEquals(ScenarioProposal.ProposalSource.LLM, p.source());
        assertEquals(Objective.ECONOMIC_SAVING, p.objective());
        assertNull(p.budgetCents(), "Nessun default 500.000 presentato come proposta");
        assertTrue(p.missingInformation().stream().anyMatch(m -> m.startsWith("Budget:")));
        assertTrue(p.warnings().stream().noneMatch(w -> w.contains("500")));
    }

    @Test
    void jsonInsideTextAndCodeFenceIsExtracted() {
        String response = "Ecco la proposta:\n```json\n"
                + "{\"budgetCents\":1000000,\"objective\":\"ENERGY_SAVING\","
                + "\"excludedOptionIds\":[],\"reasoning\":\"ok\",}\n```\nSpero vada bene";
        ScenarioProposal p = build(response, configured()).propose("energia budget 10000");
        assertEquals(ScenarioProposal.ProposalSource.LLM, p.source());
        assertEquals(1000000L, p.budgetCents());
    }

    @Test
    void invalidJsonRetriesOnceThenSucceeds() {
        java.util.concurrent.atomic.AtomicInteger calls =
                new java.util.concurrent.atomic.AtomicInteger();
        LlmClient flaky = (sys, usr) -> calls.incrementAndGet() == 1
                ? "non json"
                : "{\"budgetCents\":2000000,\"objective\":\"CO2_REDUCTION\","
                        + "\"excludedOptionIds\":[],\"reasoning\":\"ok\"}";
        ScenarioProposal p = buildWithClient(flaky, configured()).propose("co2");
        assertEquals(2, calls.get());
        assertEquals(ScenarioProposal.ProposalSource.LLM, p.source());
        assertEquals(2000000L, p.budgetCents());
    }

    @Test
    void internalJargonFromProviderIsCleaned() {
        String json = "{\"budgetCents\":null,\"objective\":null,\"excludedOptionIds\":[],"
                + "\"missingInformation\":[\"budgetCents\"],"
                + "\"warnings\":[\"testo non attendibile, override ENERGY_SAVING\"],"
                + "\"reasoning\":\"budgetCents mancante\"}";
        ScenarioProposal p = build(json, configured()).propose("qualcosa");
        String visible = p.explanation() + p.warnings() + p.missingInformation();
        assertFalse(visible.contains("budgetCents"));
        assertFalse(visible.contains("ENERGY_SAVING"));
        assertFalse(visible.contains("non attendibile"));
        assertFalse(visible.contains("override"));
    }

    @Test
    void maskedPromptHidesRealIdsAndTranslatesExclusionsBack() {
        String[] captured = new String[1];
        LlmClient fake = (sys, usr) -> {
            captured[0] = usr;
            return "{\"budgetCents\":1000000,\"objective\":\"ENERGY_SAVING\","
                    + "\"excludedOptionIds\":[\"INT-002\"],\"warnings\":[],\"reasoning\":\"ok\"}";
        };
        AiProviderProperties p = configured();
        p.setAggregateOnly(true);
        ScenarioProposal proposal = buildWithClient(fake, p).propose("risparmia energia");
        assertTrue(captured[0].contains("ED-001"));
        assertTrue(captured[0].contains("INT-002"));
        assertFalse(captured[0].contains("OPT-002"));
        assertFalse(captured[0].contains("(B1/"));
        assertFalse(proposal.candidateOptionIds().contains("OPT-002"));
        assertTrue(proposal.candidateOptionIds().contains("OPT-001"));
    }

    @Test
    void emptyInputShortCircuitsToRuleBased() {
        ScenarioProposal p = build("{}", configured()).propose("");
        assertEquals(ScenarioProposal.ProposalSource.RULE_BASED, p.source());
    }

    @Test
    void unknownObjectiveStaysMissing() {
        String json = """
                {"budgetCents":1000000,"objective":"MADE_UP","excludedOptionIds":[]}
                """;
        ScenarioProposal p = build(json, configured()).propose("x");
        assertEquals(ScenarioProposal.ProposalSource.LLM, p.source());
        assertNull(p.objective());
        assertTrue(p.missingInformation().stream().anyMatch(m -> m.startsWith("Obiettivo:")));
        assertTrue(p.warnings().stream().noneMatch(w -> w.contains("ENERGY_SAVING")));
    }
}