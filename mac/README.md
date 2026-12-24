# macOS (without Docker Desktop)

This directory runs the same `rct-node` OCI image in a lightweight **microVM** on Apple's own **Hypervisor.framework** (`krunvm` / `libkrun`). No Docker Desktop, no root daemon, no shared home directories.

## Install (once)

```bash
brew tap slp/krun
brew install krunvm
```

> **Apple Silicon (M1/M2/M3/M4):** the recommended platform.
> You can also use Apple's own `container` CLI or the `docker/` directory.

## Start and stop

```bash
./mac/start.sh          # starts the microVM and opens http://localhost:4191
./mac/stop.sh           # stops the VM
./mac/stop.sh --wipe    # deletes the VM and everything inside it
```

## Optional limits

```bash
RCT_CPUS=4 RCT_MEM_MB=8192 ./mac/start.sh
```

By default the VM gets the machine's CPU cores and about 75 % of its RAM, so macOS stays responsive.

## How to confirm that this is safe

Open [`start.sh`](./start.sh) — it is under 50 lines. Note in particular:
- **No `--volume` flag** → the VM sees no host directory (`~/Documents`, `~/.ssh`, the Keychain and so on do not exist inside the VM).
- **Only one port:** `4191` for the local admin page.
- **`./mac/stop.sh --wipe`** destroys the whole VM and its disk.
