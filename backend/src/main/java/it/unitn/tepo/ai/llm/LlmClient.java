package it.unitn.tepo.ai.llm;

// Client LLM minimale: prompt di sistema e utente, restituisce il testo o LlmClientException.
public interface LlmClient {

    // Invia il prompt con la configurazione effettiva corrente.
    String complete(String systemPrompt, String userPrompt);

    // Invia il prompt con una configurazione esplicita (test di connessione).
    default String complete(String systemPrompt, String userPrompt,
                            AiConfigService.EffectiveConfig config, int timeoutSeconds) {
        return complete(systemPrompt, userPrompt);
    }
}
