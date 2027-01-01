package it.unitn.tepo.configuration;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.Operation;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.info.License;
import io.swagger.v3.oas.models.media.Content;
import io.swagger.v3.oas.models.media.MediaType;
import io.swagger.v3.oas.models.media.Schema;
import io.swagger.v3.oas.models.responses.ApiResponse;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import io.swagger.v3.oas.models.servers.Server;
import org.springdoc.core.customizers.OpenApiCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

// Contratto API: oas3.yaml nella radice del repository è la specifica
// versionata (spec-first). Questa configurazione allinea la specifica
// generata a runtime allo stesso contratto: autenticazione delle scritture,
// risposte di errore RFC 7807, esempi sui dati demo sintetici. Il test
// OpenApiContractTest confronta le due superfici e fallisce in caso di drift.
@Configuration
public class OpenApiConfig {

    // Operazioni protette da AdminTokenFilter: scritture del catalogo e
    // metodi distruttivi. Letture, calcolo e proposta AI restano pubblici.
    private static final Set<String> PROTECTED = Set.of(
            "POST /api/buildings",
            "PUT /api/buildings/{id}",
            "DELETE /api/buildings/{id}",
            "POST /api/interventions",
            "POST /api/imports/buildings/validate",
            "POST /api/imports/buildings/commit",
            "GET /api/imports/datasets",
            "POST /api/imports/datasets/{id}/activate",
            "DELETE /api/imports/datasets/{id}",
            "PUT /api/admin/ai-config",
            "POST /api/admin/ai-config/test",
            "POST /api/admin/ai-config/{id}/activate",
            "DELETE /api/admin/ai-config/{id}");

    private static final Map<String, String> OPERATION_IDS = Map.ofEntries(
            Map.entry("GET /api/buildings", "listBuildings"),
            Map.entry("POST /api/buildings", "createBuilding"),
            Map.entry("GET /api/buildings/{id}", "getBuilding"),
            Map.entry("PUT /api/buildings/{id}", "updateBuilding"),
            Map.entry("DELETE /api/buildings/{id}", "deleteBuilding"),
            Map.entry("GET /api/interventions", "listInterventions"),
            Map.entry("POST /api/interventions", "createIntervention"),
            Map.entry("GET /api/interventions/{id}", "getIntervention"),
            Map.entry("GET /api/intervention-types", "listInterventionTypes"),
            Map.entry("GET /api/map/buildings", "listMapBuildings"),
            Map.entry("GET /api/scenarios/ping", "ping"),
            Map.entry("POST /api/scenarios/{id}/optimize", "optimizeScenario"),
            Map.entry("POST /api/sensitivity/{scenarioId}/budget", "budgetSensitivity"),
            Map.entry("POST /api/ai/propose", "proposeScenario"),
            Map.entry("POST /api/ai/chat", "chatWithAssistant"),
            Map.entry("POST /api/ai/explain", "explainResult"),
            Map.entry("GET /api/ai/status", "aiStatus"),
            Map.entry("PUT /api/admin/ai-config", "saveAiConfig"),
            Map.entry("POST /api/admin/ai-config/test", "testAiConfig"),
            Map.entry("POST /api/admin/ai-config/{id}/activate", "activateAiConfig"),
            Map.entry("DELETE /api/admin/ai-config/{id}", "removeAiConfig"),
            Map.entry("POST /api/imports/buildings/validate", "validateBuildingImport"),
            Map.entry("POST /api/imports/buildings/commit", "commitBuildingImport"),
            Map.entry("GET /api/imports/datasets", "listImportDatasets"),
            Map.entry("POST /api/imports/datasets/{id}/activate", "activateImportDataset"),
            Map.entry("DELETE /api/imports/datasets/{id}", "deleteImportDataset"),
            Map.entry("GET /api/runs", "listRuns"),
            Map.entry("GET /api/runs/{id}", "getRun"),
            Map.entry("GET /api/runs/scenario/{scenarioId}", "listRunsByScenario"));

