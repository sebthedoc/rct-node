FROM node:22-bookworm-slim

ARG DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl git ripgrep jq procps psmisc \
      python3 python3-pip python3-venv \
      gosu tini \
    && rm -rf /var/lib/apt/lists/*

# Pre-install coding agent CLIs (best-effort so builds stay resilient if a package renames).
# None of these require signing in — the node is useful for CPU/RAM compute without them.
RUN npm install -g @anthropic-ai/claude-code @openai/codex opencode-ai \
    || echo "Warning: one or more optional CLI packages failed to install"

# Unprivileged user for running the agent and local config UI.
RUN useradd -m -s /bin/bash nodeuser \
    && mkdir -p /data /workspace /app/config-ui \
    && chown -R nodeuser:nodeuser /data /workspace /app

WORKDIR /app
COPY config-ui/ /app/config-ui/
COPY entrypoint.sh /app/entrypoint.sh
RUN chmod +x /app/entrypoint.sh && chown -R nodeuser:nodeuser /app

ENV HOME=/data \
    RCT_DATA_DIR=/data \
    RCT_CONFIG_PORT=4190 \
    RCT_SERVER_URL=https://remote.quantitative.fi

EXPOSE 4190

ENTRYPOINT ["/usr/bin/tini", "--", "/app/entrypoint.sh"]
