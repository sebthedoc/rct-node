#!/usr/bin/env bash
set -euo pipefail

VM_NAME="${RCT_VM_NAME:-rct-node}"

if ! command -v krunvm >/dev/null 2>&1; then
  echo "krunvm ei ole asennettuna."
  exit 1
fi

echo "Pysäytetään / poistetaan microVM '${VM_NAME}'..."
if [ "${1:-}" = "--wipe" ]; then
  krunvm delete "$VM_NAME"
  echo "Sandbox '${VM_NAME}' poistettu kokonaan (puhdas aloitus seuraavalla kerralla)."
else
  pkill -f "krunvm start ${VM_NAME}" >/dev/null 2>&1 || true
  echo "Pysäytetty. Jos haluat tyhjentää sandboxin kokonaan, aja: ./mac/stop.sh --wipe"
fi
