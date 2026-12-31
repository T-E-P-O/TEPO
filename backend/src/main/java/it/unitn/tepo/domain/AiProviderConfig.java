package it.unitn.tepo.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;

// Configurazione AI salvata da UI: una riga per provider, una sola attiva.
// La chiave esiste solo cifrata; in chiaro non lascia mai il server.
@Entity
@Table(name = "ai_provider_config")
public class AiProviderConfig {

    @Id
    @Column(length = 64)
    private String provider;

    @Column(nullable = false, length = 512)
    private String endpoint;

    @Column(nullable = false, length = 256)
    private String model;

    @Column(name = "api_key_ciphertext", length = 2048)
    private String apiKeyCiphertext;

    @Column(name = "api_key_last4", length = 4)
    private String apiKeyLast4;

    @Column(name = "aggregate_only", nullable = false)
    private boolean aggregateOnly = true;

    @Column(nullable = false)
    private boolean active;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    public AiProviderConfig() {}

    public String getProvider() { return provider; }
    public void setProvider(String provider) { this.provider = provider; }
    public String getEndpoint() { return endpoint; }
    public void setEndpoint(String endpoint) { this.endpoint = endpoint; }
    public String getModel() { return model; }
    public void setModel(String model) { this.model = model; }
    public String getApiKeyCiphertext() { return apiKeyCiphertext; }
    public void setApiKeyCiphertext(String v) { this.apiKeyCiphertext = v; }
    public String getApiKeyLast4() { return apiKeyLast4; }
    public void setApiKeyLast4(String v) { this.apiKeyLast4 = v; }
    public boolean isAggregateOnly() { return aggregateOnly; }
    public void setAggregateOnly(boolean v) { this.aggregateOnly = v; }
    public boolean isActive() { return active; }
    public void setActive(boolean v) { this.active = v; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant v) { this.updatedAt = v; }
}
