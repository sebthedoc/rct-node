# rct-node — Remote Unlimited Compute Node

A lightweight, isolated and fully transparent compute node that anyone can run on their own machine to give **CPU and RAM** (and, if they want, their own AI subscriptions) to **Remote Unlimited**.

- **One OCI/Docker image, four easy ways to run it** — pick yours below.
- **Outbound only** — no port forwarding, no static IP.
- **No AI subscription required** — a machine helps with CPU and RAM alone.
- **Open and auditable** — every start script is small (~30–60 lines). See [SECURITY.md](./SECURITY.md).

## Layout

| Directory | For whom | Sandbox | Start |
|---|---|---|---|
| [`docker/`](./docker/) | You already use Docker | Locked-down container (`cap_drop: ALL`, `read_only`, no host mounts, no root) | `./docker/start.sh` |
| [`mac/`](./mac/) | macOS **without Docker Desktop** | `krunvm` / `libkrun` microVM (`Hypervisor.framework`) | `./mac/start.sh` |
| [`linux/`](./linux/) | Linux **without the Docker daemon** | `krunvm` / `libkrun` microVM (`KVM`) or rootless Podman | `./linux/start.sh` |
| [`windows/`](./windows/) | Windows **without Docker Desktop** | Locked-down WSL2 VM (`automount=false`, `interop=false`) | `.\\windows\\start.ps1` |
| [`config-ui/`](./config-ui/) | Shared local admin page | Bound to `127.0.0.1:4190` only | Automatic |

## Quick start

### With Docker (prebuilt image)

```bash
docker run -d --name rct-node --restart unless-stopped \
  --user 1000:1000 \
  --cap-drop=ALL --security-opt no-new-privileges:true \
  --read-only --pids-limit 256 \
  --tmpfs /tmp:size=256m,noexec,nosuid --tmpfs /workspace:size=2g,nosuid \
  -p 127.0.0.1:4190:4190 \
  -v rct-node-data:/data \
  ghcr.io/sebthedoc/rct-node:latest
```

Open **http://localhost:4190**. While the package is private, run `docker login ghcr.io` first. The multi-arch `amd64`+`arm64` image is built by GitHub Actions; see [`docker/README.md`](./docker/README.md).

### From the repository / without Docker

1. Pick your directory (`docker/`, `mac/`, `linux/` or `windows/`) and run its start script.
2. Open **http://localhost:4190**.
3. You see live CPU, RAM, load and disk usage, you can set up the connection and (if you want) sign in to your own AI subscriptions.

## Joining

1. The relay owner creates an invite token on the **Swarm nodes** page and sends it to you. One token works for every machine.
2. Start the node with `-e RCT_JOIN_TOKEN=rctswarm_...`, or paste the token on http://localhost:4190.
3. The node makes its own id and secret and shows a short code. It stays **pending** until the owner approves it by hand.

Before approval the node gets nothing. After approval it downloads the agent and connects, and **the relay owner can run shell commands in the container** (see [SECURITY.md](./SECURITY.md)). The relay sends it no project files or credentials.

## Auditability and security

Read [SECURITY.md](./SECURITY.md): it lists everything this repository does, what it does **not** do (no shared home directory, no access to SSH keys or the Keychain), and the commands to check that yourself before starting.

## Protocol

See [PROTOCOL.md](./PROTOCOL.md) for the proposal on how CPU, RAM, disk and subscription data reach Remote Unlimited in the `hello` and `pong` messages.
