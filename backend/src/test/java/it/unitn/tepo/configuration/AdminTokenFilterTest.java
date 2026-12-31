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
    void catalogCreationIsProtected() throws Exception {
        AdminTokenFilter filter = new AdminTokenFilter("segreto");
        for (String path : new String[]{"/api/buildings", "/api/interventions"}) {
            MockHttpServletRequest request = new MockHttpServletRequest("POST", path);
            MockHttpServletResponse response = new MockHttpServletResponse();
            MockFilterChain chain = new MockFilterChain();
            filter.doFilter(request, response, chain);
            assertEquals(401, response.getStatus(), path);
            assertNull(chain.getRequest(), path);
        }
    }

    @Test
    void catalogWritesWithoutConfiguredTokenAreDisabled() throws Exception {
        AdminTokenFilter filter = new AdminTokenFilter("");
        for (String[] call : new String[][]{
                {"POST", "/api/buildings"},
                {"POST", "/api/interventions"},
                {"PUT", "/api/buildings/BLD-001"},
                {"DELETE", "/api/buildings/BLD-001"}}) {
            MockHttpServletRequest request = new MockHttpServletRequest(call[0], call[1]);
            MockHttpServletResponse response = new MockHttpServletResponse();
            MockFilterChain chain = new MockFilterChain();
            filter.doFilter(request, response, chain);
            assertEquals(403, response.getStatus(), call[0] + " " + call[1]);
            assertNull(chain.getRequest(), call[0] + " " + call[1]);
        }
    }

    @Test
    void aiConfigWritesAreProtected() throws Exception {
        for (String[] call : new String[][]{
                {"PUT", "/api/admin/ai-config"},
                {"POST", "/api/admin/ai-config/test"}}) {
            AdminTokenFilter filter = new AdminTokenFilter("segreto");
            MockHttpServletRequest request = new MockHttpServletRequest(call[0], call[1]);
            MockHttpServletResponse response = new MockHttpServletResponse();
            MockFilterChain chain = new MockFilterChain();
            filter.doFilter(request, response, chain);
            assertEquals(401, response.getStatus(), call[0] + " " + call[1]);
            assertNull(chain.getRequest());
        }
        AdminTokenFilter disabled = new AdminTokenFilter("");
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/admin/ai-config/test");
        MockHttpServletResponse response = new MockHttpServletResponse();
        disabled.doFilter(request, response, new MockFilterChain());
        assertEquals(403, response.getStatus());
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

    @Test
    void importDatasetsAreProtectedIncludingReads() throws Exception {
        for (String[] call : new String[][]{
                {"GET", "/api/imports/datasets"},
                {"POST", "/api/imports/datasets/abc/activate"},
                {"POST", "/api/imports/datasets/demo/activate"},
                {"DELETE", "/api/imports/datasets/abc"}}) {
            AdminTokenFilter filter = new AdminTokenFilter("segreto");
            MockHttpServletRequest request = new MockHttpServletRequest(call[0], call[1]);
            MockHttpServletResponse response = new MockHttpServletResponse();
            MockFilterChain chain = new MockFilterChain();
            filter.doFilter(request, response, chain);
            assertEquals(401, response.getStatus(), call[0] + " " + call[1]);
            assertNull(chain.getRequest(), call[0] + " " + call[1]);
        }
        AdminTokenFilter filter = new AdminTokenFilter("segreto");
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/imports/datasets");
        request.addHeader("X-Admin-Token", "segreto");
        MockFilterChain chain = new MockFilterChain();
        filter.doFilter(request, new MockHttpServletResponse(), chain);
        assertNotNull(chain.getRequest());
    }
}
