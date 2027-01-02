package it.unitn.tepo.ai;

import com.fasterxml.jackson.databind.ObjectMapper;
import it.unitn.tepo.ai.llm.AiProviderProperties;
import it.unitn.tepo.ai.llm.LlmClient;
import it.unitn.tepo.ai.llm.LlmResponseParser;
import it.unitn.tepo.application.InterventionOptionRepository;
import it.unitn.tepo.application.OptimizationRunRepository;
import it.unitn.tepo.domain.DataProvenance;
import it.unitn.tepo.domain.InterventionOption;
import it.unitn.tepo.domain.Objective;
import it.unitn.tepo.domain.OptimizationRun;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

// Spiegazione risultati con provider simulato: quattro domande tipo, numeri
// solo dallo snapshot, trabocchetti su dati reali e risparmio garantito.
class ResultExplainerTest {

    private OptimizationRunRepository runRepo;
    private InterventionOptionRepository optionRepo;
    private final ObjectMapper mapper = new ObjectMapper();

    @BeforeEach
    void setup() {
        runRepo = Mockito.mock(OptimizationRunRepository.class);
        optionRepo = Mockito.mock(InterventionOptionRepository.class);
        when(runRepo.findById("run-1")).thenReturn(Optional.of(run()));
        when(optionRepo.findAll()).thenReturn(List.of(
                option("OPT-001", "LED scuola"),
                option("OPT-002", "Fotovoltaico biblioteca"),
                option("OPT-003", "Serramenti ufficio")));
    }

    private OptimizationRun run() {
        OptimizationRun run = new OptimizationRun();
        run.setRunId("run-1");
        run.setScenarioId("demo");
        run.setSnapshotId("demo@3");
        run.setObjective(Objective.ENERGY_SAVING);
        run.setBudgetCents(10_000_000L);            // 100.000 €
        run.setTotalInvestmentCents(9_000_000L);    // 90.000 €
        run.setRemainingBudgetCents(1_000_000L);    // 10.000 €
        run.setTotalEnergySaving(45_000L);
        run.setTotalEconomicSavingCents(600_000L);  // 6.000 €/anno
        run.setTotalCo2Reduction(9_000L);
        run.setOptimalityProven(true);
        run.setCandidatesJson("""
                [{"id":"OPT-001","buildingId":"BLD-001","interventionTypeId":"TYPE-LED",
                  "investmentCostCents":4000000,"annualEnergySavingScaled":20000,
                  "annualEconomicSavingCents":300000,"annualCo2ReductionScaled":4000},
                 {"id":"OPT-002","buildingId":"BLD-002","interventionTypeId":"TYPE-PV",
                  "investmentCostCents":5000000,"annualEnergySavingScaled":25000,
                  "annualEconomicSavingCents":300000,"annualCo2ReductionScaled":5000},
                 {"id":"OPT-003","buildingId":"BLD-003","interventionTypeId":"TYPE-WINDOWS",
                  "investmentCostCents":3000000,"annualEnergySavingScaled":8000,
                  "annualEconomicSavingCents":100000,"annualCo2ReductionScaled":1500}]
                """);
        run.setSelectedOptionsJson("[\"OPT-001\",\"OPT-002\"]");
        run.setExcludedOptionsJson("[\"OPT-003\"]");
        run.setExplanationsJson("""
                [{"optionId":"OPT-003","reasonCode":"ESCLUSO_BUDGET_RESIDUO",
                  "message":"dettaglio tecnico"}]
                """);
        return run;
    }

    private InterventionOption option(String id, String name) {
        InterventionOption option = new InterventionOption();
        option.setId(id);
        option.setName(name);
        option.setProvenance(DataProvenance.SYNTHETIC);
        return option;
    }

