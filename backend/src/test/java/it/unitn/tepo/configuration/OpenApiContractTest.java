package it.unitn.tepo.configuration;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.yaml.snakeyaml.Yaml;

import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

// Guardia anti-drift del contratto API (#30): oas3.yaml versionato nella
// radice del repository deve descrivere le stesse operazioni, risposte,
// sicurezza e schemi della specifica generata a runtime. Se un endpoint
// cambia, questo test fallisce finché oas3.yaml non viene riallineato.
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class OpenApiContractTest {

    private static final Set<String> METHODS =
            Set.of("get", "post", "put", "patch", "delete");

    @Autowired
    private MockMvc mockMvc;

    @Test
    @SuppressWarnings("unchecked")
    void oas3VersionatoAllineatoAlRuntime() throws Exception {
        String json = mockMvc.perform(get("/v3/api-docs"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        JsonNode runtime = new ObjectMapper().readTree(json);

        Path spec = Path.of("..", "oas3.yaml");
        assertTrue(Files.exists(spec),
                "oas3.yaml non trovato in " + spec.toAbsolutePath()
                        + ": il test va eseguito dalla radice del repository (backend/)");
        Map<String, Object> versioned;
        try (InputStream in = Files.newInputStream(spec)) {
            versioned = new Yaml().load(in);
        }

        assertEquals(operations(runtime), operations(versioned),
                "Operazioni (metodo, percorso, operationId, risposte, sicurezza) diverse tra runtime e oas3.yaml");
        assertEquals(20, operations(versioned).size(),
                "Il contratto deve coprire i 20 endpoint degli 8 controller API");
        assertEquals(schemaProperties(runtime), schemaProperties(versioned),
                "Schemi o proprietà diverse tra runtime e oas3.yaml");

        JsonNode runtimeSecurity = runtime.path("components").path("securitySchemes");
        Map<String, Object> versionedComponents = (Map<String, Object>) versioned.get("components");
        Map<String, Object> versionedSecurity =
                (Map<String, Object>) versionedComponents.get("securitySchemes");
        assertTrue(runtimeSecurity.has("adminToken"), "Schema di sicurezza adminToken assente a runtime");
        assertTrue(versionedSecurity != null && versionedSecurity.containsKey("adminToken"),
                "Schema di sicurezza adminToken assente in oas3.yaml");
    }

    // Chiave: "METODO percorso"; valore: operationId + codici risposta + sicurezza.
    private static Map<String, String> operations(JsonNode root) {
        Map<String, String> result = new TreeMap<>();
        root.path("paths").fields().forEachRemaining(path ->
                path.getValue().fields().forEachRemaining(entry -> {
                    if (!METHODS.contains(entry.getKey())) return;
                    JsonNode operation = entry.getValue();
                    Set<String> codes = new TreeSet<>();
                    operation.path("responses").fieldNames().forEachRemaining(codes::add);
                    boolean secured = operation.has("security");
                    result.put(entry.getKey().toUpperCase() + " " + path.getKey(),
                            operation.path("operationId").asText() + " " + codes
                                    + (secured ? " adminToken" : ""));
                }));
        return result;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, String> operations(Map<String, Object> root) {
        Map<String, String> result = new TreeMap<>();
        Map<String, Object> paths = (Map<String, Object>) root.get("paths");
        paths.forEach((path, item) -> ((Map<String, Object>) item).forEach((method, value) -> {
            if (!METHODS.contains(method)) return;
            Map<String, Object> operation = (Map<String, Object>) value;
            Set<String> codes = new TreeSet<>();
            ((Map<String, Object>) operation.get("responses")).keySet()
                    .forEach(code -> codes.add(String.valueOf(code)));
            result.put(method.toUpperCase() + " " + path,
                    operation.get("operationId") + " " + codes
                            + (operation.containsKey("security") ? " adminToken" : ""));
        }));
        return result;
    }

    private static Map<String, Set<String>> schemaProperties(JsonNode root) {
        Map<String, Set<String>> result = new TreeMap<>();
        root.path("components").path("schemas").fields().forEachRemaining(schema -> {
            Set<String> properties = new TreeSet<>();
            schema.getValue().path("properties").fieldNames().forEachRemaining(properties::add);
            result.put(schema.getKey(), properties);
        });
        return result;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Set<String>> schemaProperties(Map<String, Object> root) {
        Map<String, Set<String>> result = new TreeMap<>();
        Map<String, Object> components = (Map<String, Object>) root.get("components");
        Map<String, Object> schemas = (Map<String, Object>) components.get("schemas");
        schemas.forEach((name, value) -> {
            Map<String, Object> schema = (Map<String, Object>) value;
            Map<String, Object> properties = (Map<String, Object>) schema.get("properties");
            result.put(name, properties == null ? Set.of() : new TreeSet<>(properties.keySet()));
        });
        return result;
    }
}
