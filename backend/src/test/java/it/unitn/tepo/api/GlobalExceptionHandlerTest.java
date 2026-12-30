package it.unitn.tepo.api;

import org.junit.jupiter.api.Test;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockHttpServletRequest;

import static org.junit.jupiter.api.Assertions.*;

class GlobalExceptionHandlerTest {

    private final GlobalExceptionHandler handler = new GlobalExceptionHandler();

    @Test
    void badRequestProducesRfc7807Problem() {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/scenarios/SCN/optimize");
        ResponseEntity<ProblemDetail> response =
                handler.handleBadRequest(new IllegalArgumentException("candidateOptionIds obbligatorio"), request);
        assertEquals(400, response.getStatusCode().value());
        ProblemDetail body = response.getBody();
        assertNotNull(body);
        assertEquals("Richiesta non valida", body.getTitle());
        assertEquals("candidateOptionIds obbligatorio", body.getDetail());
        assertEquals("/api/scenarios/SCN/optimize", body.getInstance().getPath());
        assertNotNull(body.getProperties().get("timestamp"));
    }

    @Test
    void exceptionWithoutMessageDoesNotBreakHandler() {
        ResponseEntity<ProblemDetail> response =
                handler.handleRuntime(new RuntimeException(), new MockHttpServletRequest());
        assertEquals(500, response.getStatusCode().value());
        assertNotNull(response.getBody());
        assertTrue(response.getBody().getDetail().contains("nessun dettaglio disponibile"));
    }

    @Test
    void blankMessageFallsBackToTitle() {
        ResponseEntity<ProblemDetail> response =
                handler.handleState(new IllegalStateException(""), new MockHttpServletRequest());
        assertEquals("Errore interno", response.getBody().getDetail());
    }
}
