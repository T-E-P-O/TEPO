package it.unitn.tepo.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;

// Audit AI lato server: cambi di configurazione e prompt sanitizzati inviati, mai chiavi.
@Entity
@Table(name = "ai_audit")
public class AiAuditEvent {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "event_type", nullable = false, length = 64)
    private String eventType;

    @Column(nullable = false, length = 64)
    private String actor;

    @Column(length = 64)
    private String provider;

    @Column(length = 256)
    private String model;

    @Column(columnDefinition = "TEXT")
    private String detail;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    public AiAuditEvent() {}

    public AiAuditEvent(String eventType, String actor, String provider, String model, String detail) {
        this.eventType = eventType;
        this.actor = actor;
        this.provider = provider;
        this.model = model;
        this.detail = detail;
        this.createdAt = Instant.now();
    }

    public Long getId() { return id; }
    public String getEventType() { return eventType; }
    public String getActor() { return actor; }
    public String getProvider() { return provider; }
    public String getModel() { return model; }
    public String getDetail() { return detail; }
    public Instant getCreatedAt() { return createdAt; }
}
