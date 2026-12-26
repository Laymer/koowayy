package com.laymer.koowayy.bootstrap;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

@Controller
public class ShellController {
  // Angular handles unknown top-level routes. Never rewrite file or nested service paths.
  public static final String CLIENT_ROUTE = "/{route:[a-zA-Z0-9_-]+}";

  public static final String DETAIL_ROUTE = "/{section:plants|catalogue}/{id:[a-zA-Z0-9_-]+}";

  @GetMapping({CLIENT_ROUTE, DETAIL_ROUTE})
  String shell() {
    return "forward:/index.html";
  }
}
