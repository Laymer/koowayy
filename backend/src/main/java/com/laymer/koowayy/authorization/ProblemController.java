package com.laymer.koowayy.authorization;

import jakarta.servlet.RequestDispatcher;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.boot.webmvc.error.ErrorController;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class ProblemController implements ErrorController {
  @RequestMapping("/error")
  void error(HttpServletRequest request, HttpServletResponse response) throws IOException {
    int status = (int) request.getAttribute(RequestDispatcher.ERROR_STATUS_CODE);
    String code =
        switch (status) {
          case 404 -> "NOT_FOUND";
          case 409 -> "SCENE_REVISION_CHANGED";
          case 503 -> "SERVICE_UNAVAILABLE";
          default -> status >= 500 ? "INTERNAL_ERROR" : "INVALID_REQUEST";
        };
    ApiErrors.write(response, status, code, "The request could not be completed.");
  }
}
