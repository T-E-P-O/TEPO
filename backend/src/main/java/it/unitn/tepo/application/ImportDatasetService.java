package it.unitn.tepo.application;

import it.unitn.tepo.domain.Building;
import it.unitn.tepo.domain.DataProvenance;
import it.unitn.tepo.domain.ImportDataset;
import it.unitn.tepo.domain.ImportDatasetBuilding;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.UUID;

// Dataset importati salvati (#89). Una sola fonte importata alla volta è
// materializzata nel catalogo buildings sopra la base demo sintetica:
// attivare un import rimuove dal catalogo gli edifici dell'import attivo
// precedente (che resta salvato) e inserisce quelli del nuovo; tornare
// alla demo rimuove l'import attivo dal catalogo. Gli snapshot dei run
// sono JSON indipendenti e non vengono mai toccati.
@Service
public class ImportDatasetService {

    public static final String DEMO_ID = "demo";

    private final ImportDatasetRepository datasetRepo;
    private final ImportDatasetBuildingRepository datasetBuildingRepo;
    private final BuildingRepository buildingRepo;
    private final InterventionOptionRepository optionRepo;
    private final CatalogRevisionService catalogRevisionService;

    public ImportDatasetService(ImportDatasetRepository datasetRepo,
                                ImportDatasetBuildingRepository datasetBuildingRepo,
                                BuildingRepository buildingRepo,
                                InterventionOptionRepository optionRepo,
                                CatalogRevisionService catalogRevisionService) {
        this.datasetRepo = datasetRepo;
        this.datasetBuildingRepo = datasetBuildingRepo;
        this.buildingRepo = buildingRepo;
        this.optionRepo = optionRepo;
        this.catalogRevisionService = catalogRevisionService;
    }

    public record DatasetView(String id, String name, String provenance, boolean synthetic,
                              boolean active, Instant createdAt, int buildingCount) {}

    public record DatasetState(String activeDatasetId, List<DatasetView> datasets) {}

    @Transactional(readOnly = true)
    public DatasetState state() {
        List<ImportDataset> datasets = datasetRepo.findAllByOrderByCreatedAtDesc();
        ImportDataset active = datasets.stream().filter(ImportDataset::isActive)
                .findFirst().orElse(null);
        long baseCount = Math.max(0, buildingRepo.count()
                - (active == null ? 0 : active.getBuildingCount()));
        List<DatasetView> views = new ArrayList<>();
        views.add(new DatasetView(DEMO_ID, "Dataset demo", DataProvenance.SYNTHETIC.name(),
                true, active == null, null, (int) baseCount));
        for (ImportDataset dataset : datasets) {
            views.add(view(dataset));
        }
        return new DatasetState(active == null ? DEMO_ID : active.getId(), views);
    }

    // Nuovo import: salvato e attivato subito, come prima l'import scriveva
    // subito nel catalogo. L'import attivo precedente resta salvato.
    @Transactional
    public synchronized ImportDataset createAndActivate(String name, DataProvenance provenance,
                                                        List<Building> buildings) {
        deactivateCurrent();
        ImportDataset dataset = new ImportDataset(UUID.randomUUID().toString(), name,
                provenance, true, Instant.now(), buildings.size());
        datasetRepo.save(dataset);
        for (Building building : buildings) {
            datasetBuildingRepo.save(ImportDatasetBuilding.fromBuilding(dataset.getId(), building));
            buildingRepo.save(building);
        }
        catalogRevisionService.bump();
        return dataset;
    }

    @Transactional
    public synchronized DatasetState activate(String id) {
        if (DEMO_ID.equals(id)) {
            if (deactivateCurrent()) {
                catalogRevisionService.bump();
            }
            return state();
        }
        ImportDataset target = datasetRepo.findById(id)
                .orElseThrow(() -> new NoSuchElementException("Import salvato non trovato: " + id));
        if (target.isActive()) {
            return state();
        }
        List<ImportDatasetBuilding> saved = datasetBuildingRepo.findByDatasetId(id);
        // Controllo collisioni prima di rimuovere l'attivo: un edificio con
        // lo stesso ID creato a mano nel frattempo blocca senza perdere nulla.
        ImportDataset current = datasetRepo.findByActiveTrue().orElse(null);
        List<String> currentIds = current == null ? List.of()
                : datasetBuildingRepo.findByDatasetId(current.getId()).stream()
                        .map(ImportDatasetBuilding::getBuildingId).toList();
        for (ImportDatasetBuilding row : saved) {
            if (!currentIds.contains(row.getBuildingId())
                    && buildingRepo.existsById(row.getBuildingId())) {
                throw new IllegalStateException("Edificio " + row.getBuildingId()
                        + " già presente nel catalogo: attivazione annullata, nessun dato perso");
            }
        }
        deactivateCurrent();
        for (ImportDatasetBuilding row : saved) {
            buildingRepo.save(row.toBuilding());
        }
        target.setActive(true);
        datasetRepo.save(target);
        catalogRevisionService.bump();
        return state();
    }

    @Transactional
    public synchronized DatasetState delete(String id) {
        if (DEMO_ID.equals(id)) {
            throw new IllegalArgumentException(
                    "Il dataset demo sintetico non si rimuove: è la base sempre disponibile");
        }
        ImportDataset target = datasetRepo.findById(id)
                .orElseThrow(() -> new NoSuchElementException("Import salvato non trovato: " + id));
        boolean wasActive = target.isActive();
        if (wasActive) {
            removeFromCatalog(target);
            target.setActive(false);
        }
        datasetBuildingRepo.deleteByDatasetId(id);
        datasetRepo.delete(target);
        if (wasActive) {
            catalogRevisionService.bump();
        }
        return state();
    }

    private boolean deactivateCurrent() {
        ImportDataset current = datasetRepo.findByActiveTrue().orElse(null);
        if (current == null) {
            return false;
        }
        removeFromCatalog(current);
        current.setActive(false);
        datasetRepo.save(current);
        return true;
    }

    // Rimuove dal catalogo gli edifici dell'import. Se qualcuno ha creato
    // interventi su quegli edifici, blocca invece di cancellarli in silenzio.
    private void removeFromCatalog(ImportDataset dataset) {
        List<ImportDatasetBuilding> saved = datasetBuildingRepo.findByDatasetId(dataset.getId());
        for (ImportDatasetBuilding row : saved) {
            if (!optionRepo.findByBuildingId(row.getBuildingId()).isEmpty()) {
                throw new IllegalStateException("Edificio " + row.getBuildingId()
                        + " ha interventi collegati: rimuovi prima gli interventi, "
                        + "il dataset resta attivo e intatto");
            }
        }
        for (ImportDatasetBuilding row : saved) {
            buildingRepo.deleteById(row.getBuildingId());
        }
    }

    private static DatasetView view(ImportDataset dataset) {
        return new DatasetView(dataset.getId(), dataset.getName(),
                dataset.getProvenance().name(),
                dataset.getProvenance() == DataProvenance.SYNTHETIC,
                dataset.isActive(), dataset.getCreatedAt(), dataset.getBuildingCount());
    }
}
