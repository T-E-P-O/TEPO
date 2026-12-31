package it.unitn.tepo.api;

import it.unitn.tepo.application.BuildingRepository;
import it.unitn.tepo.application.ImportDatasetService;
import it.unitn.tepo.domain.Building;
import it.unitn.tepo.domain.DataProvenance;
import it.unitn.tepo.domain.ImportDataset;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.io.IOException;
import java.io.StringReader;
import java.net.URI;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.*;

// Import CSV edifici: nessun valore malformato viene convertito; gli scarti non vengono scritti.
@RestController
@RequestMapping("/api/imports")
public class ImportController {

    private static final Set<String> REQUIRED_HEADERS = Set.of(
            "id", "name", "address", "municipality",
            "latitude", "longitude", "buildingType", "surfaceM2"
    );

    private final BuildingRepository buildingRepo;
    private final ImportDatasetService datasetService;

    public ImportController(BuildingRepository b, ImportDatasetService datasetService) {
        this.buildingRepo = b;
        this.datasetService = datasetService;
    }

    // Lista import salvati con stato e data, dataset demo sintetico incluso.
    // Lettura protetta da token come le scritture: nomi e date di import con
    // dati reali non sono pubblici. Nessun segreto nella risposta.
    @GetMapping("/datasets")
    public ImportDatasetService.DatasetState listDatasets() {
        return datasetService.state();
    }

    @PostMapping("/datasets/{id}/activate")
    public ImportDatasetService.DatasetState activateDataset(@PathVariable String id) {
        return datasetService.activate(id);
    }

    @DeleteMapping("/datasets/{id}")
    public ImportDatasetService.DatasetState deleteDataset(@PathVariable String id) {
        return datasetService.delete(id);
    }

    @ExceptionHandler(NoSuchElementException.class)
    public ResponseEntity<ProblemDetail> handleNotFound(NoSuchElementException ex) {
        return problem(HttpStatus.NOT_FOUND, "Import salvato non trovato", ex.getMessage());
    }

    @ExceptionHandler(IllegalStateException.class)
    public ResponseEntity<ProblemDetail> handleConflict(IllegalStateException ex) {
        return problem(HttpStatus.CONFLICT, "Operazione bloccata", ex.getMessage());
    }

    private static ResponseEntity<ProblemDetail> problem(HttpStatus status, String title,
                                                         String detail) {
        ProblemDetail body = ProblemDetail.forStatusAndDetail(status, detail);
        body.setTitle(title);
        body.setType(URI.create("https://tepo.onrender.com/problems/" + status.value()));
        return ResponseEntity.status(status).body(body);
    }

    @PostMapping("/buildings/validate")
    public ResponseEntity<ImportPreview> validateBuildings(@RequestBody CsvPayload payload) {
        List<ImportRow> rows = new ArrayList<>();
        int valid = 0, invalid = 0;

        CSVParser parser;
        try {
            parser = parseCsv(payload.content());
        } catch (IOException | IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(new ImportPreview(0, 0, List.of(
                    new ImportRow(0, "", List.of("CSV non valido: " + ex.getMessage()))
            )));
        }

        if (!parser.getHeaderNames().containsAll(REQUIRED_HEADERS)) {
            Set<String> missing = new HashSet<>(REQUIRED_HEADERS);
            missing.removeAll(parser.getHeaderNames());
            return ResponseEntity.badRequest().body(new ImportPreview(0, 0, List.of(
                    new ImportRow(0, "", List.of("Header mancanti: " + missing))
            )));
        }

        for (CSVRecord record : parser) {
            List<String> errors = validateBuildingRecord(record);
            String id = safeGet(record, "id");
            if (errors.isEmpty()) valid++; else invalid++;
            rows.add(new ImportRow((int) record.getRecordNumber(), id, errors));
        }

        return ResponseEntity.ok(new ImportPreview(valid, invalid, rows));
    }

    @PostMapping("/buildings/commit")
    public ResponseEntity<Map<String, Object>> commitBuildings(@RequestBody CsvPayload payload) {
        // Provenienza dichiarata dall'operatore: mai dedotta. Dati reali
        // solo con autorizzazione alla pubblicazione dichiarata esplicitamente.
        DataProvenance provenance;
        try {
            provenance = parseProvenance(payload.provenance());
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of(
                    "error", ex.getMessage(), "inserted", 0, "skipped", 0));
        }
        if (provenance == DataProvenance.REAL
                && !Boolean.TRUE.equals(payload.publicationAuthorized())) {
            return ResponseEntity.badRequest().body(Map.of(
                    "error", "Dati reali: serve l'autorizzazione alla pubblicazione "
                            + "dichiarata esplicitamente, import annullato",
                    "inserted", 0, "skipped", 0));
        }
        String datasetName = payload.name() == null || payload.name().isBlank()
                ? "Import edifici " + LocalDate.now(ZoneOffset.UTC)
                : payload.name().trim();
        if (datasetName.length() > 160) {
            return ResponseEntity.badRequest().body(Map.of(
                    "error", "Nome import troppo lungo (massimo 160 caratteri)",
                    "inserted", 0, "skipped", 0));
        }

        int skipped = 0;
        List<Map<String, Object>> skippedDetails = new ArrayList<>();
        List<Building> accepted = new ArrayList<>();
        Set<String> seenIds = new HashSet<>();

