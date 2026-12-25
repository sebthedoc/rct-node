# Linux without Docker

## Podman (recommended)

[Podman](https://podman.io) runs the same image without a service and without administrator rights. The command installs it if it is missing.

**[The command, and what every part of it does](../README.md#linux)**

Replace `rctswarm_YOUR_INVITE` with your own invite, or paste the invite on http://localhost:4191. More on the closed home network: [SECURITY.md](../SECURITY.md).

- **After restarting the computer**, paste the command again. The machine keeps its approval.
- Pause and continue: on the node's page. Closing the window stops the node.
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
