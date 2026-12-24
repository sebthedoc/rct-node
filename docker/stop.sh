#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
echo "Pysäytetään rct-node (Docker)..."
docker compose -f "${SCRIPT_DIR}/docker-compose.yml" down
echo "rct-node on pysäytetty."
