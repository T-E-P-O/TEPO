package it.unitn.tepo.configuration;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.Set;

// Protegge le scritture che modificano il catalogo (import CSV, creazione
// di edifici e interventi) e i metodi distruttivi. Letture, ottimizzazione, analisi di sensibilita e proposta AI
// restano pubbliche: non modificano il catalogo e servono alla valutazione.
// Senza token configurato (TEPO_ADMIN_TOKEN) gli endpoint protetti sono
// disabilitati: la demo pubblica non accetta import anonimi.
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class AdminTokenFilter extends OncePerRequestFilter {

    private static final Logger log = LoggerFactory.getLogger(AdminTokenFilter.class);
    private static final Set<String> DESTRUCTIVE_METHODS = Set.of("PUT", "PATCH", "DELETE");

    private final String adminToken;

    public AdminTokenFilter(@Value("${tepo.admin.token:}") String adminToken) {
        this.adminToken = adminToken == null ? "" : adminToken.trim();
        if (this.adminToken.isEmpty()) {
            log.warn("TEPO_ADMIN_TOKEN non configurato: import, impostazioni admin e metodi distruttivi disabilitati");
        }
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {
        if (!isProtected(request)) {
            chain.doFilter(request, response);
            return;
        }
        if (adminToken.isEmpty()) {
            writeProblem(response, 403, "Scrittura disabilitata",
                    "Token amministratore non configurato sul server: import non disponibile");
            return;
        }
        String provided = request.getHeader("X-Admin-Token");
        if (provided == null || !constantTimeEquals(adminToken, provided.trim())) {
            writeProblem(response, 401, "Token amministratore richiesto",
                    "Per modificare il catalogo serve l'intestazione X-Admin-Token con il token amministratore");
            return;
        }
        chain.doFilter(request, response);
    }

    private boolean isProtected(HttpServletRequest request) {
        String path = request.getRequestURI();
        if (path == null || !path.startsWith("/api/")) {
            return false;
        }
        if (path.startsWith("/api/admin/")) {
            return true;
        }
        // Lista e gestione import salvati (#89): anche la lettura è protetta,
        // nomi e date di import con dati reali non sono pubblici.
        if (path.equals("/api/imports/datasets") || path.startsWith("/api/imports/datasets/")) {
            return true;
        }
        if (DESTRUCTIVE_METHODS.contains(request.getMethod())) {
            return true;
        }
        if (!"POST".equals(request.getMethod())) {
            return false;
        }
        return path.startsWith("/api/imports/")
                || path.equals("/api/buildings") || path.startsWith("/api/buildings/")
                || path.equals("/api/interventions") || path.startsWith("/api/interventions/");
    }

    private static boolean constantTimeEquals(String expected, String provided) {
        return MessageDigest.isEqual(
                expected.getBytes(StandardCharsets.UTF_8),
                provided.getBytes(StandardCharsets.UTF_8));
    }

    private void writeProblem(HttpServletResponse response, int status, String title, String detail)
            throws IOException {
        response.setStatus(status);
        response.setContentType("application/problem+json");
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        String body = "{"
                + "\"type\":\"https://tepo.onrender.com/problems/" + status + "\","
                + "\"title\":\"" + title + "\","
                + "\"status\":" + status + ","
                + "\"detail\":\"" + detail + "\","
                + "\"timestamp\":\"" + Instant.now() + "\""
                + "}";
        response.getWriter().write(body);
    }
}
