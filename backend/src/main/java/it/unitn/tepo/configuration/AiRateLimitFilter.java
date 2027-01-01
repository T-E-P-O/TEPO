package it.unitn.tepo.configuration;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

// Limite sulle chiamate AI pubbliche: proteggono costo provider e demo da
// raffiche anonime. Finestra fissa in memoria, sufficiente per la singola
// istanza demo; in produzione va affiancato dal limite del gateway.
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 1)
public class AiRateLimitFilter extends OncePerRequestFilter {

    static final int MAX_PER_MINUTE = 20;
    private static final Set<String> LIMITED = Set.of(
            "/api/ai/chat", "/api/ai/propose", "/api/ai/explain");

    private record Window(long minute, AtomicInteger count) {}

    private final ConcurrentHashMap<String, Window> windows = new ConcurrentHashMap<>();

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {
        if (!"POST".equals(request.getMethod()) || !LIMITED.contains(request.getRequestURI())) {
            chain.doFilter(request, response);
            return;
        }
        long minute = Instant.now().getEpochSecond() / 60;
        Window window = windows.compute(clientKey(request), (key, current) ->
                current == null || current.minute() != minute
                        ? new Window(minute, new AtomicInteger())
                        : current);
        if (windows.size() > 10_000) {
            windows.entrySet().removeIf(entry -> entry.getValue().minute() != minute);
        }
        if (window.count().incrementAndGet() > MAX_PER_MINUTE) {
            response.setStatus(429);
            response.setHeader("Retry-After", "60");
            response.setContentType("application/problem+json");
            response.setCharacterEncoding(StandardCharsets.UTF_8.name());
            response.getWriter().write("{"
                    + "\"type\":\"https://tepo.onrender.com/problems/429\","
                    + "\"title\":\"Troppe richieste AI\","
                    + "\"status\":429,"
                    + "\"detail\":\"Limite di richieste AI raggiunto: riprova tra un minuto.\","
                    + "\"timestamp\":\"" + Instant.now() + "\""
                    + "}");
            return;
        }
        chain.doFilter(request, response);
    }

    private static String clientKey(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            return forwarded.split(",")[0].strip();
        }
        String remote = request.getRemoteAddr();
        return remote == null ? "sconosciuto" : remote;
    }
}
