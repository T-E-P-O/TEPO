package it.unitn.tepo.application;

import com.fasterxml.jackson.databind.ObjectMapper;
import it.unitn.tepo.domain.InterventionOption;
import it.unitn.tepo.domain.Objective;
import it.unitn.tepo.domain.OptimizationRun;
import it.unitn.tepo.optimization.ExplanationService;
import it.unitn.tepo.optimization.OptimizationResult;
import it.unitn.tepo.optimization.OptimizationSolver;
import it.unitn.tepo.optimization.SolverStatus;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

// Snapshot immutabile del run: candidati usati e revisione del catalogo persistiti (TEPO#33).
class OptimizationServiceSnapshotTest {

    private static InterventionOption option(String id, long costCents) {
        InterventionOption o = new InterventionOption();
        o.setId(id);
        o.setBuildingId("ED-1");
        o.setInterventionTypeId("TIPO-1");
        o.setName("Intervento " + id);
        o.setInvestmentCostCents(costCents);
        o.setAnnualEnergySavingScaled(100);
        o.setAnnualEconomicSavingCents(200);
        o.setAnnualCo2ReductionScaled(300);
        return o;
    }

    @Test
    void runPersisteSnapshotCandidatiERevisioneCatalogo() throws Exception {
        BuildingRepository buildingRepo = mock(BuildingRepository.class);
        InterventionOptionRepository optionRepo = mock(InterventionOptionRepository.class);
        OptimizationRunRepository runRepo = mock(OptimizationRunRepository.class);
        OptimizationSolver solver = mock(OptimizationSolver.class);
        ExplanationService explanations = mock(ExplanationService.class);
        CatalogRevisionService catalogRevision = mock(CatalogRevisionService.class);
        when(catalogRevision.currentRevision()).thenReturn(7L);
        when(optionRepo.findAllById(any())).thenReturn(List.of(option("OPT-2", 2000), option("OPT-1", 1000)));
        when(solver.solve(any(), any())).thenReturn(new OptimizationResult(
                "run-1", "hash", List.of("OPT-1"), List.of("OPT-2"),
                1000, 9000, 500, 100, 200, 300, SolverStatus.OPTIMAL, true, true, List.of()));
        when(explanations.explain(any(), any())).thenReturn(List.of());

        OptimizationService service = new OptimizationService(
                buildingRepo, optionRepo, runRepo, solver, explanations, new ObjectMapper(), catalogRevision);
        service.optimize("SCN-1", 10000, Objective.ENERGY_SAVING, List.of(), Set.of("OPT-1", "OPT-2"));

        ArgumentCaptor<OptimizationRun> captor = ArgumentCaptor.forClass(OptimizationRun.class);
        verify(runRepo).save(captor.capture());
        OptimizationRun run = captor.getValue();
        assertEquals("SCN-1@7", run.getSnapshotId());
        assertEquals(7L, run.getCatalogRevision());
        // JSON dei candidati usati, ordinato per id: il run resta riproducibile se il catalogo cambia.
        var candidates = new ObjectMapper().readTree(run.getCandidatesJson());
        assertEquals(2, candidates.size());
        assertEquals("OPT-1", candidates.get(0).get("id").asText());
        assertEquals(1000, candidates.get(0).get("investmentCostCents").asLong());
        assertEquals("OPT-2", candidates.get(1).get("id").asText());
        assertTrue(run.getCandidatesJson().contains("annualCo2ReductionScaled"));
    }
}
