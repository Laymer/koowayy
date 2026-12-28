package com.laymer.koowayy.authorization;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.ArrayDeque;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import java.util.function.LongSupplier;
import org.springframework.http.HttpMethod;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.web.filter.OncePerRequestFilter;

final class LoginThrottle extends OncePerRequestFilter {
  private static final PathPatternRequestMatcher LOGIN =
      PathPatternRequestMatcher.withDefaults().matcher(HttpMethod.POST, "/api/v1/auth/login");
  private static final int LIMIT = 5;
  private static final int MAX_ADDRESSES = 4096;
  private static final long SECOND = TimeUnit.SECONDS.toNanos(1);
  private static final long WINDOW = TimeUnit.MINUTES.toNanos(1);
  private final Map<String, Attempts> addresses = new HashMap<>();
  private final LongSupplier ticker;
  private long lastSweep;

  private final SharedAttempts shared;

  LoginThrottle(SharedAttempts shared) {
    this(System::nanoTime, shared);
  }

  LoginThrottle(LongSupplier ticker) {
    this(ticker, null);
  }

  private LoginThrottle(LongSupplier ticker, SharedAttempts shared) {
    this.shared = shared;
    this.ticker = ticker;
    lastSweep = ticker.getAsLong();
  }

  @Override
  protected boolean shouldNotFilter(HttpServletRequest request) {
    return !LOGIN.matches(request);
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    String address = request.getRemoteAddr();
    UUID token = UUID.randomUUID();
    long retry = shared == null ? reserve(address) : shared.reserve(address, token);
    if (retry > 0) {
      response.setHeader("Retry-After", Long.toString(retry));
      ApiErrors.write(
          response, 429, "LOGIN_THROTTLED", "Too many login attempts. Try again later.");
      return;
    }
    int status = 0;
    try {
      chain.doFilter(request, response);
      status = response.getStatus();
    } finally {
      if (shared == null) finish(address, status);
      else shared.finish(token, status);
    }
  }

  // Reserve before password verification so parallel requests cannot race past the limit.
  // Never hold the lock while running the authentication chain.
  private synchronized long reserve(String address) {
    long now = ticker.getAsLong();
    if (now - lastSweep >= SECOND) {
      addresses.values().removeIf(attempts -> attempts.expireAndIsEmpty(now));
      lastSweep = now;
    }
    if (addresses.size() >= MAX_ADDRESSES && !addresses.containsKey(address)) {
      return 1;
    }
    Attempts attempts = addresses.computeIfAbsent(address, key -> new Attempts());
    attempts.expireAndIsEmpty(now);
    if (attempts.failures.size() + attempts.inFlight >= LIMIT) {
      return attempts.inFlight > 0
          ? 1
          : Math.ceilDiv(WINDOW - (now - attempts.failures.getFirst()), SECOND);
    }
    attempts.inFlight++;
    return 0;
  }

  private synchronized void finish(String address, int status) {
    Attempts attempts = addresses.get(address);
    attempts.inFlight--;
    if (status == HttpServletResponse.SC_UNAUTHORIZED) {
      attempts.failures.addLast(ticker.getAsLong());
    } else if (status == HttpServletResponse.SC_OK) {
      attempts.failures.clear();
    }
    if (attempts.inFlight == 0 && attempts.failures.isEmpty()) {
      addresses.remove(address);
    }
  }

  private static final class Attempts {
    final ArrayDeque<Long> failures = new ArrayDeque<>(LIMIT);
    int inFlight;

    boolean expireAndIsEmpty(long now) {
      while (!failures.isEmpty() && now - failures.getFirst() >= WINDOW) {
        failures.removeFirst();
      }
      return inFlight == 0 && failures.isEmpty();
    }
  }
}
