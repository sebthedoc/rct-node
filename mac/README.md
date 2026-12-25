# macOS without Docker

Runs the same image with Apple's own [`container`](https://github.com/apple/container) tool. Every container gets a small virtual machine of its own, so there is no Docker Desktop and no memory setting to raise: the command gives it every core and up to three quarters of the memory, taken only as it is used (and given back when the container stops).

Needs Apple silicon and macOS 26 or newer. On an older Mac use [`docker/`](../docker/).

```sh
if [ "$(uname -m)" != arm64 ] || [ "$(sw_vers -productVersion | cut -d. -f1)" -lt 26 ]; then
  echo "This needs an Apple silicon Mac and macOS 26 or newer. Use the Docker command."
else
  if ! command -v container >/dev/null; then
    if command -v brew >/dev/null; then
      brew install container
    else
      p=$(mktemp -d)/container.pkg
      curl -fLo "$p" https://github.com/apple/container/releases/download/1.8.0/container-1.8.0-installer-signed.pkg &&
      sudo installer -pkg "$p" -target /
    fi
  fi &&
  container system start --enable-kernel-install &&
  container image pull ghcr.io/sebthedoc/rct-node:latest && {
    { container rm -f rct-node; docker rm -f rct-node; } >/dev/null 2>&1
    container run --rm --user 0:0 --entrypoint chown \
      -v rct-node-data:/data -v rct-node-work:/workspace \
      ghcr.io/sebthedoc/rct-node:latest 1000:1000 /data /workspace &&
    container run -d --name rct-node \
      --cpus $(sysctl -n hw.ncpu) \
      --memory $(($(sysctl -n hw.memsize)*3/4/1073741824))G \
      --user 0:0 --cap-drop ALL \
      --cap-add NET_ADMIN --cap-add SETUID --cap-add SETGID --cap-add SETPCAP \
      --read-only \
      --tmpfs /tmp \
      -v rct-node-data:/data \
      -v rct-node-work:/workspace \
      --dns 1.1.1.1 --dns 8.8.8.8 \
      -p 127.0.0.1:4191:4191 \
      -e RCT_ENGINE=apple \
      -e RCT_JOIN_TOKEN=rctswarm_YOUR_INVITE \
      --entrypoint sh ghcr.io/sebthedoc/rct-node:latest -c '
        iptables -A OUTPUT ! -o lo -m conntrack --ctstate NEW -d 10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,169.254.0.0/16,100.64.0.0/10 -j REJECT &&
        ip6tables -A OUTPUT ! -o lo -j REJECT &&
        exec setpriv --reuid=1000 --regid=1000 --clear-groups --inh-caps=-all --bounding-set=-all --no-new-privs tini -- /app/entrypoint.sh
      '
  }
fi
```

**What it does**

| Part | What it does |
|---|---|
| First `if` | Stops with a message if the Mac or its macOS is too old. |
| `brew install` / `installer` | Installs Apple's `container` tool if it is missing: with Homebrew, or else Apple's signed package, which asks for your password. |
| `container system start` | Starts that tool's service. |
| `container image pull` | Fetches the newest version of the program. |
| `container rm`, `docker rm` | Removes an older copy of the node, if there is one. Its saved approval stays. |
| `container run --rm … chown` | Gives the node's two storage areas to its unprivileged user. |
| `container run -d --name rct-node` | Starts the node in the background. |
| `--cpus`, `--memory` | Every processor core, and at most three quarters of the memory. |
| `--user 0:0 --cap-drop ALL --cap-add …` | Takes away all special rights except the four needed to close the network and start the node (last three rows). The node itself runs without any. |
| `--read-only` | The container's own system cannot be changed. |
| `--tmpfs /tmp` | Temporary files stay in memory and vanish when it stops. |
| `-v rct-node-data`, `-v rct-node-work` | Two storage areas of the node's own, for its settings and its work. **None of your folders is shared.** |
| `--dns` | Looks up names from public servers, because your router is closed to it. |
| `-p 127.0.0.1:4191:4191` | Opens the node's page to this computer only. |
| `-e RCT_ENGINE` | Tells the page which tool runs the node. |
| `-e RCT_JOIN_TOKEN` | Your invite. |
| `iptables …` | Closes your home network: router, printers, other computers. |
| `ip6tables …` | Closes IPv6, which could be a way around that. |
| `exec setpriv …` | Only now starts the node, as an ordinary user with no special rights. If closing the network failed, it does not start. |

- **After restarting the computer**, paste the command again. The machine keeps its approval.
- Show the node's code: `container exec rct-node curl -s http://127.0.0.1:4191/api/status` (field `supervisor.code`). The page at http://localhost:4191 may not open: macOS can keep a published port from reaching the virtual machine until *Local Network* access is allowed.
- Pause and continue: `container stop rct-node`, `container start rct-node`
- Remove everything: `container rm -f rct-node; container volume rm rct-node-data rct-node-work`
