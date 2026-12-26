package com.laymer.koowayy.authorization;

import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import tools.jackson.databind.json.JsonMapper;

final class ApiErrors {
  private static final JsonMapper JSON = JsonMapper.builder().build();

  private ApiErrors() {}

  private record Problem(String type, String title, int status, String code, String detail) {}

  static void write(HttpServletResponse response, int status, String code, String detail)
      throws IOException {
    response.setStatus(status);
    response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
    String title = HttpStatus.valueOf(status).getReasonPhrase();
    JSON.writeValue(
        response.getOutputStream(), new Problem("about:blank", title, status, code, detail));
  }
}
