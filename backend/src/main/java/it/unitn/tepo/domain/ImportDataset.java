package it.unitn.tepo.domain;

import jakarta.persistence.*;

import java.time.Instant;

// Import salvato (#89): gli edifici stanno in import_dataset_buildings e
// solo il dataset attivo è materializzato nel catalogo buildings.
@Entity
@Table(name = "import_datasets")
public class ImportDataset {

    @Id
    @Column(length = 64)
    private String id;

    @Column(nullable = false, length = 160)
    private String name;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 32)
    private DataProvenance provenance = DataProvenance.SYNTHETIC;

    @Column(nullable = false)
    private boolean active;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "building_count", nullable = false)
    private int buildingCount;

    public ImportDataset() {}

    public ImportDataset(String id, String name, DataProvenance provenance,
                         boolean active, Instant createdAt, int buildingCount) {
        this.id = id;
        this.name = name;
        this.provenance = provenance;
        this.active = active;
        this.createdAt = createdAt;
        this.buildingCount = buildingCount;
    }

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public DataProvenance getProvenance() { return provenance; }
    public void setProvenance(DataProvenance p) { this.provenance = p; }
    public boolean isActive() { return active; }
    public void setActive(boolean active) { this.active = active; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public int getBuildingCount() { return buildingCount; }
    public void setBuildingCount(int buildingCount) { this.buildingCount = buildingCount; }
}
