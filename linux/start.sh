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
  echo "krunvm ei ole asennettuna."
  echo "Katso linux/README.md (vaihtoehdot: krunvm+KVM, rootless Podman tai docker/)."
  exit 1
fi

if [ ! -e /dev/kvm ]; then
  echo "/dev/kvm ei ole käytettävissä tässä koneessa."
  echo "Käytä Docker- tai rootless Podman -vaihtoehtoa (katso linux/README.md)."
  exit 1
fi

if [ -z "$MEM_MB" ]; then
  TOTAL_KB="$(awk '/MemTotal/ {print $2}' /proc/meminfo 2>/dev/null || echo 8388608)"
  MEM_MB="$(( TOTAL_KB / 1024 * 3 / 4 ))"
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
if command -v xdg-open >/dev/null 2>&1; then
  xdg-open "http://localhost:${PORT}" >/dev/null 2>&1 || true
fi
exec krunvm start "$VM_NAME"
