package com.laymer.koowayy;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import com.laymer.koowayy.asset.TestModel;
import java.net.CookieManager;
import java.net.HttpCookie;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.UUID;
import org.apache.catalina.Manager;
import tools.jackson.databind.ObjectMapper;

/** Exercises the deployed security filters over HTTP, including real servlet session cookies. */
record SessionChecks(URI api, ObjectMapper json) {
  void verify(
      HttpClient anonymous, String password, ModelChecks models, PublicationChecks publication)
      throws Exception {
    String plant = "plants/" + UUID.randomUUID();
    String part = plant + "/parts/" + UUID.randomUUID();
    String definition = "catalogue/definitions/" + UUID.randomUUID();
    for (String path :
        new String[] {
          "auth/me",
          "plants",
          plant,
          plant + "/assemblies",
          plant + "/assemblies/" + UUID.randomUUID(),
          part,
          part + "/location",
          "catalogue/categories",
          "catalogue/materials",
          "catalogue/definitions",
          definition,
          definition + "/instances",
          "models/" + TestModel.ID,
          plant + "/scene",
          plant + "/scene/chunks/" + UUID.randomUUID() + "?revision=1",
          plant + "/scene/chunks?revision=1&chunkId=" + UUID.randomUUID(),
          // Authenticate before binding parameters or disclosing validation details.
          plant + "/scene/chunks/" + UUID.randomUUID() + "?revision=invalid",
          "models/not-a-uuid"
        }) {
      problem(send(anonymous, request(path)), 401, "AUTHENTICATION_REQUIRED");
    }

    var head =
        request("models/" + TestModel.ID).method("HEAD", HttpRequest.BodyPublishers.noBody());
    var denied = send(anonymous, head);
    assertThat(denied.statusCode()).isEqualTo(401);
    assertThat(denied.body()).isEmpty();

    var cookies = new CookieManager();
    try (var browser = HttpClient.newBuilder().cookieHandler(cookies).build()) {
      String csrf = bootstrap(browser, cookies);
      var initial = cookie(cookies, "JSESSIONID");
      assertThat(initial.isHttpOnly()).isTrue();
      String originalId = initial.getValue();
      problem(send(browser, login(password)), 403, "INVALID_CSRF_TOKEN");
      problem(
          send(browser, login(password).header("X-XSRF-TOKEN", "invalid")),
          403,
          "INVALID_CSRF_TOKEN");

      var login = send(browser, login(password).header("X-XSRF-TOKEN", csrf));
      assertThat(login.statusCode()).isEqualTo(200);
      var user = json.readTree(login.body());
      assertThat(user.propertyNames()).containsExactlyInAnyOrder("id", "username", "roles");
      UUID.fromString(user.path("id").asString());
      assertThat(user.path("username").asString()).isEqualTo("viewer");
      assertThat(user.path("roles")).isEqualTo(json.readTree("[\"VIEWER\"]"));

      String authenticatedId = cookie(cookies, "JSESSIONID").getValue();
      assertThat(authenticatedId)
          .withFailMessage("Login reused the anonymous session identifier")
          .isNotEqualTo(originalId);
      assertSessionInvalid(anonymous, originalId);
      String refreshed = bootstrap(browser, cookies);
      assertThat(refreshed).isNotEqualTo(csrf);

      var logout = request("auth/logout").POST(HttpRequest.BodyPublishers.noBody());
      problem(send(browser, logout), 403, "INVALID_CSRF_TOKEN");
      var me = send(browser, request("auth/me"));
      assertThat(me.statusCode()).isEqualTo(200);
      assertThat(json.readTree(me.body())).isEqualTo(user);

      for (String path :
          new String[] {
            "/actuator/metrics",
            "/actuator/metrics/jvm.memory.used",
            "/actuator/env",
            "/api/v2/plants",
            "/models/part.glb",
            "/assets/part.glb"
          }) {
        problem(send(browser, request(path)), 403, "ACCESS_DENIED");
      }
      problem(send(browser, request("unknown-resource")), 404, "NOT_FOUND");
      new CatalogueChecks(api, json, browser).verify();
      var scene = new SceneChecks(api, json, browser);
      scene.verify();
      publication.verify(scene);
      for (String name :
          new String[] {
            "application.started.time",
            "application.ready.time",
            "hikaricp.connections.active",
            "hikaricp.connections.pending",
            "http.server.requests",
            "koowayy.query"
          }) {
        String metric = "/actuator/metrics/" + name;
        problem(send(anonymous, request(metric)), 401, "AUTHENTICATION_REQUIRED");
        var response = send(browser, request(metric));
        assertThat(response.statusCode()).as(name).isEqualTo(200);
        assertThat(response.headers().firstValue("Cache-Control").orElse("")).contains("no-store");
        var body = json.readTree(response.body());
        assertThat(body.path("name").asString()).isEqualTo(name);
        assertThat(body.path("measurements").size()).isPositive();
        if (name.equals("koowayy.query"))
          assertThat(response.body())
              .contains("catalogue", "scene", "manifest", "chunk", "definitions")
              .doesNotContain("KDH-001", "J-101");
      }
      models.verify(api, browser);
      problem(send(browser, request("models/" + UUID.randomUUID())), 404, "NOT_FOUND");

      var signedOut = send(browser, logout.header("X-XSRF-TOKEN", refreshed));
      assertThat(signedOut.statusCode()).isEqualTo(204);
      assertSessionInvalid(anonymous, authenticatedId);
      problem(send(browser, request("auth/me")), 401, "AUTHENTICATION_REQUIRED");

      problem(send(browser, request("models/" + TestModel.ID)), 401, "AUTHENTICATION_REQUIRED");
      String newToken = bootstrap(browser, cookies);
      for (int attempt = 0; attempt < 5; attempt++) {
        problem(
            send(browser, login(password + "-wrong").header("X-XSRF-TOKEN", newToken)),
            401,
            "INVALID_CREDENTIALS");
      }
      problem(
          send(browser, login(password).header("X-XSRF-TOKEN", newToken)), 429, "LOGIN_THROTTLED");
    }
  }

