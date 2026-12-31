package it.unitn.tepo.api;

import it.unitn.tepo.application.OptimizationService;
import it.unitn.tepo.domain.Objective;
import it.unitn.tepo.optimization.OptimizationResult;
import it.unitn.tepo.optimization.ScenarioConstraint;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.*;

@RestController
@RequestMapping("/api/scenarios")
public class ScenarioController {

    private final OptimizationService optimizationService;

    public ScenarioController(OptimizationService optimizationService) {
        this.optimizationService = optimizationService;
    }

    @GetMapping("/ping")
    public Map<String, String> ping() {
        return Map.of("status", "ok");
    }

    @PostMapping("/{id}/optimize")
    public ResponseEntity<OptimizationResult> optimize(
            @PathVariable String id,
            @RequestBody OptimizeRequest request) {

        if (request.candidateOptionIds() == null || request.candidateOptionIds().isEmpty()) {
            throw new IllegalArgumentException("candidateOptionIds obbligatorio e non vuoto");
        }
        if (request.objective() == null) {
            throw new IllegalArgumentException("objective obbligatorio");
        }
        if (request.budgetCents() < 0) {
            throw new IllegalArgumentException("budgetCents non puo essere negativo");
        }
        if (request.maxNumber() != null && request.maxNumber() < 0) {
            throw new IllegalArgumentException("maxNumber non puo essere negativo");
        }

        List<ScenarioConstraint> constraints = new ArrayList<>();
        if (request.incompatibilities() != null) {
            for (var pair : request.incompatibilities()) {
                constraints.add(new ScenarioConstraint.IncompatibilityConstraint(
                        pairFirst(pair, "incompatibilities"), pairSecond(pair, "incompatibilities")));
            }
        }
        if (request.prerequisites() != null) {
            for (var pair : request.prerequisites()) {
                constraints.add(new ScenarioConstraint.PrerequisiteConstraint(
                        pairFirst(pair, "prerequisites"), pairSecond(pair, "prerequisites")));
            }
        }
        if (request.maxNumber() != null && request.maxNumberOptionIds() != null
                && !request.maxNumberOptionIds().isEmpty()) {
            constraints.add(new ScenarioConstraint.MaxNumberConstraint(
                    request.maxNumber(), request.maxNumberOptionIds()));
        }
        // RF-07: include/exclude solo tra i candidati (validati poi contro il catalogo nel servizio).
        Set<String> candidates = new HashSet<>(request.candidateOptionIds());
        Set<String> included = validatedIds(request.includeOptionIds(), "includeOptionIds", candidates);
        Set<String> excluded = validatedIds(request.excludeOptionIds(), "excludeOptionIds", candidates);
        for (String optionId : included) {
            if (excluded.contains(optionId)) {
                throw new IllegalArgumentException(
                        "includeOptionIds ed excludeOptionIds non possono contenere lo stesso intervento: " + optionId);
            }
        }
        included.forEach(optionId -> constraints.add(new ScenarioConstraint.IncludeConstraint(optionId)));
        excluded.forEach(optionId -> constraints.add(new ScenarioConstraint.ExcludeConstraint(optionId)));

        OptimizationResult result = optimizationService.optimize(
                id,
                request.budgetCents(),
                request.objective(),
                constraints,
                new HashSet<>(request.candidateOptionIds())
        );
        return ResponseEntity.ok(result);
    }

    private static Set<String> validatedIds(List<String> ids, String field, Set<String> candidates) {
        Set<String> result = new LinkedHashSet<>();
        if (ids == null) return result;
        for (String id : ids) {
            if (id == null || id.isBlank()) {
                throw new IllegalArgumentException(field + ": ogni identificativo deve essere valido");
            }
            if (!candidates.contains(id)) {
                throw new IllegalArgumentException(field + ": intervento non tra i candidati: " + id);
            }
            result.add(id);
        }
        return result;
    }

    private static String pairFirst(List<String> pair, String field) {
        return pairElement(pair, 0, field);
    }

    private static String pairSecond(List<String> pair, String field) {
        return pairElement(pair, 1, field);
    }

    private static String pairElement(List<String> pair, int index, String field) {
        if (pair == null || pair.size() < 2 || pair.get(index) == null || pair.get(index).isBlank()) {
            throw new IllegalArgumentException(field + ": ogni coppia deve contenere due identificativi validi");
        }
        return pair.get(index);
    }

    public record OptimizeRequest(
            long budgetCents,
            Objective objective,
            List<String> candidateOptionIds,
            List<List<String>> incompatibilities,
            List<List<String>> prerequisites,
            Integer maxNumber,
            List<String> maxNumberOptionIds,
            List<String> includeOptionIds,
            List<String> excludeOptionIds
    ) {}
}