# Override with the BlackLab major version when building a release image.
ARG BLACKLAB_IMAGE_VERSION=dev

# Stage "builder": build the WAR file
#--------------------------------------

# We always build an amd64 image, since that's what blacklab uses. 
# However your dev box may be running e.g. apple silicon (arm64), 
# And because the BlackLab image is amd64, docker "helpfully" also tries running the build 
# under that architecture, triggering emulation. 
# That in turn then can cause subtle and hard-to-diagnose issues during the build process, 
# especially when compiling native dependencies or running compiled binaries (sass, node-gyp, etc.)
# So, to avoid that, always run _this part_ of the build under the build machine's native architecture
# See https://docs.docker.com/reference/cli/docker/buildx/build/#platform and 
# See https://docs.docker.com/reference/dockerfile/#automatic-platform-args-in-the-global-scope
FROM --platform=$BUILDPLATFORM maven:3.9-eclipse-temurin-21 AS builder

# The Node.js Linux build requires libatomic.
RUN apt-get update && apt-get install -y --no-install-recommends libatomic1 && rm -rf /var/lib/apt/lists/*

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