    private static final Map<String, String> SUMMARIES = Map.ofEntries(
            Map.entry("GET /api/buildings", "Elenca gli edifici del catalogo"),
            Map.entry("POST /api/buildings", "Crea un edificio (token amministratore)"),
            Map.entry("GET /api/buildings/{id}", "Dettaglio di un edificio"),
            Map.entry("PUT /api/buildings/{id}", "Aggiorna un edificio (token amministratore)"),
            Map.entry("DELETE /api/buildings/{id}", "Elimina un edificio (token amministratore)"),
            Map.entry("GET /api/interventions", "Elenca gli interventi, filtrabili per edificio"),
            Map.entry("POST /api/interventions", "Crea un intervento (token amministratore)"),
            Map.entry("GET /api/interventions/{id}", "Dettaglio di un intervento"),
            Map.entry("GET /api/intervention-types", "Elenca i tipi di intervento"),
            Map.entry("GET /api/map/buildings", "Edifici per la vista mappa"),
            Map.entry("GET /api/scenarios/ping", "Controllo di vitalità del servizio"),
            Map.entry("POST /api/scenarios/{id}/optimize", "Ottimizza il portafoglio dello scenario"),
            Map.entry("POST /api/sensitivity/{scenarioId}/budget", "Analisi di sensibilità sul budget"),
            Map.entry("POST /api/ai/propose", "Propone uno scenario da testo libero (revisione umana)"),
            Map.entry("POST /api/ai/chat", "Chat assistente con instradamento per intento: saluti e domande generali, parametri, spiegazione da snapshot"),
            Map.entry("POST /api/ai/explain", "Spiega un risultato citando solo lo snapshot del run"),
            Map.entry("GET /api/ai/status", "Stato dell'integrazione AI"),
            Map.entry("PUT /api/admin/ai-config", "Salva una configurazione AI (nuova o in modifica per id), chiave write-only; più chiavi dello stesso provider, rifiutata solo la chiave identica già salvata (token amministratore)"),
            Map.entry("POST /api/admin/ai-config/test", "Verifica connessione al provider AI (token amministratore)"),
            Map.entry("POST /api/admin/ai-config/{id}/activate", "Rende attiva una configurazione AI salvata (token amministratore)"),
            Map.entry("DELETE /api/admin/ai-config/{id}", "Rimuove una configurazione AI salvata (token amministratore)"),
            Map.entry("POST /api/imports/buildings/validate", "Valida un CSV di edifici senza scrivere (token amministratore)"),
            Map.entry("POST /api/imports/buildings/commit", "Importa un CSV di edifici (token amministratore)"),
            Map.entry("GET /api/imports/datasets", "Elenca import salvati e dataset attivo, demo sintetica inclusa (token amministratore)"),
            Map.entry("POST /api/imports/datasets/{id}/activate", "Attiva un import salvato o torna alla demo con id demo (token amministratore)"),
            Map.entry("DELETE /api/imports/datasets/{id}", "Rimuove un import salvato; se attivo si torna alla demo (token amministratore)"),
            Map.entry("GET /api/runs", "Elenca i run di ottimizzazione (audit)"),
            Map.entry("GET /api/runs/{id}", "Dettaglio di un run con snapshot immutabile"),
            Map.entry("GET /api/runs/scenario/{scenarioId}", "Run di uno scenario, dal più recente"));

    private static final Map<String, String> TAGS = Map.of(
            "building-controller", "Edifici",
            "intervention-controller", "Interventi",
            "map-controller", "Mappa",
            "scenario-controller", "Scenari",
            "sensitivity-controller", "Sensibilità",
            "ai-controller", "Assistente AI",
            "ai-admin-controller", "Assistente AI",
            "import-controller", "Importazione",
            "audit-controller", "Audit");

    @Bean
    public OpenAPI tepoOpenApi() {
        return new OpenAPI()
                .info(new Info()
                        .title("TEPO — Trento Energy Portfolio Optimizer")
                        .description("API REST per il Decision Support System di selezione di portafogli energetici. "
                                + "Dataset demo sintetico. L'AI propone. L'utente confronta. Il Comune decide. "
                                + "Le scritture del catalogo richiedono l'intestazione X-Admin-Token; "
                                + "gli errori sono ProblemDetail RFC 7807 (application/problem+json).")
                        .version("0.1.0")
                        .license(new License().name("Progetto accademico — Università di Trento")))
                .servers(List.of(
                        new Server().url("https://tepo.onrender.com").description("Demo pubblica (dati sintetici)"),
                        new Server().url("http://localhost:8080").description("Sviluppo locale")));
    }

