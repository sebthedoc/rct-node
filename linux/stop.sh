#!/usr/bin/env bash
set -euo pipefail

VM_NAME="${RCT_VM_NAME:-rct-node}"

if ! command -v krunvm >/dev/null 2>&1; then
  echo "krunvm ei ole asennettuna."
  exit 1
fi

if [ "${1:-}" = "--wipe" ]; then
  krunvm delete "$VM_NAME"
  echo "Sandbox '${VM_NAME}' poistettu kokonaan."
else
  pkill -f "krunvm start ${VM_NAME}" >/dev/null 2>&1 || true
  echo "Pysäytetty. Tyhjentääksesi sandboxin kokonaan, aja: ./linux/stop.sh --wipe"
fi
