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
| [`config-ui/`](./config-ui/) | Shared local admin page | Bound to `127.0.0.1:4191` only | Automatic |

## Quick start

### With Docker (prebuilt image)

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

Open **http://localhost:4191**. While the package is private, run `docker login ghcr.io` first. The multi-arch `amd64`+`arm64` image is built by GitHub Actions; see [`docker/README.md`](./docker/README.md).

### From the repository / without Docker

1. Pick your directory (`docker/`, `mac/`, `linux/` or `windows/`) and run its start script.
2. Open **http://localhost:4191**.
3. You see live CPU, RAM, load and disk usage, you can set up the connection and (if you want) sign in to your own AI subscriptions.

## Joining

1. The relay owner creates an invite token on the **Swarm nodes** page and sends it to you. One token works for every machine.
2. Start the node with `-e RCT_JOIN_TOKEN=rctswarm_...`, or paste the token on http://localhost:4191.
3. The node makes its own id and secret and shows a short code. It stays **pending** until the owner approves it by hand.

Before approval the node gets nothing. After approval it downloads the agent and connects, and **the relay owner can run shell commands in the container** (see [SECURITY.md](./SECURITY.md)). The relay sends it no project files or credentials.

## Auditability and security

Read [SECURITY.md](./SECURITY.md): it lists everything this repository does, what it does **not** do (no shared home directory, no access to SSH keys or the Keychain), and the commands to check that yourself before starting.

## Protocol

See [PROTOCOL.md](./PROTOCOL.md) for the proposal on how CPU, RAM, disk and subscription data reach Remote Unlimited in the `hello` and `pong` messages.

## Show the host computer's processor and load (optional)

The container sees only its own sandbox (with Docker Desktop, only Docker's virtual machine). To show what the computer itself is, and is doing, paste one of these into a terminal on the host and leave it open. Nothing is installed or downloaded. Every 5 seconds it sends the processor and graphics card names, cores, load, total and free memory and disk space to the node's own page on `localhost`, which passes them to the owner. No new jobs start while the computer is busy. Stop it with Ctrl+C.

**Give Docker enough memory.** With Docker Desktop, jobs can use only what Docker's virtual machine gets, often a small part of the computer. macOS: Docker Desktop → Settings → Resources → raise *Memory limit* (and *CPU limit*) → Apply & restart. Windows (WSL 2): put `[wsl2]` and `memory=24GB` (your number) on two lines in `%UserProfile%\.wslconfig`, run `wsl --shutdown` and start Docker Desktop again. The node comes back by itself. Docker Engine on Linux has no such limit.

Separately, the node measures its own speed once per start: a floating point loop on one core and on all cores, and a matrix multiplication (GFLOPS).

**macOS (Terminal)**

```sh
m=$(sysctl -n machdep.cpu.brand_string | tr -d '"\\'); g=$(system_profiler SPDisplaysDataType 2>/dev/null | awk -F': ' '/Chipset Model/{print $2; exit}' | tr -d '"\\'); while sleep 5; do c=$(sysctl -n hw.ncpu); l=$(LC_ALL=C ps -A -o %cpu= | LC_ALL=C awk '{s+=$1} END{printf "%.1f", s/100}'); t=$(($(sysctl -n hw.memsize)/1048576)); f=$(vm_stat | awk '/page size of/{p=$8} /^Pages (free|inactive|speculative):/{s+=$NF} END{printf "%d", s*p/1048576}'); k=$(df -Pk /System/Volumes/Data | awk 'END{printf "\"diskFreeGb\":%d,\"diskTotalGb\":%d", $4/1048576, $2/1048576}'); curl -s -m 4 -X POST -H 'content-type: application/json' -d "{\"model\":\"$m\",\"gpu\":\"$g\",\"cores\":$c,\"load\":$l,\"totalMb\":$t,\"freeMb\":$f,$k}" http://127.0.0.1:4191/api/host-stats >/dev/null; done
```

**Linux (terminal)**

```sh
m=$(awk -F': ' '/^model name/{print $2; exit}' /proc/cpuinfo | tr -d '"\\'); g=$(nvidia-smi --query-gpu=name --format=csv,noheader 2>/dev/null | head -1 | tr -d '"\\'); n(){ awk '/^cpu /{print $2+$3+$4+$7+$8+$9, $2+$3+$4+$5+$6+$7+$8+$9}' /proc/stat; }; p=$(n); while sleep 5; do q=$(n); l=$(echo "$p $q" | awk '{d=$4-$2; printf "%d", d ? 100*($3-$1)/d : 0}'); p=$q; c=$(nproc); t=$(awk '/^MemTotal/{printf "%d", $2/1024}' /proc/meminfo); f=$(awk '/^MemAvailable/{printf "%d", $2/1024}' /proc/meminfo); curl -s -m 4 -X POST -H 'content-type: application/json' -d "{\"model\":\"$m\",\"gpu\":\"$g\",\"cores\":$c,\"cpuPercent\":$l,\"totalMb\":$t,\"freeMb\":$f}" http://127.0.0.1:4191/api/host-stats >/dev/null; done
```

**Windows (PowerShell)**

```powershell
while($true){$o=Get-CimInstance Win32_OperatingSystem;$p=Get-CimInstance Win32_Processor;$d=Get-PSDrive C;$b=@{model=($p|Select-Object -First 1).Name;gpu=(Get-CimInstance Win32_VideoController|Select-Object -First 1).Name;cores=($p|Measure-Object NumberOfLogicalProcessors -Sum).Sum;cpuPercent=($p|Measure-Object LoadPercentage -Average).Average;totalMb=[int]($o.TotalVisibleMemorySize/1024);freeMb=[int]($o.FreePhysicalMemory/1024);diskFreeGb=[int]($d.Free/1GB);diskTotalGb=[int](($d.Free+$d.Used)/1GB)}|ConvertTo-Json -Compress;try{Invoke-RestMethod http://127.0.0.1:4191/api/host-stats -Method Post -ContentType 'application/json' -Body $b -TimeoutSec 4|Out-Null}catch{};Start-Sleep 5}
```
