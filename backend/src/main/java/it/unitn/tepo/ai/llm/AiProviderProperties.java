package it.unitn.tepo.ai.llm;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "tepo.ai")
public class AiProviderProperties {

    // Abilita il provider LLM da ambiente. La configurazione da UI (db) funziona
    // anche senza questo flag; l'ambiente, se presente, ha precedenza sul db.
    private boolean enabled = false;

    // Nome provider da ambiente (preset noto o "custom"); vuoto = dedotto dall'endpoint.
    private String provider = "";

    // Master key per cifrare a riposo la chiave salvata da UI (TEPO_AI_MASTER_KEY).
    private String masterKey = "";

    // Solo dati aggregati/mascherati verso il provider (default sicuro).
    private boolean aggregateOnly = true;

    // URL completo dell'endpoint compatibile OpenAI (chat/completions).
    private String endpoint = "https://api.openai.com/v1/chat/completions";

    // Nome del modello.
    private String model = "gpt-4o-mini";

    // Chiave API letta dall'ambiente, mai committata.
    private String apiKey = "";

    // Timeout per la richiesta HTTP, in secondi.
    private int timeoutSeconds = 20;

    // Numero massimo di token generati.
    private int maxTokens = 512;

    // Se true, in caso di errore LLM il servizio torna alle regole locali con un avviso.
    private boolean fallbackOnError = true;

    // Lunghezza massima del testo utente accettato.
    private int maxInputLength = 2000;

    // Temperatura bassa per ottenere risposte deterministiche.
    private double temperature = 0.2;

    public boolean isEnabled() { return enabled; }
    public void setEnabled(boolean enabled) { this.enabled = enabled; }
    public String getProvider() { return provider; }
    public void setProvider(String provider) { this.provider = provider; }
    public String getMasterKey() { return masterKey; }
    public void setMasterKey(String masterKey) { this.masterKey = masterKey; }
    public boolean isAggregateOnly() { return aggregateOnly; }
    public void setAggregateOnly(boolean aggregateOnly) { this.aggregateOnly = aggregateOnly; }
    public String getEndpoint() { return endpoint; }
    public void setEndpoint(String endpoint) { this.endpoint = endpoint; }
    public String getModel() { return model; }
    public void setModel(String model) { this.model = model; }
    public String getApiKey() { return apiKey; }
    public void setApiKey(String apiKey) { this.apiKey = apiKey; }
    public int getTimeoutSeconds() { return timeoutSeconds; }
    public void setTimeoutSeconds(int timeoutSeconds) { this.timeoutSeconds = timeoutSeconds; }
    public int getMaxTokens() { return maxTokens; }
    public void setMaxTokens(int maxTokens) { this.maxTokens = maxTokens; }
    public boolean isFallbackOnError() { return fallbackOnError; }
    public void setFallbackOnError(boolean fallbackOnError) { this.fallbackOnError = fallbackOnError; }
    public int getMaxInputLength() { return maxInputLength; }
    public void setMaxInputLength(int maxInputLength) { this.maxInputLength = maxInputLength; }
    public double getTemperature() { return temperature; }
    public void setTemperature(double temperature) { this.temperature = temperature; }

    // Configurazione da ambiente presente: chiave impostata, oppure flag esplicito
    // (caso Ollama locale senza chiave). In entrambi i casi l'env vince sul db.
    public boolean isEnvConfigured() {
        return (apiKey != null && !apiKey.isBlank()) || enabled;
    }

    public boolean isConfigured() {
        return isEnvConfigured();
    }
}