    @Bean
    public OpenApiCustomizer tepoContractCustomizer() {
        return openApi -> {
            Components components = openApi.getComponents() == null
                    ? new Components() : openApi.getComponents();
            openApi.setComponents(components);
            components.addSecuritySchemes("adminToken", new SecurityScheme()
                    .type(SecurityScheme.Type.APIKEY)
                    .in(SecurityScheme.In.HEADER)
                    .name("X-Admin-Token")
                    .description("Token amministratore (variabile TEPO_ADMIN_TOKEN sul server). "
                            + "Senza token configurato le scritture sono disabilitate (403)."));
            components.addSchemas("ProblemDetail", problemDetailSchema());
            tightenRequestSchemas(components);

            openApi.getPaths().forEach((path, item) -> item.readOperationsMap().forEach((method, operation) -> {
                String key = method.name() + " " + path;
                if (OPERATION_IDS.containsKey(key)) operation.setOperationId(OPERATION_IDS.get(key));
                if (SUMMARIES.containsKey(key)) operation.setSummary(SUMMARIES.get(key));
                if (operation.getTags() != null) {
                    operation.setTags(operation.getTags().stream()
                            .map(tag -> TAGS.getOrDefault(tag, tag)).toList());
                }
                normalizeContent(operation);
                addErrorResponses(key, path, operation);
                addExample(key, operation);
            }));
        };
    }

    private static Schema<?> problemDetailSchema() {
        Schema<?> schema = new Schema<>().type("object")
                .description("Errore RFC 7807 restituito da GlobalExceptionHandler e AdminTokenFilter.");
        schema.addProperty("type", new Schema<>().type("string").format("uri")
                .example("https://tepo.onrender.com/problems/400"));
        schema.addProperty("title", new Schema<>().type("string").example("Richiesta non valida"));
        schema.addProperty("status", new Schema<>().type("integer").format("int32").example(400));
        schema.addProperty("detail", new Schema<>().type("string")
                .example("candidateOptionIds obbligatorio e non vuoto"));
        schema.addProperty("instance", new Schema<>().type("string").example("/api/scenarios/demo/optimize"));
        schema.addProperty("timestamp", new Schema<>().type("string").format("date-time"));
        return schema;
    }

    // Vincoli già applicati dai controller ma non dichiarati dai record.
    @SuppressWarnings({"rawtypes", "unchecked"})
    private static void tightenRequestSchemas(Components components) {
        Map<String, Schema> schemas = components.getSchemas();
        if (schemas == null) return;
        Schema optimize = schemas.get("OptimizeRequest");
        if (optimize != null) {
            optimize.setRequired(List.of("budgetCents", "objective", "candidateOptionIds"));
            Schema budget = (Schema) optimize.getProperties().get("budgetCents");
            if (budget != null) budget.setMinimum(java.math.BigDecimal.ZERO);
        }
        Schema sensitivity = schemas.get("Request");
        if (sensitivity != null) {
            sensitivity.setRequired(List.of("baseBudgetCents", "objective", "candidateOptionIds"));
        }
        Schema csv = schemas.get("CsvPayload");
        if (csv != null) csv.setRequired(List.of("content"));
        Schema ai = schemas.get("AiProposalRequest");
        if (ai != null && ai.getProperties() != null) {
            Schema text = (Schema) ai.getProperties().get("text");
            if (text != null) text.setMinLength(1);
        }
    }

    private static void normalizeContent(Operation operation) {
        operation.getResponses().values().forEach(response -> {
            Content content = response.getContent();
            if (content != null && content.containsKey("*/*")) {
                content.addMediaType("application/json", content.remove("*/*"));
            }
        });
    }