        CSVParser parser;
        try {
            parser = parseCsv(payload.content());
        } catch (IOException | IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of(
                    "error", "CSV non valido: " + ex.getMessage(),
                    "inserted", 0,
                    "skipped", 0
            ));
        }

        if (!parser.getHeaderNames().containsAll(REQUIRED_HEADERS)) {
            return ResponseEntity.badRequest().body(Map.of(
                    "error", "Header mancanti",
                    "inserted", 0,
                    "skipped", 0
            ));
        }

        for (CSVRecord record : parser) {
            List<String> errors = validateBuildingRecord(record);
            String id = safeGet(record, "id");
            if (!id.isEmpty() && !seenIds.add(id)) {
                errors = new ArrayList<>(errors);
                errors.add("ID duplicato nel CSV");
            }
            if (!errors.isEmpty()) {
                skipped++;
                skippedDetails.add(Map.of(
                        "row", record.getRecordNumber(),
                        "id", id,
                        "errors", errors
                ));
                continue;
            }

            accepted.add(new Building(
                    id,
                    safeGet(record, "name"),
                    safeGet(record, "address"),
                    safeGet(record, "municipality"),
                    requireDouble(record, "latitude"),
                    requireDouble(record, "longitude"),
                    safeGet(record, "buildingType"),
                    requireDouble(record, "surfaceM2"),
                    null, null, null,
                    provenance
            ));
        }

        Map<String, Object> body = new LinkedHashMap<>();
        if (accepted.isEmpty()) {
            body.put("inserted", 0);
            body.put("skipped", skipped);
            body.put("datasetId", null);
            if (!skippedDetails.isEmpty()) {
                body.put("skippedDetails", skippedDetails);
            }
            return ResponseEntity.ok(body);
        }

        ImportDataset dataset;
        try {
            dataset = datasetService.createAndActivate(datasetName, provenance, accepted);
        } catch (IllegalStateException ex) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of(
                    "error", ex.getMessage(), "inserted", 0, "skipped", skipped));
        }
        body.put("inserted", accepted.size());
        body.put("skipped", skipped);
        body.put("datasetId", dataset.getId());
        body.put("datasetName", dataset.getName());
        body.put("activeDatasetId", dataset.getId());
        if (!skippedDetails.isEmpty()) {
            body.put("skippedDetails", skippedDetails);
        }
        return ResponseEntity.ok(body);
    }

    private static DataProvenance parseProvenance(String value) {
        if (value == null || value.isBlank()) {
            // Compatibilità con i client precedenti: erano dichiarati sintetici.
            return DataProvenance.SYNTHETIC;
        }
        return switch (value.trim().toUpperCase(Locale.ROOT)) {
            case "REAL" -> DataProvenance.REAL;
            case "SYNTHETIC" -> DataProvenance.SYNTHETIC;
            default -> throw new IllegalArgumentException(
                    "Provenienza non valida: usare REAL o SYNTHETIC");
        };
    }

    // Funzioni di supporto

    private CSVParser parseCsv(String content) throws IOException {
        if (content == null || content.isBlank()) {
            throw new IllegalArgumentException("Contenuto CSV mancante o vuoto");
        }
        String cleaned = content.startsWith("\uFEFF") ? content.substring(1) : content;
        cleaned = cleaned.replace("\r\n", "\n").replace("\r", "\n");

        CSVFormat format = CSVFormat.DEFAULT.builder()
                .setHeader()
                .setSkipHeaderRecord(true)
                .setIgnoreEmptyLines(true)
                .setTrim(true)
                .setIgnoreSurroundingSpaces(true)
                .build();

        return CSVParser.parse(new StringReader(cleaned), format);
    }

    private List<String> validateBuildingRecord(CSVRecord record) {
        List<String> errors = new ArrayList<>();

        String id = safeGet(record, "id");
        if (id.isEmpty()) {
            errors.add("ID mancante");
        } else if (buildingRepo.existsById(id)) {
            errors.add("ID già esistente nel catalogo");
        }

        if (safeGet(record, "name").isEmpty())        errors.add("Nome mancante");
        if (safeGet(record, "address").isEmpty())     errors.add("Indirizzo mancante");
        if (safeGet(record, "municipality").isEmpty())errors.add("Comune mancante");
        if (safeGet(record, "buildingType").isEmpty())errors.add("Tipo edificio mancante");

        if (tryParseDouble(safeGet(record, "latitude")) == null)
            errors.add("Latitudine non valida");
        if (tryParseDouble(safeGet(record, "longitude")) == null)
            errors.add("Longitudine non valida");

        Double surface = tryParseDouble(safeGet(record, "surfaceM2"));
        if (surface == null) {
            errors.add("Superficie non valida");
        } else if (surface <= 0.0) {
            errors.add("Superficie deve essere > 0");
        }

        return errors;
    }

    private String safeGet(CSVRecord record, String column) {
        try {
            String v = record.get(column);
            return v == null ? "" : v.trim();
        } catch (Exception e) {
            return "";
        }
    }

    // Estrae un double obbligatorio: guard difensivo, il chiamante ha già validato la riga.
    private double requireDouble(CSVRecord record, String column) {
        Double v = tryParseDouble(safeGet(record, column));
        if (v == null) {
            throw new IllegalArgumentException(
                    "Campo '" + column + "' non valido alla riga " + record.getRecordNumber());
        }
        return v;
    }

    // Tenta il parsing; restituisce null se il valore è assente o malformato.
    private Double tryParseDouble(String s) {
        if (s == null || s.isEmpty()) return null;
        try {
            return Double.parseDouble(s);
        } catch (NumberFormatException e) {
            try {
                return Double.parseDouble(s.replace(',', '.'));
            } catch (NumberFormatException e2) {
                return null;
            }
        }
    }

    public record CsvPayload(String content, String name, String provenance,
                             Boolean publicationAuthorized) {
        public CsvPayload(String content) {
            this(content, null, null, null);
        }
    }
    public record ImportRow(int rowNumber, String id, List<String> errors) {}
    public record ImportPreview(int valid, int invalid, List<ImportRow> rows) {}
}