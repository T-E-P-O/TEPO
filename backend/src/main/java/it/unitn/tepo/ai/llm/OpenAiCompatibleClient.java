package it.unitn.tepo.ai.llm;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.net.SocketTimeoutException;
import java.net.http.HttpClient;
import java.net.http.HttpClient.Redirect;
import java.time.Duration;

// Client per endpoint compatibili OpenAI: configurazione risolta a ogni chiamata
// (salvataggio da UI senza riavvio), redirect mai seguiti, mai chiave o prompt nei log.
public class OpenAiCompatibleClient implements LlmClient {

    private static final Logger log = LoggerFactory.getLogger(OpenAiCompatibleClient.class);

    private final AiProviderProperties props;
    private final AiConfigService configService;
    private final ObjectMapper objectMapper;

    public OpenAiCompatibleClient(AiProviderProperties props, AiConfigService configService,
                                  ObjectMapper objectMapper) {
        this.props = props;
        this.configService = configService;
        this.objectMapper = objectMapper;
    }

    @Override
    public String complete(String systemPrompt, String userPrompt) {
        return complete(systemPrompt, userPrompt, configService.effective(),
                props.getTimeoutSeconds());
    }

    @Override
    public String complete(String systemPrompt, String userPrompt,
                           AiConfigService.EffectiveConfig config, int timeoutSeconds) {
        if (config == null || !config.llmUsable()) {
            throw new LlmClientException(LlmClientException.Kind.NOT_CONFIGURED,
                    "Provider LLM non configurato (chiave o modello mancanti).");
        }
        AiProviders.validateForCall(config.endpoint());

        ObjectNode body = objectMapper.createObjectNode();
        body.put("model", config.model());
        body.put("temperature", props.getTemperature());
        body.put("max_tokens", props.getMaxTokens());
        ArrayNode messages = body.putArray("messages");
        ObjectNode sys = messages.addObject();
        sys.put("role", "system");
        sys.put("content", systemPrompt);
        ObjectNode usr = messages.addObject();
        usr.put("role", "user");
        usr.put("content", userPrompt);

        HttpClient http = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .followRedirects(Redirect.NEVER)
                .build();
        org.springframework.http.client.JdkClientHttpRequestFactory factory =
                new org.springframework.http.client.JdkClientHttpRequestFactory(http);
        factory.setReadTimeout(Duration.ofSeconds(Math.max(1, timeoutSeconds)));
        RestClient client = RestClient.builder().requestFactory(factory).build();

        try {
            RestClient.RequestBodySpec request = client.post()
                    .uri(AiProviders.chatCompletionsUrl(config.endpoint()))
                    .contentType(MediaType.APPLICATION_JSON);
            if (config.apiKey() != null && !config.apiKey().isBlank()) {
                request = request.header("Authorization", "Bearer " + config.apiKey());
            }
            String raw = request.body(body.toString()).retrieve().body(String.class);
            return extractContent(raw);
        } catch (RestClientResponseException ex) {
            log.warn("LLM HTTP error status={} provider={} model={}",
                    ex.getStatusCode().value(), config.provider(), config.model());
            throw new LlmClientException(LlmClientException.Kind.HTTP_ERROR,
                    "Errore HTTP dal provider LLM: " + ex.getStatusCode().value(), ex);
        } catch (ResourceAccessException ex) {
            boolean timeout = hasCause(ex, SocketTimeoutException.class)
                    || hasCause(ex, java.net.http.HttpTimeoutException.class);
            log.warn("LLM access error kind={} provider={} model={}",
                    timeout ? "timeout" : "network", config.provider(), config.model());
            throw new LlmClientException(
                    timeout ? LlmClientException.Kind.TIMEOUT : LlmClientException.Kind.NETWORK,
                    timeout ? "Provider LLM: tempo di risposta scaduto"
                            : "Provider LLM non raggiungibile", ex);
        }
    }

    private String extractContent(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new LlmClientException(LlmClientException.Kind.MALFORMED_RESPONSE,
                    "Risposta LLM vuota");
        }
        try {
            JsonNode root = objectMapper.readTree(raw);
            JsonNode choices = root.path("choices");
            if (!choices.isArray() || choices.isEmpty()) {
                throw new LlmClientException(LlmClientException.Kind.MALFORMED_RESPONSE,
                        "Risposta LLM priva di 'choices'");
            }
            JsonNode content = choices.get(0).path("message").path("content");
            if (!content.isTextual()) {
                throw new LlmClientException(LlmClientException.Kind.MALFORMED_RESPONSE,
                        "Risposta LLM priva di 'message.content' testuale");
            }
            return content.asText();
        } catch (com.fasterxml.jackson.core.JsonProcessingException ex) {
            throw new LlmClientException(LlmClientException.Kind.MALFORMED_RESPONSE,
                    "Risposta LLM non è JSON valido", ex);
        }
    }

    private static boolean hasCause(Throwable t, Class<? extends Throwable> type) {
        while (t != null) {
            if (type.isInstance(t)) return true;
            t = t.getCause();
        }
        return false;
    }
}
