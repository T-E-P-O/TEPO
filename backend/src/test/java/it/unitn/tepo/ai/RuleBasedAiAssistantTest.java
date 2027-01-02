package it.unitn.tepo.ai;

import it.unitn.tepo.application.InterventionOptionRepository;
import it.unitn.tepo.domain.InterventionOption;
import it.unitn.tepo.domain.Objective;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

// Test del parser a regole: suffissi k/mln, anni, decimali, mancanti senza default.
class RuleBasedAiAssistantTest {

    private InterventionOptionRepository repo;
    private RuleBasedAiAssistant assistant;

    @BeforeEach
    void setup() {
        repo = Mockito.mock(InterventionOptionRepository.class);
        InterventionOption stub = new InterventionOption();
        stub.setId("OPT-001");
        when(repo.findAll()).thenReturn(List.of(stub));
        assistant = new RuleBasedAiAssistant(repo);
    }

    // extractBudget: casi problematici

    @Test
    void shortNumberWithK() {
        assertEquals(Optional.of(8_000_000L), assistant.extractBudget("budget 80k"));
    }

    @Test
    void yearIsNotTreatedAsBudget() {
        assertEquals(Optional.of(40_000_000L), assistant.extractBudget("nel 2027 ho 400k"));
    }

    @Test
    void yearAfterNumberIsIgnored() {
        assertEquals(Optional.of(40_000_000L), assistant.extractBudget("400k nel 2027"));
    }

    @Test
    void decimalMillion() {
        assertEquals(Optional.of(150_000_000L), assistant.extractBudget("1,5 milioni"));
    }

    @Test
    void thousandsSeparatorWithContext() {
        assertEquals(Optional.of(50_000_000L), assistant.extractBudget("budget di 500.000 euro"));
    }

    @Test
    void shortUnitAlone() {
        assertEquals(Optional.of(50_000_000L), assistant.extractBudget("500k"));
    }

    @Test
    void noNumbersAtAll() {
        assertEquals(Optional.empty(), assistant.extractBudget("voglio ridurre la co2"));
    }

    @Test
    void weakContextWithEuroSymbol() {
        assertEquals(Optional.of(10_000_000L), assistant.extractBudget("spendere 100k€"));
    }

    @Test
    void isolatedNumberWithoutUnitOrContext() {
        // "3 edifici" senza contesto di budget -> nessun budget estraibile
        assertEquals(Optional.empty(), assistant.extractBudget("ho 3 edifici"));
    }

    @Test
    void budgetWithBareNumberAndKeyword() {
        assertEquals(Optional.of(30_000_000L), assistant.extractBudget("budget di 300.000"));
    }

    // propose: comportamento end-to-end

    @Test
    void proposeLeavesBudgetMissingWhenNotStated() {
        ScenarioProposal p = assistant.propose("voglio ridurre la co2");
        assertNull(p.budgetCents(), "Nessun budget inventato come proposta");
        assertEquals(Objective.CO2_REDUCTION, p.objective());
        assertTrue(p.missingInformation().stream().anyMatch(m -> m.startsWith("Budget:")),
                "Il budget mancante va chiesto: " + p.missingInformation());
    }

    @Test
    void proposeExplainsParsedBudget() {
        ScenarioProposal p = assistant.propose("budget 500k");
        assertEquals(50_000_000L, p.budgetCents());
        assertTrue(p.missingInformation().stream().noneMatch(m -> m.startsWith("Budget:")));
    }

    @Test
    void proposeDetectsCo2Objective() {
        ScenarioProposal p = assistant.propose("co2 con budget 300k");
        assertEquals(Objective.CO2_REDUCTION, p.objective());
        assertEquals(30_000_000L, p.budgetCents());
    }

    @Test
    void proposeDetectsEconomicObjective() {
        ScenarioProposal p = assistant.propose("risparmio economico con 400k");
        assertEquals(Objective.ECONOMIC_SAVING, p.objective());
        assertEquals(40_000_000L, p.budgetCents());
    }

    @Test
    void proposeLeavesObjectiveMissingWhenNotStated() {
        ScenarioProposal p = assistant.propose("voglio efficientare");
        assertNull(p.objective(), "Nessun obiettivo di default presentato come scelta");
        assertTrue(p.missingInformation().stream().anyMatch(m -> m.startsWith("Obiettivo:")));
    }

    @Test
    void proposeDetectsEnergyObjectiveWhenStated() {
        ScenarioProposal p = assistant.propose("risparmio energetico con budget 200k");
        assertEquals(Objective.ENERGY_SAVING, p.objective());
        assertTrue(p.missingInformation().isEmpty());
    }

    private InterventionOption option(String id, String name, long costCents) {
        InterventionOption option = new InterventionOption();
        option.setId(id);
        option.setName(name);
        option.setBuildingId("BLD-" + id);
        option.setInvestmentCostCents(costCents);
        return option;
    }

    @Test
    void massimoInterventiEstrattoEApplicabileConConsenso() {
        ScenarioProposal p = assistant.propose(
                "Budget 500.000 euro, obiettivo CO2, massimo 20 interventi");
        assertEquals(20, p.maxNumber());
        assertTrue(p.explanation().contains("Applica in Scenario"), p.explanation());
        assertTrue(p.warnings().isEmpty());
    }

    @Test
    void escludiScuoleRimuoveCandidatiScuola() {
        when(repo.findAll()).thenReturn(List.of(
                option("OPT-001", "LED Scuola demo 1", 100_000),
                option("OPT-002", "Fotovoltaico Biblioteca demo 5", 200_000)));
        ScenarioProposal p = assistant.propose("Escludi le scuole, scenario 400.000 euro");
        assertEquals(List.of("OPT-002"), p.candidateOptionIds());
        assertEquals(List.of("OPT-001"), p.excludeOptionIds());
        assertEquals(40_000_000L, p.budgetCents());
    }

    @Test
    void includiObbligatoriamentePiuCostosoNominatoEFattibile() {
        when(repo.findAll()).thenReturn(List.of(
                option("OPT-001", "LED Scuola demo 1", 100_000),
                option("OPT-200", "Pompa di calore Scuola demo 67", 5_440_000)));
        ScenarioProposal p = assistant.propose(
                "Budget 500.000 euro, includi obbligatoriamente l'intervento più costoso");
        assertEquals(List.of("OPT-200"), p.includeOptionIds());
        assertTrue(p.explanation().contains("OPT-200"), p.explanation());
        assertTrue(p.explanation().contains("54.400"), p.explanation());
        assertTrue(p.explanation().contains("entro il budget"), p.explanation());
    }
}
