package it.unitn.tepo.api;

import com.fasterxml.jackson.databind.ObjectMapper;
import it.unitn.tepo.ai.AiAssistant;
import it.unitn.tepo.ai.AiChatService;
import it.unitn.tepo.ai.ResultExplainer;
import it.unitn.tepo.ai.llm.AiConfigService;
import it.unitn.tepo.ai.llm.LlmClient;
import it.unitn.tepo.ai.llm.LlmClientException;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

// Stato e test AI: la chiave finta non compare mai nelle risposte serializzate.
class AiControllerTest {

    private static final String FAKE_KEY = "chiave-finta-di-test-1234";

    private AiConfigService.EffectiveConfig config() {
        return new AiConfigService.EffectiveConfig("openrouter",
                "https://openrouter.ai/api/v1", "openai/gpt-4o-mini", FAKE_KEY,
                "db", true, true, "1234");
    }

    @Test
    void statusNeverContainsKey() throws Exception {
        AiConfigService service = Mockito.mock(AiConfigService.class);
        when(service.effective()).thenReturn(config());
        when(service.masterKeyConfigured()).thenReturn(true);
        when(service.savedConfigs()).thenReturn(java.util.List.of(
                new AiConfigService.SavedConfig(1L, "openrouter", "Principale",
                        "https://openrouter.ai/api/v1", "openai/gpt-4o-mini",
                        true, "1234", true, true, java.time.Instant.now())));
        AiController controller = new AiController(
                Mockito.mock(AiAssistant.class), Mockito.mock(AiChatService.class),
                Mockito.mock(ResultExplainer.class),
                service, "token-finto");

        String json = new ObjectMapper().writeValueAsString(controller.status());
        assertFalse(json.contains(FAKE_KEY));
        assertTrue(json.contains("1234"));
        assertTrue(json.contains("openrouter"));
        assertTrue(json.contains("\"configSource\":\"db\""));
        assertTrue(json.contains("\"savedConfigs\""));
        assertTrue(json.contains("\"active\":true"));
        assertTrue(json.contains("\"label\":\"Principale\""));
        assertTrue(json.contains("\"id\":1"));
    }

    @Test
    void connectionTestFailureIsStructuredAndKeyFree() throws Exception {
        AiConfigService service = Mockito.mock(AiConfigService.class);
        when(service.candidate(Mockito.any())).thenReturn(config());
        LlmClient failing = new LlmClient() {
            @Override
            public String complete(String systemPrompt, String userPrompt) {
                throw new LlmClientException(LlmClientException.Kind.HTTP_ERROR,
                        "Errore HTTP dal provider LLM: 401");
            }

            @Override
            public String complete(String systemPrompt, String userPrompt,
                                   AiConfigService.EffectiveConfig cfg, int timeoutSeconds) {
                return complete(systemPrompt, userPrompt);
            }
        };
        AiController statusController = new AiController(
                Mockito.mock(AiAssistant.class), Mockito.mock(AiChatService.class),
                Mockito.mock(ResultExplainer.class),
                service, "token-finto");
        AiAdminController admin = new AiAdminController(service, failing, statusController);

        AiAdminController.AiTestResponse result = admin.test(
                new AiAdminController.AiConfigRequest(null, "openrouter", "Principale",
                        "https://openrouter.ai/api/v1", "openai/gpt-4o-mini", FAKE_KEY, true, true));
        assertFalse(result.ok());
        assertEquals("provider_error", result.kind());
        String json = new ObjectMapper().writeValueAsString(result);
        assertFalse(json.contains(FAKE_KEY));
    }
}
