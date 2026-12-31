package it.unitn.tepo.application;

import it.unitn.tepo.domain.ImportDataset;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface ImportDatasetRepository extends JpaRepository<ImportDataset, String> {
    Optional<ImportDataset> findByActiveTrue();
    List<ImportDataset> findAllByOrderByCreatedAtDesc();
}
