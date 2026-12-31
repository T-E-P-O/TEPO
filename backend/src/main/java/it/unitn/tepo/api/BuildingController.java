package it.unitn.tepo.api;

import it.unitn.tepo.application.BuildingRepository;
import it.unitn.tepo.application.CatalogRevisionService;
import it.unitn.tepo.domain.Building;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/buildings")
public class BuildingController {

    private final BuildingRepository repository;
    private final CatalogRevisionService catalogRevisionService;

    public BuildingController(BuildingRepository repository,
                              CatalogRevisionService catalogRevisionService) {
        this.repository = repository;
        this.catalogRevisionService = catalogRevisionService;
    }

    @GetMapping
    public List<Building> list() {
        return repository.findAll();
    }

    @GetMapping("/{id}")
    public ResponseEntity<Building> get(@PathVariable String id) {
        return repository.findById(id)
                .map(ResponseEntity::ok)
                .orElse(ResponseEntity.notFound().build());
    }

    @Transactional
    @PostMapping
    public Building create(@RequestBody Building building) {
        Building saved = repository.save(building);
        catalogRevisionService.bump();
        return saved;
    }

    @Transactional
    @PutMapping("/{id}")
    public ResponseEntity<Building> update(@PathVariable String id, @RequestBody Building building) {
        if (!repository.existsById(id)) return ResponseEntity.notFound().build();
        building.setId(id);
        Building saved = repository.save(building);
        catalogRevisionService.bump();
        return ResponseEntity.ok(saved);
    }

    @Transactional
    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable String id) {
        if (!repository.existsById(id)) return ResponseEntity.notFound().build();
        repository.deleteById(id);
        catalogRevisionService.bump();
        return ResponseEntity.noContent().build();
    }
}