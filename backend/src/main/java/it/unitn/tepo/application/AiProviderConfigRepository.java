package it.unitn.tepo.application;

import it.unitn.tepo.domain.AiProviderConfig;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface AiProviderConfigRepository extends JpaRepository<AiProviderConfig, String> {
    Optional<AiProviderConfig> findByActiveTrue();

    List<AiProviderConfig> findAllByOrderByProviderAsc();
}
