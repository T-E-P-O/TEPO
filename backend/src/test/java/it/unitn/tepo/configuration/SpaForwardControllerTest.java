package it.unitn.tepo.configuration;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.forwardedUrl;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(SpaForwardController.class)
@ActiveProfiles("test")
class SpaForwardControllerTest {

    @Autowired
    private MockMvc mockMvc;

    // Rotte client del router e alias italiani inoltrati dal controller.
    @ParameterizedTest
    @ValueSource(strings = {
            "/map", "/mappa", "/buildings", "/edifici", "/interventions", "/interventi",
            "/scenario", "/result", "/risultato", "/compare", "/confronto",
            "/sensitivity", "/sensibilita", "/import", "/ai-settings",
            "/assistente-ai", "/ai-assistant",
            "/buildings/BLD-001", "/ai-settings/dettaglio"
    })
    void forwardsSpaRoutesToIndexHtml(String route) throws Exception {
        mockMvc.perform(get(route))
                .andExpect(status().isOk())
                .andExpect(forwardedUrl("/index.html"));
    }

    // Anti-recidiva (#81): ogni rotta dichiarata nel router frontend deve
    // avere il forward qui, altrimenti apertura diretta e ricarica danno 404.
    @Test
    void everyFrontendRouteIsForwarded() throws Exception {
        Path mainTsx = List.of(
                        Path.of("../frontend/src/main.tsx"),
                        Path.of("frontend/src/main.tsx"))
                .stream().filter(Files::exists).findFirst()
                .orElseThrow(() -> new IllegalStateException("main.tsx non trovato"));
        var matcher = Pattern.compile("path=\"(/[^\"]*)\"")
                .matcher(Files.readString(mainTsx));
        var routes = matcher.results().map(m -> m.group(1)).distinct().toList();
        assertFalse(routes.isEmpty());
        for (String route : routes) {
            if (route.equals("/")) {
                continue; // la root serve gia index.html come welcome page
            }
            mockMvc.perform(get(route))
                    .andExpect(status().isOk())
                    .andExpect(forwardedUrl("/index.html"));
        }
    }

    @Test
    void unknownApiRouteIsNotMaskedBySpaFallback() throws Exception {
        mockMvc.perform(get("/api/inesistente"))
                .andExpect(status().isNotFound());
    }
}
