package it.unitn.tepo.domain;

import jakarta.persistence.*;

// Copia salvata di un edificio importato: resta anche quando il dataset
// non è attivo e non è nel catalogo, cosi riattivarlo non richiede il CSV.
@Entity
@Table(name = "import_dataset_buildings",
        uniqueConstraints = @UniqueConstraint(columnNames = {"dataset_id", "building_id"}))
public class ImportDatasetBuilding {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "dataset_id", nullable = false, length = 64)
    private String datasetId;

    @Column(name = "building_id", nullable = false, length = 64)
    private String buildingId;

    @Column(nullable = false)
    private String name;

    private String address;
    private String municipality;
    private double latitude;
    private double longitude;

    @Column(name = "building_type")
    private String buildingType;

    @Column(name = "surface_m2")
    private Double surfaceM2;

    @Column(name = "annual_energy_consumption_kwh")
    private Double annualEnergyConsumptionKwh;

    @Column(name = "annual_energy_cost_eur")
    private Double annualEnergyCostEur;

    @Column(name = "annual_co2_kg")
    private Double annualCo2Kg;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 32)
    private DataProvenance provenance = DataProvenance.SYNTHETIC;

    public ImportDatasetBuilding() {}

    public static ImportDatasetBuilding fromBuilding(String datasetId, Building b) {
        ImportDatasetBuilding copy = new ImportDatasetBuilding();
        copy.datasetId = datasetId;
        copy.buildingId = b.getId();
        copy.name = b.getName();
        copy.address = b.getAddress();
        copy.municipality = b.getMunicipality();
        copy.latitude = b.getLatitude();
        copy.longitude = b.getLongitude();
        copy.buildingType = b.getBuildingType();
        copy.surfaceM2 = b.getSurfaceM2();
        copy.annualEnergyConsumptionKwh = b.getAnnualEnergyConsumptionKwh();
        copy.annualEnergyCostEur = b.getAnnualEnergyCostEur();
        copy.annualCo2Kg = b.getAnnualCo2Kg();
        copy.provenance = b.getProvenance();
        return copy;
    }

    public Building toBuilding() {
        return new Building(buildingId, name, address, municipality, latitude, longitude,
                buildingType, surfaceM2, annualEnergyConsumptionKwh, annualEnergyCostEur,
                annualCo2Kg, provenance);
    }

    public Long getId() { return id; }
    public String getDatasetId() { return datasetId; }
    public void setDatasetId(String datasetId) { this.datasetId = datasetId; }
    public String getBuildingId() { return buildingId; }
    public void setBuildingId(String buildingId) { this.buildingId = buildingId; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public String getAddress() { return address; }
    public void setAddress(String address) { this.address = address; }
    public String getMunicipality() { return municipality; }
    public void setMunicipality(String municipality) { this.municipality = municipality; }
    public double getLatitude() { return latitude; }
    public void setLatitude(double latitude) { this.latitude = latitude; }
    public double getLongitude() { return longitude; }
    public void setLongitude(double longitude) { this.longitude = longitude; }
    public String getBuildingType() { return buildingType; }
    public void setBuildingType(String buildingType) { this.buildingType = buildingType; }
    public Double getSurfaceM2() { return surfaceM2; }
    public void setSurfaceM2(Double surfaceM2) { this.surfaceM2 = surfaceM2; }
    public Double getAnnualEnergyConsumptionKwh() { return annualEnergyConsumptionKwh; }
    public void setAnnualEnergyConsumptionKwh(Double v) { this.annualEnergyConsumptionKwh = v; }
    public Double getAnnualEnergyCostEur() { return annualEnergyCostEur; }
    public void setAnnualEnergyCostEur(Double v) { this.annualEnergyCostEur = v; }
    public Double getAnnualCo2Kg() { return annualCo2Kg; }
    public void setAnnualCo2Kg(Double v) { this.annualCo2Kg = v; }
    public DataProvenance getProvenance() { return provenance; }
    public void setProvenance(DataProvenance p) { this.provenance = p; }
}
