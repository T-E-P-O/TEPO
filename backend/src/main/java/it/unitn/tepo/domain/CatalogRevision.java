package it.unitn.tepo.domain;

import jakarta.persistence.*;

// Contatore di revisione del catalogo: riga singola, incrementata a ogni scrittura sul catalogo.
@Entity
@Table(name = "catalog_revision")
public class CatalogRevision {

    @Id
    private int id;

    @Column(nullable = false)
    private long revision;

    public CatalogRevision() {}

    public CatalogRevision(int id, long revision) {
        this.id = id;
        this.revision = revision;
    }

    public int getId() { return id; }
    public void setId(int id) { this.id = id; }
    public long getRevision() { return revision; }
    public void setRevision(long revision) { this.revision = revision; }
}
