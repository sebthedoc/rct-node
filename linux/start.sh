#!/usr/bin/env bash
set -euo pipefail

# Linux runner using krunvm (libkrun + KVM microVM) — runs the OCI/Docker image
# inside a hardware-isolated microVM WITHOUT Docker daemon.
#
# Audit note:
# - ZERO host folders are mapped into the microVM.
# - Only port 4190 is forwarded for the local config web UI.

VM_NAME="${RCT_VM_NAME:-rct-node}"
IMAGE="${RCT_IMAGE:-ghcr.io/sebthedoc/rct-node:latest}"
PORT="${RCT_CONFIG_PORT:-4190}"
CPUS="${RCT_CPUS:-$(nproc 2>/dev/null || echo 4)}"
MEM_MB="${RCT_MEM_MB:-}"

if ! command -v krunvm >/dev/null 2>&1; then
  echo "krunvm is not installed."
  echo "See linux/README.md (options: krunvm+KVM, rootless Podman or docker/)."
  exit 1
fi

if [ ! -e /dev/kvm ]; then
  echo "/dev/kvm is not available on this machine."
  echo "Use Docker or rootless Podman instead (see linux/README.md)."
  exit 1
fi

if [ -z "$MEM_MB" ]; then
  TOTAL_KB="$(awk '/MemTotal/ {print $2}' /proc/meminfo 2>/dev/null || echo 8388608)"
  MEM_MB="$(( TOTAL_KB / 1024 * 3 / 4 ))"
fi

if ! krunvm list | grep -q "^${VM_NAME}$"; then
  echo "Creating microVM '${VM_NAME}' from image ${IMAGE} (${CPUS} CPU, ${MEM_MB} MB RAM)..."
  echo "Note: host directories are NOT shared with the VM."
  krunvm create "$IMAGE" \
    --name "$VM_NAME" \
    --cpus "$CPUS" \
    --mem "$MEM_MB" \
    --port "${PORT}:4190"
fi

echo "Starting microVM '${VM_NAME}'..."
echo "Settings and status: http://localhost:${PORT}"
if command -v xdg-open >/dev/null 2>&1; then
  xdg-open "http://localhost:${PORT}" >/dev/null 2>&1 || true
fi
exec krunvm start "$VM_NAME"
