-- Snapshot immutabile dei run: candidati usati (JSON) e revisione del catalogo (TEPO#33).
CREATE TABLE catalog_revision (
    id INT PRIMARY KEY,
    revision BIGINT NOT NULL
);

INSERT INTO catalog_revision (id, revision) VALUES (1, 1);

ALTER TABLE optimization_runs ADD COLUMN candidates_json TEXT;
ALTER TABLE optimization_runs ADD COLUMN catalog_revision BIGINT NOT NULL DEFAULT 0;
ALTER TABLE optimization_runs ALTER COLUMN snapshot_id TYPE VARCHAR(96);
