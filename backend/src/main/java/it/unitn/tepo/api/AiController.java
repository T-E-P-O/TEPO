package it.unitn.tepo.api;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import it.unitn.tepo.ai.AiAssistant;
import it.unitn.tepo.ai.AiChatService;
import it.unitn.tepo.ai.ResultExplainer;
import it.unitn.tepo.ai.ScenarioProposal;
import it.unitn.tepo.ai.llm.AiConfigService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.*;

import java.util.ArrayList;
import java.util.List;

@RestController
@RequestMapping("/api/ai")
public class AiController {

    private final AiAssistant assistant;
    private final AiChatService chatService;
    private final ResultExplainer explainer;
    private final AiConfigService configService;
    private final boolean adminWriteEnabled;

    public AiController(AiAssistant assistant, AiChatService chatService,
                        ResultExplainer explainer,
                        AiConfigService configService,
                        @Value("${tepo.admin.token:}") String adminToken) {
        this.assistant = assistant;
        this.chatService = chatService;
        this.explainer = explainer;
        this.configService = configService;
        this.adminWriteEnabled = adminToken != null && !adminToken.isBlank();
    }

    // Traduce testo libero in una proposta di scenario; l'applicazione resta in mano all'operatore.
    @PostMapping("/propose")
    public ScenarioProposal propose(@Valid @RequestBody AiProposalRequest request) {
        return assistant.propose(request.text());
    }

    // Chat assistente: instrada per intento (saluto/generale, parametri,
    // spiegazione da snapshot, rifiuto trabocchetto). Nessuna scheda
    // proposta per saluti e domande non parametriche.
    @PostMapping("/chat")
    public AiChatService.ChatAnswer chat(@Valid @RequestBody AiChatRequest request) {
        return chatService.chat(request.text(), request.runId());
    }

    // Spiega un risultato già calcolato citando solo lo snapshot del run.
    @PostMapping("/explain")
    public ResultExplainer.ExplanationAnswer explain(
            @Valid @RequestBody AiExplainRequest request) {
        return explainer.explain(request.runId(), request.question());
    }

    // Stato AI senza segreti: provider, modello, chiave configurata si/no e ultimi 4 al massimo.
    @GetMapping("/status")
    public AiStatusResponse status() {
        AiConfigService.EffectiveConfig config = configService.effective();
        boolean llmConfigured = config.llmUsable();
        List<String> notes = new ArrayList<>();
        if (llmConfigured) {
            notes.add("Provider LLM attivo: " + config.provider() + ", modello " + config.model() + ".");
            notes.add("Le proposte LLM richiedono sempre approvazione umana.");
            notes.add("Se il provider non risponde, l'assistente usa le regole locali e lo dichiara.");
            notes.add(config.aggregateOnly()
                    ? "Verso il provider vanno solo dati mascherati e aggregati; il testo libero dell'operatore viene inviato così com'è."
                    : "Attenzione: invio dati non aggregati attivo da impostazioni amministratore.");
        } else {
            notes.add("Nessun provider AI attivo: l'assistente usa le regole locali.");
            notes.add("Le risposte sono calcolate dai dati salvati, senza un modello linguistico.");
            notes.add(adminWriteEnabled
                    ? "Un amministratore può attivare l'LLM dalla pagina Impostazioni AI."
                    : "Impostazioni AI in sola lettura: token amministratore non configurato sul server.");
            if (config.keyConfigured() && !configService.masterKeyConfigured()) {
                notes.add("Chiave salvata ma non utilizzabile: manca la chiave di cifratura sul server.");
            }
        }
        if ("env".equals(config.source())) {
            notes.add("Configurazione da variabili d'ambiente: ha precedenza su quella salvata da UI.");
        }
        return new AiStatusResponse(llmConfigured, llmConfigured ? "llm" : "rule-based", notes,
                config.provider(), config.model(), config.endpoint(), config.keyConfigured(),
                config.keyLast4(), config.source(), config.aggregateOnly(),
                configService.masterKeyConfigured(), adminWriteEnabled,
                configService.savedConfigs().stream()
                        .map(c -> new AiSavedConfigResponse(c.id(), c.provider(), c.label(),
                                c.endpoint(),
                                c.model(), c.keyConfigured(), c.keyLast4(),
                                c.aggregateOnly(), c.active()))
                        .toList());
    }

    @JsonIgnoreProperties(ignoreUnknown = false)
    public record AiProposalRequest(
            @NotBlank(message = "Il testo della richiesta non può essere vuoto")
            @Size(max = 2000, message = "Il testo non può superare 2000 caratteri")
            String text
    ) {}

    @JsonIgnoreProperties(ignoreUnknown = false)
    public record AiChatRequest(
            @NotBlank(message = "Il messaggio non può essere vuoto")
            @Size(max = 2000, message = "Il messaggio non può superare 2000 caratteri")
            String text,
            @Size(max = 128, message = "Identificativo risultato non valido")
            String runId
    ) {}

    @JsonIgnoreProperties(ignoreUnknown = false)
    public record AiExplainRequest(
            @NotBlank(message = "Risultato mancante: esegui prima un'ottimizzazione")
            @Size(max = 128, message = "Identificativo risultato non valido")
            String runId,
            @NotBlank(message = "La domanda non può essere vuota")
            @Size(max = 2000, message = "La domanda non può superare 2000 caratteri")
            String question
    ) {}

    public record AiSavedConfigResponse(
            Long id,
            String provider,
            String label,
            String endpoint,
            String model,
            boolean keyConfigured,
            String keyLast4,
            boolean aggregateOnly,
            boolean active
    ) {}

    public record AiStatusResponse(
            boolean llmConfigured,
            String activeProvider,
            List<String> notes,
            String provider,
            String model,
            String endpoint,
            boolean keyConfigured,
            String keyLast4,
            String configSource,
            boolean aggregateOnly,
            boolean masterKeyConfigured,
            boolean adminWriteEnabled,
            List<AiSavedConfigResponse> savedConfigs
    ) {}
}
