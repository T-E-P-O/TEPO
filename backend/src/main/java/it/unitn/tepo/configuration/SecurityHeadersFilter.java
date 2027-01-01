package it.unitn.tepo.configuration;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class SecurityHeadersFilter extends OncePerRequestFilter {
    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {
        response.setHeader("X-Content-Type-Options", "nosniff");
        // strict-origin-when-cross-origin: alle tile OSM/CARTO arriva solo
        // l'origine (https://tepo.onrender.com), mai percorso o query. Con
        // same-origin il referrer cross-origin era assente e OSM serviva
        // la tile "Access blocked" per violazione della tile usage policy.
        response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
        response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
        // Host mappa consentiti in modo mirato: tile OSM e CARTO (tema Scuro)
        // come immagini; Maps JavaScript API richiede script, immagini e
        // connessioni sui suoi host Google e worker blob. Resto chiuso.
        response.setHeader("Content-Security-Policy",
                "default-src 'self'; img-src 'self' data: blob: https://*.tile.openstreetmap.org "
                        + "https://*.basemaps.cartocdn.com https://maps.googleapis.com https://maps.gstatic.com "
                        + "https://*.googleapis.com https://*.ggpht.com; "
                        + "script-src 'self' https://maps.googleapis.com https://maps.gstatic.com; "
                        + "style-src 'self' 'unsafe-inline'; font-src 'self' data: https://fonts.gstatic.com; "
                        + "connect-src 'self' blob: https://maps.googleapis.com https://*.googleapis.com; "
                        + "worker-src blob:; frame-ancestors 'none'");
        chain.doFilter(request, response);
    }
}
