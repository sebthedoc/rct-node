# Linux without Docker

## Podman (recommended)

[Podman](https://podman.io) runs the same image without a service and without administrator rights. Install it with your package manager (`sudo apt install --install-recommends podman uidmap`, `sudo dnf install podman`, `sudo pacman -S podman` or `sudo zypper install podman`), then paste:

```bash
podman rm -f rct-node
podman run -d --name rct-node --pull always --restart unless-stopped \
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
| `podman rm -f rct-node` | Removes an older copy of the node, if there is one. Its saved approval stays. |
| `podman run -d --name rct-node` | Starts the node in the background. |
| `--pull always` | Fetches the newest version of the program first. |
| `--restart unless-stopped` | Starts it again if it crashes. |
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

Replace `rctswarm_YOUR_INVITE` with your own invite, or paste the invite on http://localhost:4191. More on the closed home network: [SECURITY.md](../SECURITY.md).

- **After restarting the computer**, paste the command again. The machine keeps its approval.
- Pause and continue: `podman stop rct-node`, `podman start rct-node`
- Remove everything: `podman rm -f rct-node; podman volume rm rct-node-data rct-node-work`

## A microVM of its own (KVM + krunvm)

The same image in a lightweight **microVM** with `libkrun` / `krunvm`. It does not close your home network.

```bash
./linux/start.sh          # starts the microVM and opens http://localhost:4191
./linux/stop.sh           # stops the VM
./linux/stop.sh --wipe    # deletes the VM and everything inside it
```

## Optional limits

```bash
RCT_CPUS=8 RCT_MEM_MB=16384 ./linux/start.sh
```

## Security check

Open [`start.sh`](./start.sh) — it is under 55 lines:
- **No `--volume` flag** → host files are not visible inside the VM.
- **Separate Linux kernel (KVM)** → real hypervisor isolation.
- **`./linux/stop.sh --wipe`** destroys the whole VM and its disk.
