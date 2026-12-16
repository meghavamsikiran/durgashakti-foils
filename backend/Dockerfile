# Stage 1: Build the Maven project
FROM maven:3.8.8-eclipse-temurin-17 AS builder
WORKDIR /app

# Copy the parent pom and all modules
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

# Package the application
RUN mvn clean package -DskipTests

# Stage 2: Runtime image
FROM eclipse-temurin:17-jre-jammy
WORKDIR /app

# Run as non-root for security hardening
RUN groupadd --system appgroup && useradd --system --gid appgroup --no-create-home appuser

# Copy the combined executable jar from builder stage
COPY --from=builder /app/monolith-service/target/monolith-service-1.0.0.jar app.jar

# Copy static uploads folder and set ownership
COPY uploads/ uploads/
RUN chown -R appuser:appgroup /app

USER appuser

EXPOSE 8080
ENV SPRING_PROFILES_ACTIVE=combined

ENTRYPOINT ["java", "-XX:+UseContainerSupport", "-Xmx256m", "-Xms128m", "-Xss512k", "-XX:+UseSerialGC", "-XX:MaxMetaspaceSize=192m", "-jar", "app.jar"]
