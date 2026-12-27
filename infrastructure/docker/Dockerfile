FROM node:26.15.1-bookworm-slim@sha256:91800df00693b328158b9ed5ed77eb28d63afdba500fed37789eed57dc17e214 AS frontend
WORKDIR /build
COPY frontend/package*.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
COPY frontend/ .
RUN npm run build

FROM eclipse-temurin:27-jdk@sha256:aa7488aba88894cbf34bd8f278353741e7382aaa8e53599a21b74dde45bf5351 AS backend
WORKDIR /build
COPY backend/mvnw backend/pom.xml ./
COPY backend/.mvn/ .mvn/
RUN --mount=type=cache,target=/root/.m2 ./mvnw -B -ntp compile
COPY backend/src/main/ src/main/
COPY contracts/geometry/ /contracts/geometry/
COPY --from=frontend /build/dist/koowayy/browser/ src/main/resources/static/
RUN --mount=type=cache,target=/root/.m2 ./mvnw -B -ntp -DskipTests -Pimage package
RUN java -Djarmode=tools -jar target/*.jar extract --destination /app

FROM eclipse-temurin:27-jre@sha256:e75a6c838b4ae25e225bd1c3d9cec1e705a2f451ab766b14315b93882623267d
# Apply distribution security fixes released after the pinned JRE image.
# The bundled Pebble supervisor is unused by our direct Java entrypoint.
RUN apt-get update --error-on=any \
    && DEBIAN_FRONTEND=noninteractive apt-get -y upgrade \
    && rm -rf /var/lib/apt/lists/* /usr/bin/pebble
WORKDIR /app
COPY --from=backend /app/lib/ lib/
COPY --from=backend /app/*.jar app.jar
# Load and link the classes of the web application once. Each start then maps them from this file.
RUN java -XX:AOTCacheOutput=app.aot -Dspring.aot.enabled=true -Dspring.context.exit=onRefresh \
    -jar app.jar --spring.datasource.url=jdbc:postgresql://localhost/unused
COPY backend/ASSETS.md assets*/approved/*.model.json assets*/approved/*.glb /app/models/
RUN chmod 0755 models && chmod 0444 models/*
USER 10001:10001
EXPOSE 8080
ENTRYPOINT ["java", "-XX:AOTCache=app.aot"]
# Use the bean definitions that the build prepared for the web application. The installation has others.
CMD ["-Dspring.aot.enabled=true", "-jar", "app.jar"]
