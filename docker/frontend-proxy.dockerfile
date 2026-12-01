# Override with the BlackLab major version when building a release image.
ARG BLACKLAB_IMAGE_VERSION=dev

# Stage "builder": build the WAR file
#--------------------------------------
FROM --platform=$BUILDPLATFORM maven:3.9-eclipse-temurin-21 AS builder

RUN apt-get update && apt-get install -y --no-install-recommends libatomic1 && rm -rf /var/lib/apt/lists/*

# Copy source
WORKDIR /app
COPY . .

# Build the WAR.
RUN --mount=type=cache,target=/root/.m2  \
    --mount=type=cache,target=/root/.npm \
    mvn --no-transfer-progress clean package

RUN javac -Xlint:-options --release 8 -d /tmp /app/docker/RelaxTomcatQueryChars.java


# Tomcat container with the WAR file
#--------------------------------------
FROM instituutnederlandsetaal/blacklab-proxy:${BLACKLAB_IMAGE_VERSION}

# What the name of the Tomcat app (and therefore the URL should be). Can be overridden.
ARG TOMCAT_APP_NAME=blacklab-frontend

# Firefox may resubmit percent-encoded square brackets from the address bar as
# raw query characters; allow those in Tomcat so shared URLs keep working.
COPY --from=builder /tmp/RelaxTomcatQueryChars.class /tmp/RelaxTomcatQueryChars.class
RUN java -cp /tmp RelaxTomcatQueryChars /usr/local/tomcat/conf/server.xml \
    && rm /tmp/RelaxTomcatQueryChars.class

# Copy the WAR file
COPY --from=builder /app/target/blacklab-frontend-*.war /usr/local/tomcat/webapps/${TOMCAT_APP_NAME}.war
