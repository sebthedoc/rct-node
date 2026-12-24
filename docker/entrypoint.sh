#!/usr/bin/env bash
set -euo pipefail

DATA_DIR="${RCT_DATA_DIR:-/data}"
WORKSPACE="${RCT_WORKSPACE:-/workspace}"
CONFIG_FILE="${DATA_DIR}/config.json"

mkdir -p "$DATA_DIR" "$WORKSPACE"

# Seed config.json from env on first boot if absent.
if [ ! -f "$CONFIG_FILE" ]; then
  node -e '
    const fs = require("node:fs");
    const cfg = {
      serverUrl: process.env.RCT_SERVER_URL || "https://remote.quantitative.fi",
      token: (process.env.RCT_AGENT_TOKEN || "").trim(),
      label: (process.env.RCT_NODE_LABEL || "").trim(),
      maxCpuPercent: null,
      maxRamMb: null,
      createdAt: new Date().toISOString()
    };
    fs.writeFileSync(process.argv[1], JSON.stringify(cfg, null, 2), { mode: 0o600 });
  ' "$CONFIG_FILE"
fi

# Keep the pairing token out of inherited child environments.
unset RCT_AGENT_TOKEN || true

echo "[rct-node] Starting local config UI on port ${RCT_CONFIG_PORT:-4190}"
echo "[rct-node] Open http://localhost:${RCT_CONFIG_PORT:-4190} in your browser to configure."
exec node /app/config-ui/server.mjs
