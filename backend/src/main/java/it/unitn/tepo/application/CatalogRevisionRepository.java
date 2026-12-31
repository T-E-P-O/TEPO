package it.unitn.tepo.application;

import it.unitn.tepo.domain.CatalogRevision;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface CatalogRevisionRepository extends JpaRepository<CatalogRevision, Integer> {

    @Modifying
    @Query("UPDATE CatalogRevision c SET c.revision = c.revision + 1 WHERE c.id = :id")
    int incrementRevision(@Param("id") int id);
}
