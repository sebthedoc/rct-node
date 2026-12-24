# Windows (without Docker Desktop)

This directory runs `rct-node` in a locked-down **WSL2 Linux VM** (Hyper-V virtualisation) — no Docker Desktop install needed.

## One-time setup

1. Install WSL2 (PowerShell as administrator, once):
   ```powershell
   wsl --install --no-distribution
   ```
2. Export the locked-down `rct-node` OCI image to a `rootfs.tar` file (for example from a release or a build machine) and import it as a separate sandbox:
   ```powershell
   mkdir "$env:LOCALAPPDATA\rct-node"
   wsl --import rct-node "$env:LOCALAPPDATA\rct-node" .\rct-node-rootfs.tar --version 2
   ```

## Start and stop

```powershell
.\windows\start.ps1          # locks wsl.conf, starts and opens http://localhost:4191
.\windows\stop.ps1           # stops the sandbox
.\windows\stop.ps1 -Wipe     # deletes the whole sandbox and its disk
```

## How it is locked down (check `start.ps1`)

The script writes these restrictions into `/etc/wsl.conf` **before starting**:
- `automount.enabled = false` → Windows drives (`C:\`, `/mnt/c`) are **not mounted** in the sandbox.
- `interop.enabled = false` → Linux cannot start any Windows `.exe`.
- `appendWindowsPath = false` → the Windows `PATH` does not leak into the sandbox.
- Runs as a non-root user (`node`, UID 1000).

> [`docker/`](../docker/) (Docker Desktop) also works on Windows.
