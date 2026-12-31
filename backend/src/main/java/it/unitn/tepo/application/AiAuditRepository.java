package it.unitn.tepo.application;

import it.unitn.tepo.domain.AiAuditEvent;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AiAuditRepository extends JpaRepository<AiAuditEvent, Long> {
}
