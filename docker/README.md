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

To start only the `rct-node` container without cloning (its first lines close your home network, see [SECURITY.md](../SECURITY.md); the rest of the internet stays open):

```bash
docker rm -f rct-node
docker run -d --name rct-node --pull always --restart unless-stopped \
  --user 0:0 --cap-drop ALL \
  --cap-add NET_ADMIN --cap-add SETUID --cap-add SETGID --cap-add SETPCAP \
  --security-opt no-new-privileges:true \
  --read-only \
  --pids-limit 8192 \
  --tmpfs /tmp:size=256m,noexec,nosuid \
  -v rct-node-data:/data \
  -v rct-node-work:/workspace \
  --dns 1.1.1.1 --dns 8.8.8.8 \
  -p 127.0.0.1:4191:4191 \
  -e RCT_JOIN_TOKEN=rctswarm_YOUR_INVITE \
  --entrypoint sh ghcr.io/sebthedoc/rct-node:latest -c '
    iptables -A OUTPUT ! -o lo -m conntrack --ctstate NEW -d 10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,169.254.0.0/16,100.64.0.0/10 -j REJECT &&
    ip6tables -A OUTPUT ! -o lo -j REJECT &&
    exec setpriv --reuid=1000 --regid=1000 --clear-groups --inh-caps=-all --bounding-set=-all --no-new-privs tini -- /app/entrypoint.sh
  '
```

**What it does**

| Part | What it does |
|---|---|
| `docker rm -f rct-node` | Removes an older copy of the node, if there is one. Its saved approval stays. |
| `docker run -d --name rct-node` | Starts the node in the background. |
| `--pull always` | Fetches the newest version of the program first. |
| `--restart unless-stopped` | Starts it again if it crashes, and when Docker starts after a restart of the computer. |
| `--user 0:0 --cap-drop ALL --cap-add …` | Takes away all special rights except the four needed to close the network and start the node (last three rows). The node itself runs without any. |
| `--security-opt no-new-privileges:true` | No program inside can gain more rights. |
| `--read-only` | The container's own system cannot be changed. |
| `--pids-limit 8192` | A ceiling on the number of processes. |
| `--tmpfs /tmp` | Temporary files stay in memory and vanish when it stops. |
| `-v rct-node-data`, `-v rct-node-work` | Two storage areas of the node's own, for its settings and its work. **None of your folders is shared.** |
| `--dns` | Looks up names from public servers, because your router is closed to it. |
| `-p 127.0.0.1:4191:4191` | Opens the node's page to this computer only. |
| `-e RCT_JOIN_TOKEN` | Your invite. |
| `iptables …` | Closes your home network: router, printers, other computers. |
| `ip6tables …` | Closes IPv6, which could be a way around that. |
| `exec setpriv …` | Only now starts the node, as an ordinary user with no special rights. If closing the network failed, it does not start. |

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
