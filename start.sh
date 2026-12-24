#!/usr/bin/env bash
set -euo pipefail

PORT="${RCT_CONFIG_PORT:-4190}"

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker ei ole asennettuna. Katso README.md -> Vaihtoehto ilman Dockeria."
  exit 1
fi

echo "Käynnistetään rct-node..."
docker compose up -d --build

URL="http://localhost:${PORT}"
echo ""
echo "rct-node on käynnissä!"
echo "Konfigurointi ja tila: ${URL}"
echo "Pysäytys: ./stop.sh"

# Try opening browser automatically on macOS / Linux desktop.
if command -v open >/dev/null 2>&1; then
  open "$URL" >/dev/null 2>&1 || true
elif command -v xdg-open >/dev/null 2>&1; then
  xdg-open "$URL" >/dev/null 2>&1 || true
fi
