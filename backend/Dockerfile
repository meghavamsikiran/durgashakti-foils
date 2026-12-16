# Parameterized Dockerfile — builds any single microservice.
# Pass --build-arg SERVICE_NAME=<module> to select the service.
# Example: docker build --build-arg SERVICE_NAME=auth-service -t auth .
ARG SERVICE_NAME=monolith-service

# ── Stage 1: Build ──────────────────────────────────────────────────────────
FROM maven:3.8.8-eclipse-temurin-17 AS builder
ARG SERVICE_NAME
WORKDIR /app

# Copy parent pom and all modules (shared-core required by all services)
COPY pom.xml .
COPY shared-core/ shared-core/
COPY api-gateway/ api-gateway/
COPY auth-service/ auth-service/
COPY user-service/ user-service/
COPY catalog-service/ catalog-service/
COPY order-service/ order-service/
COPY admin-service/ admin-service/
COPY email-service/ email-service/
COPY monolith-service/ monolith-service/
COPY ai-chat-service/ ai-chat-service/

RUN mvn clean package -DskipTests

# ── Stage 2: Runtime ─────────────────────────────────────────────────────────
FROM eclipse-temurin:17-jre-jammy
ARG SERVICE_NAME
WORKDIR /app

RUN groupadd --system appgroup && useradd --system --gid appgroup --no-create-home appuser

COPY --from=builder /app/${SERVICE_NAME}/target/${SERVICE_NAME}-1.0.0.jar app.jar
COPY uploads/ uploads/
RUN chown -R appuser:appgroup /app

USER appuser

EXPOSE 8080

ENTRYPOINT ["java", "-XX:+UseContainerSupport", "-Xmx256m", "-Xms128m", "-Xss512k", "-XX:+UseSerialGC", "-XX:MaxMetaspaceSize=192m", "-jar", "app.jar"]
