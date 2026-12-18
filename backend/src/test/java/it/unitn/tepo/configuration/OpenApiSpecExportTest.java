package it.unitn.tepo.configuration;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.nio.file.Files;
import java.nio.file.Path;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

// Genera oas3.yaml dalla specifica runtime. Eseguito in CI con
// -Dtepo.export.oas3=true; il file prodotto e committato nella radice del
// repository come specifica di consegna.
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@EnabledIfSystemProperty(named = "tepo.export.oas3", matches = "true")
class OpenApiSpecExportTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void exportOpenApiYaml() throws Exception {
        String yaml = mockMvc.perform(get("/v3/api-docs.yaml"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        Path out = Path.of("target", "oas3.yaml");
        Files.createDirectories(out.getParent());
        Files.writeString(out, yaml);
    }
}
