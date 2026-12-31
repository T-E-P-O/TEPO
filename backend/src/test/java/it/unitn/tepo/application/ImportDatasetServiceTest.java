package it.unitn.tepo.application;

import it.unitn.tepo.domain.Building;
import it.unitn.tepo.domain.DataProvenance;
import it.unitn.tepo.domain.ImportDataset;
import it.unitn.tepo.domain.InterventionOption;
import it.unitn.tepo.domain.InterventionType;
import it.unitn.tepo.domain.Objective;
import it.unitn.tepo.domain.OptimizationRun;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

// Import salvati (#89): attivazione, ritorno demo, rimozione, snapshot intatti.
@SpringBootTest
@ActiveProfiles("test")
@Transactional
class ImportDatasetServiceTest {

    @Autowired ImportDatasetService service;
    @Autowired BuildingRepository buildingRepo;
    @Autowired InterventionOptionRepository optionRepo;
    @Autowired InterventionTypeRepository typeRepo;
    @Autowired OptimizationRunRepository runRepo;

    private static Building building(String id, DataProvenance provenance) {
        return new Building(id, "Edificio " + id, "Via Esempio 1", "Trento",
                46.07, 11.12, "Scuola", 1000.0, null, null, null, provenance);
    }

    private void seedDemoAndRun() {
        buildingRepo.save(building("BLD-DEMO", DataProvenance.SYNTHETIC));
        OptimizationRun run = new OptimizationRun();
        run.setRunId("run-snapshot-89");
        run.setScenarioId("SCN-89");
        run.setObjective(Objective.ENERGY_SAVING);
        run.setCandidatesJson("[{\"id\":\"OPT-1\"}]");
        run.setSelectedOptionsJson("[\"OPT-1\"]");
        run.setCatalogRevision(3);
        runRepo.save(run);
    }

    @Test
    void attivazioneScambioRitornoDemoERimozione() {
        seedDemoAndRun();
        assertEquals("demo", service.state().activeDatasetId());
        assertTrue(service.state().datasets().get(0).synthetic());
        assertTrue(service.state().datasets().get(0).active());

        ImportDataset primo = service.createAndActivate("Import uno",
                DataProvenance.SYNTHETIC, List.of(building("IMP-1", DataProvenance.SYNTHETIC)));
        assertTrue(buildingRepo.existsById("IMP-1"));
        assertEquals(primo.getId(), service.state().activeDatasetId());
        assertNotNull(service.state().datasets().get(1).createdAt());

        ImportDataset secondo = service.createAndActivate("Import due",
                DataProvenance.REAL, List.of(building("IMP-2", DataProvenance.REAL)));
        // Una sola fonte attiva: il primo resta salvato ma fuori dal catalogo.
        assertFalse(buildingRepo.existsById("IMP-1"));
        assertTrue(buildingRepo.existsById("IMP-2"));
        assertTrue(buildingRepo.existsById("BLD-DEMO"));
        assertEquals(3, service.state().datasets().size());
        assertEquals(1, service.state().datasets().stream()
                .filter(ImportDatasetService.DatasetView::active).count());

        service.activate(primo.getId());
        assertTrue(buildingRepo.existsById("IMP-1"));
        assertFalse(buildingRepo.existsById("IMP-2"));

        // Ritorno alla demo dichiarata sintetica.
        ImportDatasetService.DatasetState demo = service.activate("demo");
        assertEquals("demo", demo.activeDatasetId());
        assertTrue(demo.datasets().get(0).active());
        assertFalse(buildingRepo.existsById("IMP-1"));
        assertTrue(buildingRepo.existsById("BLD-DEMO"));

        // Rimozione dell'attivo: si torna alla demo.
        service.activate(secondo.getId());
        ImportDatasetService.DatasetState dopoRimozione = service.delete(secondo.getId());
        assertEquals("demo", dopoRimozione.activeDatasetId());
        assertFalse(buildingRepo.existsById("IMP-2"));
        assertEquals(2, dopoRimozione.datasets().size());

        // La demo non si rimuove e lo snapshot del run è intatto.
        assertThrows(IllegalArgumentException.class, () -> service.delete("demo"));
        OptimizationRun run = runRepo.findById("run-snapshot-89").orElseThrow();
        assertEquals("[{\"id\":\"OPT-1\"}]", run.getCandidatesJson());
        assertEquals(3, run.getCatalogRevision());
    }

    @Test
    void interventiCollegatiBloccanoSenzaPerdereDati() {
        seedDemoAndRun();
        ImportDataset dataset = service.createAndActivate("Import con interventi",
                DataProvenance.SYNTHETIC, List.of(building("IMP-9", DataProvenance.SYNTHETIC)));
        typeRepo.save(new InterventionType("TYPE-89", "Tipo", "Categoria", "Descrizione"));
        InterventionOption option = new InterventionOption();
        option.setId("OPT-89");
        option.setBuildingId("IMP-9");
        option.setInterventionTypeId("TYPE-89");
        option.setName("Intervento");
        option.setInvestmentCostCents(1000);
        option.setAnnualEnergySavingScaled(10);
        option.setAnnualEconomicSavingCents(20);
        option.setAnnualCo2ReductionScaled(30);
        optionRepo.save(option);

        assertThrows(IllegalStateException.class, () -> service.activate("demo"));
        assertThrows(IllegalStateException.class, () -> service.delete(dataset.getId()));
        assertTrue(buildingRepo.existsById("IMP-9"));
        assertEquals(dataset.getId(), service.state().activeDatasetId());
    }

    @Test
    void migrazioneV5NonToccaCatalogoESnapshotEsistenti() throws Exception {
        String migration = Files.readString(Path.of(
                "src/main/resources/db/migration/V5__import_datasets.sql"));
        try (Connection connection = DriverManager.getConnection(
                "jdbc:h2:mem:tepo-migrazione-89;DB_CLOSE_DELAY=-1", "sa", "");
             Statement statement = connection.createStatement()) {
            statement.execute("CREATE TABLE buildings (id VARCHAR(64) PRIMARY KEY, name VARCHAR(255))");
            statement.execute("CREATE TABLE optimization_runs (run_id VARCHAR(64) PRIMARY KEY, "
                    + "candidates_json TEXT, catalog_revision BIGINT)");
            statement.execute("INSERT INTO buildings VALUES ('BLD-DEMO', 'Scuola demo')");
            statement.execute("INSERT INTO optimization_runs VALUES ('run-1', '[{\"id\":\"OPT-1\"}]', 3)");
            for (String sql : migration.split(";")) {
                String trimmed = sql.replaceAll("(?m)^--.*$", "").trim();
                if (!trimmed.isEmpty()) {
                    statement.execute(trimmed);
                }
            }
            statement.execute("INSERT INTO import_datasets "
                    + "(id, name, provenance, active, created_at, building_count) "
                    + "VALUES ('ds-1', 'Import', 'SYNTHETIC', TRUE, CURRENT_TIMESTAMP, 1)");
            try (ResultSet rs = statement.executeQuery(
                    "SELECT candidates_json, catalog_revision FROM optimization_runs WHERE run_id = 'run-1'")) {
                assertTrue(rs.next());
                assertEquals("[{\"id\":\"OPT-1\"}]", rs.getString(1));
                assertEquals(3, rs.getLong(2));
            }
            try (ResultSet rs = statement.executeQuery("SELECT COUNT(*) FROM buildings")) {
                assertTrue(rs.next());
                assertEquals(1, rs.getInt(1));
            }
        }
    }
}
