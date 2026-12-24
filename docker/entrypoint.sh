#!/usr/bin/env bash
set -euo pipefail

DATA_DIR="${RCT_DATA_DIR:-/data}"
WORKSPACE="${RCT_WORKSPACE:-/workspace}"
CONFIG_FILE="${DATA_DIR}/config.json"

mkdir -p "$DATA_DIR" "$WORKSPACE"

# Seed config.json from env on first boot if absent (supports single rctswarm_ join token).
if [ ! -f "$CONFIG_FILE" ] || [ -n "${RCT_JOIN_TOKEN:-}" ]; then
  node -e '
    const fs = require("node:fs");
    const file = process.argv[1];
    let existing = {};
    try { existing = JSON.parse(fs.readFileSync(file, "utf8")); } catch {}
    let joined = null;
    const raw = (process.env.RCT_JOIN_TOKEN || "").trim();
    if (raw.startsWith("rctswarm_")) {
      try {
        const obj = JSON.parse(Buffer.from(raw.slice("rctswarm_".length), "base64url").toString("utf8"));
        if (obj && obj.u && obj.t) joined = { serverUrl: String(obj.u).replace(/\/+$/, ""), token: String(obj.t), label: String(obj.l || "") };
      } catch {}
    }
    const cfg = {
      serverUrl: joined?.serverUrl || existing.serverUrl || process.env.RCT_SERVER_URL || "https://remote.quantitative.fi",
      token: joined?.token || existing.token || (process.env.RCT_AGENT_TOKEN || "").trim(),
      label: joined?.label || existing.label || (process.env.RCT_NODE_LABEL || "").trim(),
      maxCpuPercent: existing.maxCpuPercent ?? null,
      maxRamMb: existing.maxRamMb ?? null,
      updatedAt: new Date().toISOString()
    };
    fs.writeFileSync(file, JSON.stringify(cfg, null, 2), { mode: 0o600 });
  ' "$CONFIG_FILE"
fi

# Keep tokens out of inherited child environments.
unset RCT_AGENT_TOKEN RCT_JOIN_TOKEN || true

echo "[rct-node] Starting immutable A/B agent supervisor"
node /app/supervisor/supervisor.mjs &
SUP_PID=$!
trap 'kill "$SUP_PID" 2>/dev/null || true' EXIT TERM INT

echo "[rct-node] Starting local config UI on port ${RCT_CONFIG_PORT:-4190}"
echo "[rct-node] Open http://localhost:${RCT_CONFIG_PORT:-4190} in your browser to configure."
node /app/config-ui/server.mjs &
UI_PID=$!
wait -n "$SUP_PID" "$UI_PID"
