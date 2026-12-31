package it.unitn.tepo.api;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import it.unitn.tepo.ai.AiAssistant;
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
    private final AiConfigService configService;
    private final boolean adminWriteEnabled;

    public AiController(AiAssistant assistant, AiConfigService configService,
                        @Value("${tepo.admin.token:}") String adminToken) {
        this.assistant = assistant;
        this.configService = configService;
        this.adminWriteEnabled = adminToken != null && !adminToken.isBlank();
    }

    // Traduce testo libero in una proposta di scenario; l'applicazione resta in mano all'operatore.
    @PostMapping("/propose")
    public ScenarioProposal propose(@Valid @RequestBody AiProposalRequest request) {
        return assistant.propose(request.text());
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
            notes.add("Fallback al rule-based in caso di errore.");
            notes.add(config.aggregateOnly()
                    ? "Verso il provider vanno solo dati mascherati e aggregati; il testo libero dell'operatore viene inviato così com'è."
                    : "Attenzione: invio dati non aggregati attivo da impostazioni amministratore.");
        } else {
            notes.add("Provider LLM non configurato: l'assistente usa un motore deterministico locale.");
            notes.add("Le risposte sono generate da regole, non da un modello linguistico.");
            notes.add(adminWriteEnabled
                    ? "Un amministratore può attivare l'LLM dalla pagina Impostazioni AI."
                    : "Impostazioni AI in sola lettura: token amministratore non configurato sul server.");
            if (config.keyConfigured() && !configService.masterKeyConfigured()) {
                notes.add("Chiave salvata ma TEPO_AI_MASTER_KEY assente sul server: impossibile usarla.");
            }
        }
        if ("env".equals(config.source())) {
            notes.add("Configurazione da variabili d'ambiente: ha precedenza su quella salvata da UI.");
        }
        return new AiStatusResponse(llmConfigured, llmConfigured ? "llm" : "rule-based", notes,
                config.provider(), config.model(), config.endpoint(), config.keyConfigured(),
                config.keyLast4(), config.source(), config.aggregateOnly(),
                configService.masterKeyConfigured(), adminWriteEnabled);
    }

    @JsonIgnoreProperties(ignoreUnknown = false)
    public record AiProposalRequest(
            @NotBlank(message = "Il testo della richiesta non può essere vuoto")
            @Size(max = 2000, message = "Il testo non può superare 2000 caratteri")
            String text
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
            boolean adminWriteEnabled
    ) {}
}
