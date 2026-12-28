package com.laymer.koowayy.authorization;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.health.contributor.HealthIndicator;
import org.springframework.boot.health.contributor.Status;
import org.springframework.context.annotation.Profile;
import org.springframework.core.annotation.Order;
import org.springframework.dao.DataAccessException;
import org.springframework.session.web.http.SessionRepositoryFilter;
import org.springframework.stereotype.Component;
import org.springframework.transaction.TransactionException;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.util.ContentCachingResponseWrapper;

/** Session failures may occur outside MVC. Never report a failed lookup as session expiration. */
@Profile("ha & !migrate")
@Component
@Order(SessionRepositoryFilter.DEFAULT_ORDER - 1)
final class AvailabilityFilter extends OncePerRequestFilter {
  private final HealthIndicator quorum;

  AvailabilityFilter(@Qualifier("sessionQuorum") HealthIndicator quorum) {
    this.quorum = quorum;
  }

  @Override
  protected boolean shouldNotFilter(HttpServletRequest request) {
    return !request.getRequestURI().startsWith("/api/");
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws IOException, ServletException {
    try {
      if (Status.UP.equals(quorum.health().getStatus())) {
        // Delay committing login/logout until the session and throttle writes have completed.
        if (request.getMethod().equals("POST")) {
          var deferred = new ContentCachingResponseWrapper(response);
          chain.doFilter(request, deferred);
          deferred.copyBodyToResponse();
        } else {
          chain.doFilter(request, response);
        }
        return;
      }
    } catch (RuntimeException | ServletException failure) {
      if (response.isCommitted() || !databaseFailure(failure)) throw failure;
      response.reset();
    }
    response.setHeader("Retry-After", "1");
    response.setHeader("Cache-Control", "no-store");
    ApiErrors.write(response, 503, "SERVICE_UNAVAILABLE", "Service temporarily unavailable.");
  }

  private static boolean databaseFailure(Throwable failure) {
    for (Throwable cause = failure; cause != null; cause = cause.getCause()) {
      if (cause instanceof DataAccessException || cause instanceof TransactionException)
        return true;
    }
    return false;
  }
}
