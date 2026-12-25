# Linux without Docker

## Podman (recommended)

[Podman](https://podman.io) runs the same image without a service and without administrator rights. Install it with your package manager (`sudo apt install --install-recommends podman uidmap`, `sudo dnf install podman`, `sudo pacman -S podman` or `sudo zypper install podman`), then paste:

```bash
podman rm -f rct-node; podman run -d --pull always --name rct-node --restart unless-stopped \
  --user 0:0 --cap-drop ALL --cap-add NET_ADMIN --cap-add SETUID --cap-add SETGID --cap-add SETPCAP --dns 1.1.1.1 --dns 8.8.8.8 \
  --security-opt no-new-privileges:true --read-only --pids-limit 8192 \
  --tmpfs /tmp:size=256m,noexec,nosuid -v rct-node-work:/workspace \
  -p 127.0.0.1:4191:4191 \
  -v rct-node-data:/data \
  --entrypoint sh ghcr.io/sebthedoc/rct-node:latest -c 'iptables -A OUTPUT ! -o lo -m conntrack --ctstate NEW -d 10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,169.254.0.0/16,100.64.0.0/10 -j REJECT && ip6tables -A OUTPUT ! -o lo -j REJECT && exec setpriv --reuid=1000 --regid=1000 --clear-groups --inh-caps=-all --bounding-set=-all --no-new-privs tini -- /app/entrypoint.sh'
```

Give your invite with `-e RCT_JOIN_TOKEN=rctswarm_...` or on http://localhost:4191. The part after `-c` closes your home network before the node starts, see [SECURITY.md](../SECURITY.md).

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
