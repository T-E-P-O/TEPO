package it.unitn.tepo.api;

import it.unitn.tepo.application.SensitivityService;
import it.unitn.tepo.domain.Objective;
import it.unitn.tepo.optimization.ScenarioConstraint;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;

// Analisi di sensibilità sul budget: nessuna persistenza, ogni chiamata è isolata.
@RestController
@RequestMapping("/api/sensitivity")
public class SensitivityController {

    private final SensitivityService sensitivityService;

    public SensitivityController(SensitivityService sensitivityService) {
        this.sensitivityService = sensitivityService;
    }

    @PostMapping("/{scenarioId}/budget")
    public ResponseEntity<SensitivityService.Result> budget(
            @PathVariable String scenarioId,
            @Valid @RequestBody Request request) {

        SensitivityService.Result r = sensitivityService.analyze(
                scenarioId,
                request.baseBudgetCents(),
                request.objective(),
                Set.copyOf(request.candidateOptionIds()),
                constraints(request),
                request.pointsOrDefault(),
                request.minFactorOrDefault(),
                request.maxFactorOrDefault()
        );
        return ResponseEntity.ok(r);
    }

    // Stessi vincoli accettati dall'ottimizzazione principale (ScenarioController).
    private static List<ScenarioConstraint> constraints(Request request) {
        if (request.maxNumber() != null && request.maxNumber() < 0) {
            throw new IllegalArgumentException("maxNumber non puo essere negativo");
        }
        List<ScenarioConstraint> constraints = new ArrayList<>();
        if (request.incompatibilities() != null) {
            for (var pair : request.incompatibilities()) {
                constraints.add(new ScenarioConstraint.IncompatibilityConstraint(
                        pairElement(pair, 0, "incompatibilities"),
                        pairElement(pair, 1, "incompatibilities")));
            }
        }
        if (request.prerequisites() != null) {
            for (var pair : request.prerequisites()) {
                constraints.add(new ScenarioConstraint.PrerequisiteConstraint(
                        pairElement(pair, 0, "prerequisites"),
                        pairElement(pair, 1, "prerequisites")));
            }
        }
        if (request.maxNumber() != null && request.maxNumberOptionIds() != null
                && !request.maxNumberOptionIds().isEmpty()) {
            constraints.add(new ScenarioConstraint.MaxNumberConstraint(
                    request.maxNumber(), request.maxNumberOptionIds()));
        }
        return constraints;
    }

    private static String pairElement(List<String> pair, int index, String field) {
        if (pair == null || pair.size() < 2 || pair.get(index) == null || pair.get(index).isBlank()) {
            throw new IllegalArgumentException(field + ": ogni coppia deve contenere due identificativi validi");
        }
        return pair.get(index);
    }

    public record Request(
            @Min(value = 0, message = "baseBudgetCents non può essere negativo")
            long baseBudgetCents,

            @NotNull(message = "objective obbligatorio")
            Objective objective,

            @NotEmpty(message = "candidateOptionIds non può essere vuoto")
            List<String> candidateOptionIds,

            @Min(value = SensitivityService.POINTS_MIN, message = "points >= 3")
            @Max(value = SensitivityService.POINTS_MAX, message = "points <= 51")
            Integer points,

            Double minFactor,
            Double maxFactor,

            List<List<String>> incompatibilities,
            List<List<String>> prerequisites,
            Integer maxNumber,
            List<String> maxNumberOptionIds
    ) {
        int pointsOrDefault()         { return points == null ? 11 : points; }
        double minFactorOrDefault()   { return minFactor == null ? 0.5 : minFactor; }
        double maxFactorOrDefault()   { return maxFactor == null ? 1.5 : maxFactor; }
    }
}