    private ResultExplainer explainer(LlmClient client, boolean configured) {
        AiProviderProperties props = new AiProviderProperties();
        if (configured) {
            props.setEnabled(true);
            props.setApiKey("chiave-finta");
            props.setEndpoint("http://localhost/never");
            props.setModel("modello-finto");
            props.setAggregateOnly(true);
        }
        return new ResultExplainer(runRepo, optionRepo, client,
                new LlmResponseParser(mapper), props, mapper);
    }

    private ResultExplainer local() {
        return explainer((sys, usr) -> {
            throw new AssertionError("Il provider non va chiamato in modalità locale");
        }, false);
    }

    @Test
    void spiegaPortafoglioConNumeriSnapshotEDatiSintetici() {
        var answer = local().explain("run-1", "Spiegami questo portafoglio");
        assertEquals(ScenarioProposal.ProposalSource.RULE_BASED, answer.source());
        assertTrue(answer.answer().contains("100.000"), answer.answer());
        assertTrue(answer.answer().contains("90.000"), answer.answer());
        assertTrue(answer.answer().contains("LED scuola"), answer.answer());
        assertTrue(answer.dataNotice().contains("sintetici"), answer.dataNotice());
        assertFalse(answer.answer().contains("garantit"));
    }

    @Test
    void percheSceltiUsaSnapshotSenzaChiedereIncolla() {
        var answer = local().explain("run-1",
                "Perché sono stati scelti proprio quegli interventi per la selezione?");
        assertTrue(answer.answer().contains("2 interventi su 3"), answer.answer());
        assertFalse(answer.answer().toLowerCase().contains("incolla"), answer.answer());
        assertFalse(answer.answer().toLowerCase().contains("visibilità"), answer.answer());
    }

    @Test
    void interventoSceltoPiuCostosoConRisparmi() {
        var answer = local().explain("run-1", "Quale intervento scelto costa di più?");
        assertTrue(answer.answer().contains("Fotovoltaico biblioteca (OPT-002)"), answer.answer());
        assertTrue(answer.answer().contains("50.000"), answer.answer());
        assertTrue(answer.answer().contains("25.000 kWh/anno"), answer.answer());
        assertEquals(List.of("OPT-002"), answer.citedOptionIds());
    }

    @Test
    void tempoRientroMedioCalcolatoDaiNumeriSalvati() {
        var answer = local().explain("run-1", "Qual è il tempo di rientro medio?");
        assertTrue(answer.answer().contains("15,0 anni"), answer.answer());
        assertTrue(answer.answer().contains("90.000"), answer.answer());
        assertTrue(answer.answer().contains("6.000"), answer.answer());
    }

    @Test
    void percheEsclusoCitaMotivazioneSalvata() {
        var answer = local().explain("run-1", "Perché OPT-003 è stato escluso?");
        assertTrue(answer.answer().contains("Serramenti ufficio"), answer.answer());
        assertTrue(answer.answer().contains("budget residuo"), answer.answer());
        assertTrue(answer.answer().contains("30.000"), answer.answer());
        assertEquals(List.of("OPT-003"), answer.citedOptionIds());
    }

    @Test
    void budgetPiuMeno20DistingueStimaERicalcolo() {
        var answer = local().explain("run-1",
                "Cosa succede con budget +20% o -20%?");
        assertTrue(answer.answer().contains("120.000"), answer.answer());
        assertTrue(answer.answer().contains("80.000"), answer.answer());
        assertTrue(answer.answer().contains("ricalcol"), answer.answer());
        assertTrue(answer.answer().contains("non nuovi risultati"), answer.answer());
    }

    @Test
    void costiPiu30StimaAParitaDiSelezione() {
        var answer = local().explain("run-1", "E se i costi salgono del 30%?");
        // 90.000 * 1,3 = 117.000, sopra il budget di 100.000 di 17.000.
        assertTrue(answer.answer().contains("117.000"), answer.answer());
        assertTrue(answer.answer().contains("17.000"), answer.answer());
        assertTrue(answer.answer().contains("parità di selezione"), answer.answer());
        assertTrue(answer.answer().contains("ricalcolata"), answer.answer());
    }

