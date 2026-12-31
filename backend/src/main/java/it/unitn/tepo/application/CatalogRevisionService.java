package it.unitn.tepo.application;

import it.unitn.tepo.domain.CatalogRevision;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

// Revisione del catalogo: identifica lo stato del catalogo usato da uno snapshot di run.
@Service
public class CatalogRevisionService {

    private static final int SINGLETON_ID = 1;

    private final CatalogRevisionRepository repository;

    public CatalogRevisionService(CatalogRevisionRepository repository) {
        this.repository = repository;
    }

    @Transactional
    public long currentRevision() {
        return repository.findById(SINGLETON_ID)
                .map(CatalogRevision::getRevision)
                .orElseGet(() -> repository.save(new CatalogRevision(SINGLETON_ID, 1)).getRevision());
    }

    @Transactional
    public void bump() {
        if (repository.incrementRevision(SINGLETON_ID) == 0) {
            repository.save(new CatalogRevision(SINGLETON_ID, 2));
        }
    }
}
