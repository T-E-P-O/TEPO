package it.unitn.tepo.configuration;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.junit.jupiter.api.Assertions.*;

class AdminTokenFilterTest {

    @Test
    void importWithoutConfiguredTokenIsDisabled() throws Exception {
        AdminTokenFilter filter = new AdminTokenFilter("");
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/imports/buildings/commit");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();
        filter.doFilter(request, response, chain);
        assertEquals(403, response.getStatus());
        assertNull(chain.getRequest());
    }

    @Test
    void importWithWrongTokenIsUnauthorized() throws Exception {
        AdminTokenFilter filter = new AdminTokenFilter("segreto");
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/imports/buildings/commit");
        request.addHeader("X-Admin-Token", "sbagliato");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();
        filter.doFilter(request, response, chain);
        assertEquals(401, response.getStatus());
        assertNull(chain.getRequest());
    }

    @Test
    void importWithCorrectTokenPasses() throws Exception {
        AdminTokenFilter filter = new AdminTokenFilter("segreto");
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/imports/buildings/commit");
        request.addHeader("X-Admin-Token", "segreto");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();
        filter.doFilter(request, response, chain);
        assertNotNull(chain.getRequest());
    }

    @Test
    void readsAndOptimizeStayPublic() throws Exception {
        AdminTokenFilter filter = new AdminTokenFilter("segreto");
        for (String[] call : new String[][]{
                {"GET", "/api/buildings"},
                {"POST", "/api/scenarios/SCN/optimize"},
                {"POST", "/api/ai/propose-scenario"}}) {
            MockHttpServletRequest request = new MockHttpServletRequest(call[0], call[1]);
            MockHttpServletResponse response = new MockHttpServletResponse();
            MockFilterChain chain = new MockFilterChain();
            filter.doFilter(request, response, chain);
            assertNotNull(chain.getRequest(), call[0] + " " + call[1]);
        }
    }

    @Test
    void destructiveMethodsAreProtected() throws Exception {
        AdminTokenFilter filter = new AdminTokenFilter("segreto");
        MockHttpServletRequest request = new MockHttpServletRequest("DELETE", "/api/buildings/BLD-001");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();
        filter.doFilter(request, response, chain);
        assertEquals(401, response.getStatus());
    }
}
