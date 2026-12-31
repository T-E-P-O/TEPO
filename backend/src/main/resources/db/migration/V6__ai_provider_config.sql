-- Più provider AI configurati, uno attivo (TEPO#93).
-- La configurazione singola esistente (ai_config, id=1) viene copiata con la
-- chiave cifrata così com'è e risulta attiva: nessuna chiave persa.
-- La tabella ai_config resta per compatibilità/rollback, non più letta dal codice.
CREATE TABLE ai_provider_config (
    provider VARCHAR(64) PRIMARY KEY,
    endpoint VARCHAR(512) NOT NULL,
    model VARCHAR(256) NOT NULL,
    api_key_ciphertext VARCHAR(2048),
    api_key_last4 VARCHAR(4),
    aggregate_only BOOLEAN NOT NULL DEFAULT TRUE,
    active BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMP NOT NULL
);

INSERT INTO ai_provider_config (provider, endpoint, model, api_key_ciphertext,
                                api_key_last4, aggregate_only, active, updated_at)
SELECT provider, endpoint, model, api_key_ciphertext,
       api_key_last4, aggregate_only, TRUE, updated_at
FROM ai_config
WHERE id = 1;
