# node-pty has no Linux prebuild: compile it here so the node image needs no compiler.
FROM node:22-bookworm-slim AS agentdeps
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
WORKDIR /app/agent-deps
COPY agent-deps/package.json ./
RUN npm install --omit=dev --no-audit --no-fund

FROM node:22-bookworm-slim

ARG DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl git ripgrep jq procps psmisc \
      python3 python3-pip python3-venv \
      python3-numpy python3-scipy python3-pandas build-essential \
      tini iptables \
    && rm -rf /var/lib/apt/lists/*

# Pre-install coding agent CLIs (best-effort so builds stay resilient if a package renames).
# None of these require signing in — the node is useful for CPU/RAM compute without them.
RUN npm install -g @anthropic-ai/claude-code @openai/codex opencode-ai \
    || echo "Warning: one or more optional CLI packages failed to install"

# Fixed non-root UID/GID (1000:1000) so the container never runs as root.
# If UID 1000 already exists in the base image (node), reuse it cleanly.
RUN mkdir -p /data /workspace /app/config-ui /app/supervisor \
    && chown -R 1000:1000 /data /workspace /app

WORKDIR /app
# The agent's packages, baked in: the downloaded bundle carries only source.
COPY --from=agentdeps /app/agent-deps /app/agent-deps
COPY --chown=1000:1000 config-ui/ /app/config-ui/
COPY --chown=1000:1000 supervisor/ /app/supervisor/
COPY --chown=1000:1000 docker/entrypoint.sh /app/entrypoint.sh
RUN chmod +x /app/entrypoint.sh

USER 1000:1000

ARG RCT_VERSION=""
ENV RCT_IMAGE_VERSION=$RCT_VERSION

ENV HOME=/data \
    RCT_DATA_DIR=/data \
    RCT_WORKSPACE=/workspace \
    RCT_CONFIG_PORT=4191 \
    RCT_SERVER_URL=https://remote.quantitative.fi

EXPOSE 4191

# no-new-privs here too: not every container engine has an option for it.
ENTRYPOINT ["/usr/bin/tini", "--", "/usr/bin/setpriv", "--no-new-privs", "/app/entrypoint.sh"]
