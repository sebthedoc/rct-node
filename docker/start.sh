#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PORT="${RCT_CONFIG_PORT:-4191}"

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker is not installed."
  echo "If you don't want to install Docker, see:"
  echo "  - mac/README.md     (microVM: krunvm / libkrun)"
  echo "  - linux/README.md   (microVM: krunvm / libkrun + KVM)"
  echo "  - windows/README.md (WSL2 with a locked-down config)"
  exit 1
fi

echo "Starting rct-node (Docker, locked-down sandbox)..."
docker compose -f "${SCRIPT_DIR}/docker-compose.yml" up -d --build

URL="http://localhost:${PORT}"
echo ""
echo "rct-node is running!"
echo "Settings and status: ${URL}"
echo "Stop with: ./docker/stop.sh"

if command -v open >/dev/null 2>&1; then
  open "$URL" >/dev/null 2>&1 || true
elif command -v xdg-open >/dev/null 2>&1; then
  xdg-open "$URL" >/dev/null 2>&1 || true
fi
