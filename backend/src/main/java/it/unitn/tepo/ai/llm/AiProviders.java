package it.unitn.tepo.ai.llm;

import java.net.InetAddress;
import java.net.URI;
import java.net.UnknownHostException;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;

// Preset provider OpenAI-compatibili e validazione endpoint anti-SSRF.
// Preset: endpoint bloccato sul valore noto. Personalizzato: solo https verso
// indirizzi pubblici. Ollama: http solo su loopback. Redirect mai seguiti dal client.
public final class AiProviders {

    public record Preset(String id, String label, String endpoint, boolean keyRequired) {}

    public static final Map<String, Preset> PRESETS = Map.of(
            "openrouter", new Preset("openrouter", "OpenRouter", "https://openrouter.ai/api/v1", true),
            "openai", new Preset("openai", "OpenAI", "https://api.openai.com/v1", true),
            "anthropic", new Preset("anthropic", "Anthropic", "https://api.anthropic.com/v1", true),
            "gemini", new Preset("gemini", "Google Gemini",
                    "https://generativelanguage.googleapis.com/v1beta/openai", true),
            "mistral", new Preset("mistral", "Mistral", "https://api.mistral.ai/v1", true),
            "groq", new Preset("groq", "Groq", "https://api.groq.com/openai/v1", true),
            "deepseek", new Preset("deepseek", "DeepSeek", "https://api.deepseek.com/v1", true),
            "ollama", new Preset("ollama", "Ollama (locale)", "http://localhost:11434/v1", false),
            "custom", new Preset("custom", "Personalizzato", "", false)
    );

    private static final Set<String> LOOPBACK_HOSTS = Set.of("localhost", "127.0.0.1", "::1");

    private AiProviders() {}

    public static Preset preset(String provider) {
        Preset p = provider == null ? null : PRESETS.get(provider.trim().toLowerCase());
        if (p == null) {
            throw new IllegalArgumentException("Provider AI non riconosciuto");
        }
        return p;
    }

    // Normalizza a endpoint base senza /chat/completions finale e senza slash finale.
    public static String normalizeBase(String endpoint) {
        if (endpoint == null) return "";
        String e = endpoint.trim();
        while (e.endsWith("/")) e = e.substring(0, e.length() - 1);
        if (e.endsWith("/chat/completions")) {
            e = e.substring(0, e.length() - "/chat/completions".length());
        }
        while (e.endsWith("/")) e = e.substring(0, e.length() - 1);
        return e;
    }

    public static String chatCompletionsUrl(String baseEndpoint) {
        return normalizeBase(baseEndpoint) + "/chat/completions";
    }

    // Valida e restituisce l'endpoint base da salvare/usare. Errori senza valori sensibili.
    public static String validateEndpoint(String provider, String endpoint) {
        return validateEndpoint(provider, endpoint, AiProviders::resolveAll);
    }

    static String validateEndpoint(String provider, String endpoint,
                                   Function<String, InetAddress[]> resolver) {
        Preset preset = preset(provider);
        String base = normalizeBase(endpoint == null || endpoint.isBlank()
                ? preset.endpoint() : endpoint);
        if (base.isBlank()) {
            throw new IllegalArgumentException("Endpoint AI mancante");
        }
        URI uri = parse(base);
        if (uri.getUserInfo() != null || uri.getFragment() != null || uri.getQuery() != null) {
            throw new IllegalArgumentException("Endpoint AI non valido");
        }
        String host = uri.getHost();
        if (host == null || host.isBlank()) {
            throw new IllegalArgumentException("Endpoint AI non valido");
        }
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();

        if (!preset.id().equals("custom") && !preset.id().equals("ollama")) {
            if (!base.equals(preset.endpoint())) {
                throw new IllegalArgumentException(
                        "Per il provider " + preset.label() + " l'endpoint deve essere quello del preset");
            }
            return base;
        }
        if (preset.id().equals("ollama")) {
            if (!LOOPBACK_HOSTS.contains(host.toLowerCase())
                    || !(scheme.equals("http") || scheme.equals("https"))) {
                throw new IllegalArgumentException(
                        "Ollama deve puntare a localhost (http o https su loopback)");
            }
            return base;
        }
        // Personalizzato: https verso host pubblico, mai rete interna o metadata cloud.
        if (!scheme.equals("https")) {
            throw new IllegalArgumentException("Endpoint personalizzato: ammesso solo https");
        }
        if (LOOPBACK_HOSTS.contains(host.toLowerCase()) || host.toLowerCase().endsWith(".local")) {
            throw new IllegalArgumentException("Endpoint personalizzato: host locale non ammesso");
        }
        InetAddress[] addresses = resolver.apply(host);
        if (addresses == null || addresses.length == 0) {
            throw new IllegalArgumentException("Endpoint personalizzato: host non risolvibile");
        }
        for (InetAddress a : addresses) {
            if (a.isLoopbackAddress() || a.isSiteLocalAddress() || a.isLinkLocalAddress()
                    || a.isMulticastAddress() || a.isAnyLocalAddress()) {
                throw new IllegalArgumentException(
                        "Endpoint personalizzato: indirizzo non pubblico non ammesso");
            }
        }
        return base;
    }

    // Validazione alla chiamata per la configurazione da ambiente (operatore fidato,
    // ma niente http verso host remoti e niente metadata/link-local).
    public static void validateForCall(String baseEndpoint) {
        URI uri = parse(normalizeBase(baseEndpoint));
        String host = uri.getHost();
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
        if (host == null || uri.getUserInfo() != null) {
            throw new LlmClientException(LlmClientException.Kind.NOT_CONFIGURED,
                    "Endpoint AI non valido");
        }
        boolean loopback = LOOPBACK_HOSTS.contains(host.toLowerCase());
        if (scheme.equals("https")) {
            if (!loopback) {
                for (InetAddress a : resolveAllLenient(host)) {
                    if (a.isLoopbackAddress() || a.isLinkLocalAddress() || a.isMulticastAddress() || a.isAnyLocalAddress()) {
                        throw new LlmClientException(LlmClientException.Kind.NOT_CONFIGURED,
                                "Endpoint AI verso indirizzo non ammesso");
                    }
                }
            }
            return;
        }
        if (scheme.equals("http") && loopback) return;
        throw new LlmClientException(LlmClientException.Kind.NOT_CONFIGURED,
                "Endpoint AI: ammesso https, oppure http solo su localhost");
    }

    private static URI parse(String base) {
        try {
            return URI.create(base);
        } catch (IllegalArgumentException ex) {
            throw new IllegalArgumentException("Endpoint AI non valido");
        }
    }

    private static InetAddress[] resolveAll(String host) {
        try {
            return InetAddress.getAllByName(host);
        } catch (UnknownHostException ex) {
            throw new IllegalArgumentException("Endpoint personalizzato: host non risolvibile");
        }
    }

    private static InetAddress[] resolveAllLenient(String host) {
        try {
            return InetAddress.getAllByName(host);
        } catch (UnknownHostException ex) {
            return new InetAddress[0];
        }
    }
}
