package it.unitn.tepo.application;

import it.unitn.tepo.domain.AiConfig;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AiConfigRepository extends JpaRepository<AiConfig, Integer> {
}
