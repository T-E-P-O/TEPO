package it.unitn.tepo.configuration;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.junit.jupiter.api.Assertions.*;

class AiRateLimitFilterTest {

    @Test
    void rafficaChatOltreLimite429() throws Exception {
        AiRateLimitFilter filter = new AiRateLimitFilter();
        for (int i = 0; i < AiRateLimitFilter.MAX_PER_MINUTE; i++) {
            MockHttpServletRequest request =
                    new MockHttpServletRequest("POST", "/api/ai/chat");
            request.setRemoteAddr("203.0.113.7");
            MockHttpServletResponse response = new MockHttpServletResponse();
            MockFilterChain chain = new MockFilterChain();
            filter.doFilter(request, response, chain);
            assertNotNull(chain.getRequest());
        }
        MockHttpServletRequest request =
                new MockHttpServletRequest("POST", "/api/ai/chat");
        request.setRemoteAddr("203.0.113.7");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();
        filter.doFilter(request, response, chain);
        assertEquals(429, response.getStatus());
        assertEquals("60", response.getHeader("Retry-After"));
        assertTrue(response.getContentAsString().contains("Troppe richieste AI"));
        assertNull(chain.getRequest());
    }

    @Test
    void lettureNonLimitate() throws Exception {
        AiRateLimitFilter filter = new AiRateLimitFilter();
        for (int i = 0; i < AiRateLimitFilter.MAX_PER_MINUTE + 5; i++) {
            MockHttpServletRequest request =
                    new MockHttpServletRequest("GET", "/api/ai/status");
            MockHttpServletResponse response = new MockHttpServletResponse();
            MockFilterChain chain = new MockFilterChain();
            filter.doFilter(request, response, chain);
            assertNotNull(chain.getRequest());
        }
    }
}
