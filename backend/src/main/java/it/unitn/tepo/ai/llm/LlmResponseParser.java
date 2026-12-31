package it.unitn.tepo.ai.llm;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import it.unitn.tepo.domain.Objective;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;

// Converte la risposta dell'LLM in strutture validate. Accetta JSON dentro
// blocchi markdown o circondato da testo: estrae il primo oggetto bilanciato
// e tollera virgole finali. Se non c'è JSON utilizzabile, solleva un errore
// con messaggio semplice: il dettaglio tecnico resta nei log del chiamante.
@Component
public class LlmResponseParser {

    private final ObjectMapper objectMapper;

    public LlmResponseParser(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    public LlmRawProposal parse(String rawText) {
        return parseAs(rawText, LlmRawProposal.class);
    }

    public <T> T parseAs(String rawText, Class<T> type) {
        String json = extractJsonObject(rawText);
        if (json == null) {
            throw new LlmClientException(LlmClientException.Kind.MALFORMED_RESPONSE,
                    "La risposta del provider non era utilizzabile");
        }
        try {
            return objectMapper.readValue(json, type);
        } catch (JsonProcessingException first) {
            // Ultimo tentativo locale: virgole finali prima di } o ].
            String repaired = json.replaceAll(",\\s*([}\\]])", "$1");
            try {
                return objectMapper.readValue(repaired, type);
            } catch (JsonProcessingException ex) {
                throw new LlmClientException(LlmClientException.Kind.MALFORMED_RESPONSE,
                        "La risposta del provider non era utilizzabile", ex);
            }
        }
    }

    // Primo oggetto JSON bilanciato nel testo, rispettando stringhe ed escape.
    static String extractJsonObject(String rawText) {
        if (rawText == null || rawText.isBlank()) return null;
        int start = rawText.indexOf('{');
        if (start < 0) return null;
        int depth = 0;
        boolean inString = false;
        boolean escaped = false;
        for (int i = start; i < rawText.length(); i++) {
            char c = rawText.charAt(i);
            if (inString) {
                if (escaped) escaped = false;
                else if (c == '\\') escaped = true;
                else if (c == '"') inString = false;
                continue;
            }
            if (c == '"') inString = true;
            else if (c == '{') depth++;
            else if (c == '}') {
                depth--;
                if (depth == 0) return rawText.substring(start, i + 1);
            }
        }
        return null;
    }

    // Estrae l'enum Objective, restituendo null se assente o non riconosciuto.
    public Objective parseObjective(String raw) {
        if (raw == null || raw.isBlank()) return null;
        try {
            return Objective.valueOf(raw.strip().toUpperCase());
        } catch (IllegalArgumentException ex) {
            return null;
        }
    }

    // Filtra gli ID escludendo quelli non presenti nell'insieme dei candidati.
    public List<String> filterValidIds(List<String> ids, Set<String> validIds) {
        if (ids == null) return List.of();
        List<String> out = new ArrayList<>();
        for (String id : ids) {
            if (id != null && validIds.contains(id)) out.add(id);
        }
        return out;
    }
}
