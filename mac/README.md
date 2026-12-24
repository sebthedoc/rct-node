# macOS without Docker

Runs the same image with Apple's own [`container`](https://github.com/apple/container) tool. Every container gets a small virtual machine of its own, so there is no Docker Desktop and no memory setting to raise: the command gives it every core and up to three quarters of the memory, taken only as it is used (and given back when the container stops).

Needs Apple silicon and macOS 26 or newer. On an older Mac use [`docker/`](../docker/).

```sh
if [ "$(uname -m)" != arm64 ] || [ "$(sw_vers -productVersion | cut -d. -f1)" -lt 26 ]; then echo "This needs an Apple silicon Mac and macOS 26 or newer. Ask for the Docker command."; false; else { command -v container >/dev/null || if command -v brew >/dev/null; then brew install container; else p=$(mktemp -d)/container.pkg; curl -fLo "$p" https://github.com/apple/container/releases/download/1.8.0/container-1.8.0-installer-signed.pkg && sudo installer -pkg "$p" -target /; fi; } && container system start --enable-kernel-install && container image pull ghcr.io/sebthedoc/rct-node:latest && { { container rm -f rct-node; docker rm -f rct-node; } >/dev/null 2>&1; container run --rm --user 0:0 --entrypoint chown -v rct-node-data:/data -v rct-node-work:/workspace ghcr.io/sebthedoc/rct-node:latest 1000:1000 /data /workspace && container run -d --name rct-node --cpus $(sysctl -n hw.ncpu) --memory $(($(sysctl -n hw.memsize)*3/4/1073741824))G --user 1000:1000 --cap-drop ALL --read-only --tmpfs /tmp -v rct-node-data:/data -v rct-node-work:/workspace -p 127.0.0.1:4191:4191 -e RCT_ENGINE=apple -e RCT_JOIN_TOKEN=rctswarm_YOUR_INVITE ghcr.io/sebthedoc/rct-node:latest; }; fi
```

Step by step: installs `container` if it is missing (Homebrew, or Apple's signed package, which asks for your password); starts its service; fetches the image; replaces an older `rct-node`; gives the two empty volumes to the unprivileged user; starts the container as that user with no capabilities, a read-only system and none of your folders.

- **After restarting the computer**, paste the command again. The machine keeps its approval.
- Show the node's code: `container exec rct-node curl -s http://127.0.0.1:4191/api/status` (field `supervisor.code`). The page at http://localhost:4191 may not open: macOS can keep a published port from reaching the virtual machine until *Local Network* access is allowed.
- Pause and continue: `container stop rct-node`, `container start rct-node`
- Remove everything: `container rm -f rct-node; container volume rm rct-node-data rct-node-work`
