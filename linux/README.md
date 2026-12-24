# Linux (without the Docker daemon)

This directory runs the same `rct-node` OCI image in a lightweight **microVM** on Linux **KVM** with `libkrun` / `krunvm`.

## Start and stop (KVM + krunvm)

```bash
./linux/start.sh          # starts the microVM and opens http://localhost:4190
./linux/stop.sh           # stops the VM
./linux/stop.sh --wipe    # deletes the VM and everything inside it
```

## Optional limits

```bash
RCT_CPUS=8 RCT_MEM_MB=16384 ./linux/start.sh
```

## If `/dev/kvm` is not available

You can run the same image with **rootless Podman**, without a daemon:

```bash
podman run --rm -it \
  --cap-drop=ALL --security-opt no-new-privileges \
  --read-only --tmpfs /tmp:size=256m,noexec,nosuid --tmpfs /workspace:size=2g,nosuid \
  -p 127.0.0.1:4190:4190 \
  -v rct-node-data:/data \
  ghcr.io/sebthedoc/rct-node:latest
```

Or use the [`docker/`](../docker/) directory.

## Security check

Open [`start.sh`](./start.sh) — it is under 55 lines:
- **No `--volume` flag** → host files are not visible inside the VM.
- **Separate Linux kernel (KVM)** → real hypervisor isolation.
- **`./linux/stop.sh --wipe`** destroys the whole VM and its disk.