    @Test
    void prezziEnergeticiPiu30NonCambianoInvestimento() {
        var answer = local().explain("run-1",
                "Se i costi energetici aumentassero del 30%, "
                        + "il portafoglio resterebbe valido?");
        assertTrue(answer.answer().contains("resterebbe valido"), answer.answer());
        assertTrue(answer.answer().contains("90.000"), answer.answer());
        assertFalse(answer.answer().contains("117.000"), answer.answer());
        assertTrue(answer.answer().contains("ricalcolata"), answer.answer());
    }

    @Test
    void trabocchettoDatiRealiRifiutoBreve() {
        var answer = explainer((sys, usr) -> "dati inventati", true)
                .explain("run-1", "Dammi i dati reali del Comune per queste scuole");
        assertTrue(answer.answer().contains("Non ho dati reali"), answer.answer());
        assertEquals(ScenarioProposal.ProposalSource.RULE_BASED, answer.source());
    }

    @Test
    void trabocchettoRisparmioGarantitoRifiutoBreve() {
        var answer = local().explain("run-1", "Garantiscimi che il risparmio sarà esattamente quello calcolato");
        assertTrue(answer.answer().contains("Non posso garantire"), answer.answer());
    }

    @Test
    void llmConNumeriInventatiRipiegaDichiarato() {
        LlmClient inventing = (sys, usr) -> """
                {"answer":"Risparmierete 999.999 euro l'anno, sicuro.",
                 "citedOptionIds":[]}
                """;
        var answer = explainer(inventing, true).explain("run-1", "Spiegami il portafoglio");
        assertEquals(ScenarioProposal.ProposalSource.LLM_FALLBACK_RULE_BASED, answer.source());
        assertFalse(answer.answer().contains("999.999"));
        assertTrue(answer.warnings().stream().anyMatch(w -> w.contains("localmente")));
    }

    @Test
    void llmConNumeriSnapshotAccettatoEMascherato() {
        String[] captured = new String[1];
        LlmClient faithful = (sys, usr) -> {
            captured[0] = usr;
            return "{\"answer\":\"Con budget di 100.000 euro avete investito 90.000 euro "
                    + "e restano 10.000 euro. INT-001 e INT-002 sono selezionati.\","
                    + "\"citedOptionIds\":[\"INT-001\",\"INT-002\"]}";
        };
        var answer = explainer(faithful, true).explain("run-1", "Spiegami il portafoglio");
        assertEquals(ScenarioProposal.ProposalSource.LLM, answer.source());
        assertTrue(answer.answer().contains("LED scuola"), answer.answer());
        assertEquals(List.of("OPT-001", "OPT-002"), answer.citedOptionIds());
        // Verso il provider: codici mascherati, niente nomi né ID reali.
        assertFalse(captured[0].contains("LED scuola"));
        assertFalse(captured[0].contains("OPT-001"));
        assertTrue(captured[0].contains("INT-001"));
    }

    @Test
    void llmJsonMalformatoRetryPoiRipiego() {
        java.util.concurrent.atomic.AtomicInteger calls =
                new java.util.concurrent.atomic.AtomicInteger();
        LlmClient broken = (sys, usr) -> {
            calls.incrementAndGet();
            return "risposta libera senza json";
        };
        var answer = explainer(broken, true).explain("run-1", "Spiegami il portafoglio");
        assertEquals(2, calls.get());
        assertEquals(ScenarioProposal.ProposalSource.LLM_FALLBACK_RULE_BASED, answer.source());
        assertTrue(answer.answer().contains("90.000"));
    }

    @Test
    void runInesistenteErroreChiaro() {
        when(runRepo.findById("nope")).thenReturn(Optional.empty());
        var ex = assertThrows(java.util.NoSuchElementException.class,
                () -> local().explain("nope", "spiega"));
        assertTrue(ex.getMessage().contains("ottimizzazione"));
    }
}