  void verifyIdleExpiry(HttpClient anonymous, String password, Manager manager) throws Exception {
    var cookies = new CookieManager();
    try (var browser = HttpClient.newBuilder().cookieHandler(cookies).build()) {
      var csrf = bootstrap(browser, cookies);
      assertThat(send(browser, login(password).header("X-XSRF-TOKEN", csrf)).statusCode())
          .isEqualTo(200);
      String id = cookie(cookies, "JSESSIONID").getValue();
      var session = manager.findSession(id);
      assertThat(session).isNotNull();
      assertThat(session.getMaxInactiveInterval()).isEqualTo(120);

      // Tomcat initializes both access timestamps from creation time. Age this session only.
      // An authenticated request inside the timeout must refresh the idle clock.
      long beforeRequest = System.currentTimeMillis();
      session.setCreationTime(beforeRequest - Duration.ofSeconds(90).toMillis());
      assertThat(send(browser, request("auth/me")).statusCode()).isEqualTo(200);
      // The response can arrive just before Tomcat records the completed request.
      await()
          .pollDelay(Duration.ZERO)
          .atMost(Duration.ofSeconds(2))
          .until(() -> session.getLastAccessedTimeInternal() >= beforeRequest);

      // No logout, invalidation or cookie removal. Tomcat must detect the inactivity on access.
      session.setCreationTime(System.currentTimeMillis() - Duration.ofSeconds(121).toMillis());
      assertSessionInvalid(anonymous, id);
      assertThat(manager.findSession(id)).isNull();
    }
  }

  private void assertSessionInvalid(HttpClient client, String sessionId) throws Exception {
    for (String path : new String[] {"auth/me", "plants", "models/" + TestModel.ID}) {
      problem(
          send(client, request(path).header("Cookie", "JSESSIONID=" + sessionId)),
          401,
          "AUTHENTICATION_REQUIRED");
    }
  }

  private String bootstrap(HttpClient browser, CookieManager cookies) throws Exception {
    var response = send(browser, request("auth/csrf"));
    assertThat(response.statusCode()).isEqualTo(200);
    var body = json.readTree(response.body());
    assertThat(body.path("headerName").asString()).isEqualTo("X-XSRF-TOKEN");
    var token = cookie(cookies, "XSRF-TOKEN");
    assertThat(token.isHttpOnly()).isFalse();
    assertThat(token.getValue()).isNotBlank().isEqualTo(body.path("token").asString());
    return token.getValue();
  }

  private static HttpCookie cookie(CookieManager cookies, String name) {
    return cookies.getCookieStore().getCookies().stream()
        .filter(cookie -> cookie.getName().equals(name))
        .findFirst()
        .orElseThrow(() -> new AssertionError("Missing cookie " + name));
  }

  private HttpRequest.Builder request(String path) {
    return HttpRequest.newBuilder(api.resolve(path)).timeout(Duration.ofSeconds(10));
  }

  private HttpRequest.Builder login(String password) {
    return request("auth/login")
        .header("Content-Type", "application/x-www-form-urlencoded")
        .POST(
            HttpRequest.BodyPublishers.ofString(
                "username=viewer&password=" + URLEncoder.encode(password, StandardCharsets.UTF_8)));
  }

  private static HttpResponse<String> send(HttpClient client, HttpRequest.Builder request)
      throws Exception {
    return client.send(request.build(), HttpResponse.BodyHandlers.ofString());
  }

  private void problem(HttpResponse<String> response, int status, String code) {
    assertThat(response.statusCode())
        .as("%s %s", response.request().method(), response.uri())
        .isEqualTo(status);
    assertThat(response.headers().firstValue("Content-Type").orElse(""))
        .startsWith("application/problem+json");
    var body = json.readTree(response.body());
    assertThat(body.path("status").asInt()).isEqualTo(status);
    assertThat(body.path("code").asString()).isEqualTo(code);
    for (String key : new String[] {"type", "title", "detail"}) {
      assertThat(body.path(key).asString()).isNotBlank();
    }
  }
}
