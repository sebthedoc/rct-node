#!/usr/bin/env bash
set -euo pipefail

VM_NAME="${RCT_VM_NAME:-rct-node}"

if ! command -v krunvm >/dev/null 2>&1; then
  echo "krunvm is not installed."
  exit 1
fi

echo "Stopping / deleting microVM '${VM_NAME}'..."
if [ "${1:-}" = "--wipe" ]; then
  krunvm delete "$VM_NAME"
  echo "Sandbox '${VM_NAME}' deleted (clean start next time)."
else
  pkill -f "krunvm start ${VM_NAME}" >/dev/null 2>&1 || true
  echo "Stopped. To wipe the sandbox completely, run: ./mac/stop.sh --wipe"
fi
