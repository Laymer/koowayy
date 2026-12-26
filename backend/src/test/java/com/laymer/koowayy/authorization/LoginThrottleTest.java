package com.laymer.koowayy.authorization;

import static org.assertj.core.api.Assertions.assertThat;

import jakarta.servlet.ServletException;
import java.io.IOException;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

class LoginThrottleTest {
  private long seconds;
  private final LoginThrottle throttle = new LoginThrottle(() -> TimeUnit.SECONDS.toNanos(seconds));

  @Test
  void failuresExpireIndividuallyAndOnlyAffectTheirSource() throws Exception {
    login("client", 401);
    seconds = 12;
    for (int i = 0; i < 4; i++) {
      assertThat(login("client", 401).getStatus()).isEqualTo(401);
    }
    var blocked = login("client", 200);
    assertThat(blocked.getStatus()).isEqualTo(429);
    assertThat(blocked.getHeader("Retry-After")).isEqualTo("48");
    assertThat(login("another", 200).getStatus()).isEqualTo(200);
    seconds = 60;
    assertThat(login("client", 401).getStatus()).isEqualTo(401);
    assertThat(login("client", 200).getHeader("Retry-After")).isEqualTo("12");
  }

  @Test
  void successfulLoginClearsFailuresAndCsrfErrorsDoNotCount() throws Exception {
    for (int i = 0; i < 4; i++) {
      login("client", 401);
    }
    assertThat(login("client", 403).getStatus()).isEqualTo(403);
    assertThat(login("client", 200).getStatus()).isEqualTo(200);
    for (int i = 0; i < 5; i++) {
      assertThat(login("client", 401).getStatus()).isEqualTo(401);
    }
  }

  @Test
  void inFlightRequestReservesTheLastSlotUntilItFinishes() throws Exception {
    for (int i = 0; i < 4; i++) {
      login("client", 401);
    }
    var request = new MockHttpServletRequest("POST", "/api/v1/auth/login");
    request.setRemoteAddr("client");
    throttle.doFilter(
        request,
        new MockHttpServletResponse(),
        (req, res) -> {
          assertThat(login("client", 200).getStatus()).isEqualTo(429);
          assertThat(login("another", 200).getStatus()).isEqualTo(200);
        });
    assertThat(login("client", 200).getStatus()).isEqualTo(200);
  }

  private MockHttpServletResponse login(String address, int status)
      throws IOException, ServletException {
    var request = new MockHttpServletRequest("POST", "/api/v1/auth/login");
    request.setRemoteAddr(address);
    var response = new MockHttpServletResponse();
    throttle.doFilter(request, response, (req, res) -> response.setStatus(status));
    return response;
  }
}
