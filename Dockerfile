FROM maven:3.9-eclipse-temurin-21-alpine AS build
WORKDIR /build
COPY backend/pom.xml backend/pom.xml
COPY backend/src backend/src
RUN mvn -B -q -f backend/pom.xml -DskipTests package

FROM eclipse-temurin:21-jre-alpine
WORKDIR /app
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=70.0"
COPY --from=build /build/backend/target/demo-0.0.1-SNAPSHOT.jar app.jar
COPY database ./database
RUN mkdir -p uploads/products
EXPOSE 8080
ENTRYPOINT ["java", "-Djava.security.egd=file:/dev/./urandom", "-jar", "app.jar"]
