#!/usr/bin/env bash
set -euo pipefail

# macOS runner using krunvm (libkrun microVM) — runs the OCI/Docker image inside
# a hardware-isolated microVM (Hypervisor.framework) WITHOUT Docker Desktop.
#
# Audit note:
# - ZERO host folders are mapped into the microVM.
# - Only 127.0.0.1:4190 is forwarded for the local config web UI.
# - Set RCT_IMAGE to a published OCI image (e.g. ghcr.io/sebthedoc/rct-node:latest).

VM_NAME="${RCT_VM_NAME:-rct-node}"
IMAGE="${RCT_IMAGE:-ghcr.io/sebthedoc/rct-node:latest}"
PORT="${RCT_CONFIG_PORT:-4190}"
# Optional limits; defaults leave most of the machine available.
CPUS="${RCT_CPUS:-$(sysctl -n hw.ncpu 2>/dev/null || echo 4)}"
MEM_MB="${RCT_MEM_MB:-}"

if ! command -v krunvm >/dev/null 2>&1; then
  echo "krunvm ei ole asennettuna."
  echo "Asenna se Homebrew'lla (katso mac/README.md):"
  echo "  brew tap slp/krun && brew install krunvm"
  exit 1
fi

if [ -z "$MEM_MB" ]; then
  TOTAL_BYTES="$(sysctl -n hw.memsize 2>/dev/null || echo 8589934592)"
  # Default: 75% of RAM so macOS itself stays responsive.
  MEM_MB="$(( TOTAL_BYTES / 1024 / 1024 * 3 / 4 ))"
fi

if ! krunvm list | grep -q "^${VM_NAME}$"; then
  echo "Luodaan microVM '${VM_NAME}' imagesta ${IMAGE} (${CPUS} CPU, ${MEM_MB} MB RAM)..."
  echo "Huom: isäntäkoneen kansioita EI jaeta VM:ään."
  krunvm create "$IMAGE" \
    --name "$VM_NAME" \
    --cpus "$CPUS" \
    --mem "$MEM_MB" \
    --port "${PORT}:4190"
fi

echo "Käynnistetään microVM '${VM_NAME}'..."
echo "Konfigurointi ja tila: http://localhost:${PORT}"
open "http://localhost:${PORT}" >/dev/null 2>&1 || true
exec krunvm start "$VM_NAME"
