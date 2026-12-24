#!/usr/bin/env bash
set -euo pipefail

echo "Pysäytetään rct-node..."
docker compose down
echo "rct-node on pysäytetty."
