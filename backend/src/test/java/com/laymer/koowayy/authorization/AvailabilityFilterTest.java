package com.laymer.koowayy.authorization;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

import jakarta.servlet.ServletException;
import org.junit.jupiter.api.Test;
import org.springframework.boot.health.contributor.Health;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.transaction.CannotCreateTransactionException;

class AvailabilityFilterTest {
  private final AvailabilityFilter filter = new AvailabilityFilter(() -> Health.up().build());

  @Test
  void neverSendsSessionSuccessBeforeTransactionCompletion() throws Exception {
    var response = new MockHttpServletResponse();
    filter.doFilter(
        new MockHttpServletRequest("POST", "/api/v1/auth/login"),
        response,
        (request, res) -> {
          res.getWriter().write("premature");
          res.flushBuffer();
          throw new ServletException(new CannotCreateTransactionException("private"));
        });
    assertThat(response.getStatus()).isEqualTo(503);
    assertThat(response.getContentAsString())
        .contains("SERVICE_UNAVAILABLE")
        .doesNotContain("private", "premature");
    assertThat(response.getHeader("Cache-Control")).isEqualTo("no-store");
  }

  @Test
  void propagatesUnrelatedFailuresAndNeverRewritesCommittedBodies() {
    var response = new MockHttpServletResponse();
    assertThrows(
        ServletException.class,
        () ->
            filter.doFilter(
                new MockHttpServletRequest("GET", "/api/v1/plants"),
                response,
                (request, res) -> {
                  throw new ServletException("unexpected");
                }));
    assertThrows(
        DataAccessResourceFailureException.class,
        () ->
            filter.doFilter(
                new MockHttpServletRequest("GET", "/api/v1/plants"),
                response,
                (request, res) -> {
                  res.flushBuffer();
                  throw new DataAccessResourceFailureException("too late");
                }));
    assertThat(response.getStatus()).isEqualTo(200);
  }
}
