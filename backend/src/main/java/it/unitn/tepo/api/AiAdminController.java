package it.unitn.tepo.api;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import it.unitn.tepo.ai.llm.AiConfigService;
import it.unitn.tepo.ai.llm.LlmClient;
import it.unitn.tepo.ai.llm.LlmClientException;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

// Impostazioni AI: scritture protette da AdminTokenFilter su /api/admin/**.
// La chiave entra write-only e non viene mai restituita.
@RestController
@RequestMapping("/api/admin/ai-config")
public class AiAdminController {

    private static final int TEST_TIMEOUT_SECONDS = 10;

    private final AiConfigService configService;
    private final LlmClient llmClient;
    private final AiController aiController;

    public AiAdminController(AiConfigService configService, LlmClient llmClient,
                             AiController aiController) {
        this.configService = configService;
        this.llmClient = llmClient;
        this.aiController = aiController;
    }

    @PutMapping
    public AiController.AiStatusResponse save(@Valid @RequestBody AiConfigRequest request) {
        configService.save(request.toCommand());
        return aiController.status();
    }

    // Cambio configurazione attiva con una azione, senza reinserire la chiave.
    // L'identificativo distingue più configurazioni dello stesso provider.
    @PostMapping("/{id}/activate")
    public AiController.AiStatusResponse activate(@PathVariable Long id) {
        configService.activate(id);
        return aiController.status();
    }

    // Rimozione di una sola configurazione salvata.
    @DeleteMapping("/{id}")
    public AiController.AiStatusResponse remove(@PathVariable Long id) {
        configService.remove(id);
        return aiController.status();
    }

    // Test esplicito con timeout breve: esito strutturato, chiave mai esposta.
    @PostMapping("/test")
    public AiTestResponse test(@Valid @RequestBody(required = false) AiConfigRequest request) {
        AiConfigService.EffectiveConfig candidate = configService.candidate(
                request == null ? null : request.toCommand());
        if (!candidate.llmUsable()) {
            return new AiTestResponse(false, "not_configured",
                    "Configurazione incompleta: servono provider, modello e chiave (Ollama escluso).",
                    candidate.provider(), candidate.model());
        }
        try {
            llmClient.complete("Rispondi solo: ok", "Verifica connessione TEPO",
                    candidate, TEST_TIMEOUT_SECONDS);
            configService.audit("CONNECTION_TEST", "admin", candidate.provider(),
                    candidate.model(), "esito=ok");
            return new AiTestResponse(true, "ok",
                    "Connessione riuscita: il provider ha risposto.",
                    candidate.provider(), candidate.model());
        } catch (LlmClientException ex) {
            String kind = switch (ex.getKind()) {
                case TIMEOUT -> "timeout";
                case HTTP_ERROR -> "provider_error";
                case NOT_CONFIGURED -> "not_configured";
                case NETWORK -> "network_error";
                case MALFORMED_RESPONSE -> "malformed_response";
            };
            configService.audit("CONNECTION_TEST", "admin", candidate.provider(),
                    candidate.model(), "esito=" + kind);
            return new AiTestResponse(false, kind,
                    ex.getMessage() + ". L'assistente resta con le regole locali.",
                    candidate.provider(), candidate.model());
        }
    }

    @JsonIgnoreProperties(ignoreUnknown = false)
    public record AiConfigRequest(
            Long id,
            @NotBlank(message = "Provider mancante")
            @Size(max = 64, message = "Provider non valido")
            String provider,
            @Size(max = 80, message = "Etichetta troppo lunga")
            String label,
            @Size(max = 512, message = "Endpoint troppo lungo")
            String endpoint,
            @NotBlank(message = "Modello mancante")
            @Size(max = 256, message = "Modello troppo lungo")
            String model,
            @Size(max = 512, message = "Chiave API troppo lunga")
            String apiKey,
            Boolean aggregateOnly,
            Boolean activate
    ) {
        AiConfigService.SaveCommand toCommand() {
            return new AiConfigService.SaveCommand(id, provider, label, endpoint, model,
                    apiKey, aggregateOnly, activate == null || activate);
        }
    }

    public record AiTestResponse(boolean ok, String kind, String message,
                                 String provider, String model) {}
}
