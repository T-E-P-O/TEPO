package it.unitn.tepo.application;

import it.unitn.tepo.domain.CatalogRevision;
import org.junit.jupiter.api.Test;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

// Contatore di revisione del catalogo: lettura, inizializzazione e incremento (TEPO#33).
class CatalogRevisionServiceTest {

    @Test
    void revisioneCorrenteDallaRigaSingola() {
        CatalogRevisionRepository repo = mock(CatalogRevisionRepository.class);
        when(repo.findById(1)).thenReturn(Optional.of(new CatalogRevision(1, 7)));
        assertEquals(7L, new CatalogRevisionService(repo).currentRevision());
    }

    @Test
    void revisioneInizializzataA1SeLaRigaManca() {
        CatalogRevisionRepository repo = mock(CatalogRevisionRepository.class);
        when(repo.findById(1)).thenReturn(Optional.empty());
        when(repo.save(any())).thenAnswer(inv -> inv.getArgument(0));
        assertEquals(1L, new CatalogRevisionService(repo).currentRevision());
    }

    @Test
    void bumpIncrementaLaRigaSingola() {
        CatalogRevisionRepository repo = mock(CatalogRevisionRepository.class);
        when(repo.incrementRevision(1)).thenReturn(1);
        new CatalogRevisionService(repo).bump();
        verify(repo).incrementRevision(1);
    }
}
