package it.unitn.tepo.application;

import it.unitn.tepo.domain.ImportDatasetBuilding;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface ImportDatasetBuildingRepository extends JpaRepository<ImportDatasetBuilding, Long> {
    List<ImportDatasetBuilding> findByDatasetId(String datasetId);
    void deleteByDatasetId(String datasetId);
}