    private static void addErrorResponses(String key, String path, Operation operation) {
        var responses = operation.getResponses();
        if ("DELETE /api/buildings/{id}".equals(key)) {
            responses.remove("200");
            responses.addApiResponse("204", new ApiResponse().description("Edificio eliminato"));
        }
        if (path.equals("/api/buildings/{id}")) {
            responses.addApiResponse("404", new ApiResponse().description("Edificio non trovato"));
        }
        if (key.equals("POST /api/ai/explain")
                || key.equals("POST /api/ai/chat")
                || key.equals("POST /api/admin/ai-config/{id}/activate")
                || key.equals("DELETE /api/admin/ai-config/{id}")) {
            responses.addApiResponse("404", problemResponse("Non trovato"));
        }
        if (key.equals("POST /api/imports/datasets/{id}/activate")
                || key.equals("DELETE /api/imports/datasets/{id}")) {
            responses.addApiResponse("404", problemResponse("Import salvato non trovato"));
            responses.addApiResponse("409", problemResponse(
                    "Operazione bloccata: interventi collegati o ID già nel catalogo"));
        }
        if (key.equals("DELETE /api/imports/datasets/{id}")) {
            responses.addApiResponse("400", problemResponse(
                    "Il dataset demo sintetico non si rimuove"));
        }
        if (operation.getRequestBody() != null) {
            if (key.equals("POST /api/imports/buildings/validate")) {
                responses.addApiResponse("400", new ApiResponse()
                        .description("CSV non valido o header mancanti: anteprima con errori per riga")
                        .content(jsonContent("ImportPreview")));
            } else if (key.equals("POST /api/imports/buildings/commit")) {
                responses.addApiResponse("400", new ApiResponse()
                        .description("CSV non valido o header mancanti: nessuna riga importata")
                        .content(new Content().addMediaType("application/json", new MediaType()
                                .schema(new Schema<>().type("object")
                                        .addProperty("error", new Schema<>().type("string"))
                                        .addProperty("inserted", new Schema<>().type("integer"))
                                        .addProperty("skipped", new Schema<>().type("integer"))))));
            } else {
                responses.addApiResponse("400", problemResponse("Richiesta non valida"));
            }
        }
        if (PROTECTED.contains(key)) {
            operation.addSecurityItem(new SecurityRequirement().addList("adminToken"));
            responses.addApiResponse("401", problemResponse("Token amministratore mancante o errato"));
            responses.addApiResponse("403", problemResponse(
                    "Scrittura disabilitata: token amministratore non configurato sul server"));
        }
        responses.addApiResponse("500", problemResponse("Errore interno"));
    }

    private static ApiResponse problemResponse(String description) {
        return new ApiResponse().description(description)
                .content(new Content().addMediaType("application/problem+json",
                        new MediaType().schema(new Schema<>().$ref("ProblemDetail"))));
    }

    private static Content jsonContent(String schemaName) {
        return new Content().addMediaType("application/json",
                new MediaType().schema(new Schema<>().$ref(schemaName)));
    }

    // Esempi tratti dal dataset demo sintetico (DemoDataLoader): BLD-001, OPT-001.
    private static void addExample(String key, Operation operation) {
        if (operation.getRequestBody() == null || operation.getRequestBody().getContent() == null) return;
        MediaType media = operation.getRequestBody().getContent().get("application/json");
        if (media == null) return;
        switch (key) {
            case "POST /api/scenarios/{id}/optimize" -> media.example(example(
                    "budgetCents", 20_000_000, "objective", "ENERGY_SAVING",
                    "candidateOptionIds", List.of("OPT-001", "OPT-002", "OPT-021"),
                    "includeOptionIds", List.of("OPT-001"), "excludeOptionIds", List.of()));
            case "POST /api/sensitivity/{scenarioId}/budget" -> media.example(example(
                    "baseBudgetCents", 20_000_000, "objective", "ENERGY_SAVING",
                    "candidateOptionIds", List.of("OPT-001", "OPT-002", "OPT-021"),
                    "points", 11, "minFactor", 0.5, "maxFactor", 1.5));
            case "POST /api/ai/propose" -> media.example(example(
                    "text", "Budget 200000 euro, massimizza il risparmio energetico sulle scuole"));
            case "POST /api/imports/buildings/validate", "POST /api/imports/buildings/commit" ->
                    media.example(example("content",
                            "id,name,address,municipality,latitude,longitude,buildingType,surfaceM2\n"
                                    + "BLD-099,Scuola demo 99,Via Esempio 1,Trento,46.0704,11.1212,Scuola,2400\n"));
            case "POST /api/buildings" -> media.example(example(
                    "id", "BLD-001", "name", "Scuola demo 1", "address", "Via Verdi 10, Trento",
                    "municipality", "Trento", "latitude", 46.0704, "longitude", 11.1212,
                    "buildingType", "Scuola", "surfaceM2", 2400, "provenance", "SYNTHETIC"));
            default -> { }
        }
    }

    private static Map<String, Object> example(Object... pairs) {
        Map<String, Object> map = new LinkedHashMap<>();
        for (int i = 0; i < pairs.length; i += 2) map.put((String) pairs[i], pairs[i + 1]);
        return map;
    }
}
