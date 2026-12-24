# Docker (`rct-node`)

`docker/` holds a locked-down, transparent Docker environment made of three small containers:

| Container | Role | Network |
|---|---|---|
| `rct-node` | The compute node (no root, `cap_drop: ALL`, `read_only`, `pids_limit: 8192`, no host mounts) | `sandbox_internal` **only** (`internal: true`) — no direct access to the home network or the internet |
| `egress-proxy` | Transparent Squid allowlist proxy ([`squid.conf`](./squid.conf), [`egress-allowlist.txt`](./egress-allowlist.txt)) | `sandbox_internal` + `egress_out` — blocks all LAN addresses and unlisted domains |
| `ui-bridge` | Narrow `socat` bridge to the admin page (`127.0.0.1:4191`) | `sandbox_internal` + `ui_host` |

## 1. Recommended: Docker Compose (also blocks your home network)

```bash
./docker/start.sh    # starts all three containers and opens http://localhost:4191
./docker/stop.sh     # stops everything
```

> **Compute only, no AI subscriptions?** Comment out the AI domains in [`egress-allowlist.txt`](./egress-allowlist.txt); the container can then reach nothing but Remote Unlimited (`.quantitative.fi`).

## 2. One-command start (prebuilt GHCR image)

To start only the `rct-node` container without cloning (note: without Compose there is no egress filtering of your home network):

```bash
docker rm -f rct-node; docker run -d --pull always --name rct-node --restart unless-stopped \
  --user 1000:1000 \
  --cap-drop=ALL --security-opt no-new-privileges:true \
  --read-only --pids-limit 8192 \
  --tmpfs /tmp:size=256m,noexec,nosuid -v rct-node-work:/workspace \
  -p 127.0.0.1:4191:4191 \
  -v rct-node-data:/data \
  ghcr.io/sebthedoc/rct-node:latest
```

> **Digest pinning (`@sha256:...`):** to make sure the image never changes unnoticed, use the `@sha256:...` digest from the GitHub Actions summary instead of the `:latest` tag.
>
> **Private repository:** as long as the repository and the GHCR package are private, pulling requires `docker login ghcr.io` first.

## 3. Prove to yourself that the LAN is blocked

With `./docker/start.sh` running:

```bash
# 1. Home router / internal network — MUST FAIL
docker exec rct-node curl -m 5 -sS -o /dev/null -w "%{http_code}\n" http://192.168.1.1 || echo "BLOCKED (OK)"

# 2. Unlisted external domain — MUST FAIL (403)
docker exec rct-node curl -m 5 -sS -o /dev/null -w "%{http_code}\n" https://example.com

# 3. Allowlisted relay — MUST PASS
docker exec rct-node curl -m 5 -sS -o /dev/null -w "%{http_code}\n" https://remote.quantitative.fi
```

## Stopping and wiping

```bash
./docker/stop.sh
docker volume rm docker_rct-node-data   # optional: also removes the saved settings
```
