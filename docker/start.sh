#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PORT="${RCT_CONFIG_PORT:-4190}"

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker ei ole asennettuna."
  echo "Jos et halua asentaa Dockeria, katso:"
  echo "  - mac/README.md     (microVM: krunvm / libkrun)"
  echo "  - linux/README.md   (microVM: krunvm / libkrun + KVM)"
  echo "  - windows/README.md (WSL2 lukitulla konffilla)"
  exit 1
fi

echo "Käynnistetään rct-node (Docker, lukittu sandbox)..."
docker compose -f "${SCRIPT_DIR}/docker-compose.yml" up -d --build

URL="http://localhost:${PORT}"
echo ""
echo "rct-node on käynnissä!"
echo "Konfigurointi ja tila: ${URL}"
echo "Pysäytys: ./docker/stop.sh"

if command -v open >/dev/null 2>&1; then
  open "$URL" >/dev/null 2>&1 || true
elif command -v xdg-open >/dev/null 2>&1; then
  xdg-open "$URL" >/dev/null 2>&1 || true
fi
