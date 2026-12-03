# Override with the BlackLab major version when building a release image.
ARG BLACKLAB_IMAGE_VERSION=dev

# Stage "builder": build the WAR file
#--------------------------------------
# Build native Node dependencies on the builder's architecture.
FROM --platform=$BUILDPLATFORM maven:3.9-eclipse-temurin-17 AS builder

# Copy source
WORKDIR /app
COPY . .

# Build the WAR.
RUN --mount=type=cache,target=/root/.m2  \
    --mount=type=cache,target=/root/.npm \
    mvn --no-transfer-progress clean package


# Tomcat container with the WAR file
#--------------------------------------
FROM instituutnederlandsetaal/blacklab-proxy:${BLACKLAB_IMAGE_VERSION}

# What the name of the Tomcat app (and therefore the URL should be). Can be overridden.
ARG TOMCAT_APP_NAME=blacklab-frontend

# Copy the WAR file
COPY --from=builder /app/target/blacklab-frontend-*.war /usr/local/tomcat/webapps/${TOMCAT_APP_NAME}.war
