# Lend your computer to scientific research

Your computer is idle most of the day. With this program you can give its spare **computing power (processor and memory)** to the scientific research of **Sebastian Sonntag**, Tampere University.

**You start it with one command, and it runs only as long as that command does.** Press Ctrl+C or close the window, and everything stops within about a minute. It never starts by itself, not even when the computer restarts.

The research is done with AI agents: they form ideas, try to break them, and run simulations and checks that need a lot of computing. Your computer runs a part of that computing.

## Running our work on your computer is the whole point

**You let Sebastian Sonntag and the research's AI agents run programs on your computer's processor and memory, but only inside a container.** That is not a side effect or a hidden risk: it is what this program is for, and no work runs before you start it and your computer is approved.

| Inside the container, they can | They get no access to |
|---|---|
| Run any command or program | Your files and folders, passwords and browser |
| Use your processor and memory, within the limits you set | Your other programs |
| Store work in the container's own storage, on your disk | Your home network: router, printers, other computers \* |
| Use the internet through your connection | Your computer once you stop the container: everything there ends |

The container is told a few facts about the computer, so that work starts only when there is room: processor and graphics card name, load, memory and disk space.

**What is left to trust:** no container is perfectly sealed, and the start command fetches the newest version each time. So take part if you know who invited you and want to help the research. It also uses electricity, and a laptop's fans may spin up. Details: [SECURITY.md](./SECURITY.md).

\* With every start command on this page. The separate `krunvm` script in [`linux/`](./linux/) does not close the home network.

## Taking part

**An example:** [*The Price of Being Right*](https://github.com/sebthedoc/the-price-of-being-right), an open work on why market prices can stay wrong for a long time although anyone who corrects them could gain. Its texts, proofs, programs and also its failures are public.

**Want to take part?** Write to Sebastian Sonntag: [sebastian.sonntag@tuni.fi](mailto:sebastian.sonntag@tuni.fi). You get an invite with one command to paste, for [Windows](#windows), [macOS](#macos) or [Linux](#linux), with or without [Docker](#docker-any-system).

**You are credited.** Those who lend computing power are named in the acknowledgements of the research they helped, if they wish.

**You stay in control.** While it runs, a page on your own computer shows what is being studied, how far it is, what runs at this moment and how much you have given. From the same page you can stop new work, pause everything at once, or limit the processor and memory it may use.

- **Outbound only** — no port forwarding, no static IP.
- **Nothing to buy** — processor and memory are enough; no AI subscription is needed.
- **Open and auditable** — all the code is here, and [SECURITY.md](./SECURITY.md) says what it can and cannot do.

## Quick start

Pick your system and paste its command: [Windows](#windows) · [macOS](#macos) · [Linux](#linux) · [Docker](#docker-any-system). Then open **http://localhost:4191**: the page shows the research, the load and its history, and every command that runs. There you can pause, set limits and change the connection.

Replace `rctswarm_YOUR_INVITE` with your own invite (or paste the invite on the page). Paste the whole command at once. Below each command is what every part of it does.

**Leave the window open.** Closing it, or Ctrl+C, stops the node within about a minute. It never starts by itself: to go on another day, paste the same command again; your approval is kept. An invite you got by message has these same commands, with your invite already in place.

### Windows

No Docker needed; an up-to-date Windows 11. Paste into **PowerShell**. If it installs Windows Subsystem for Linux and asks for a restart, paste it again afterwards. More: [`windows/README.md`](./windows/README.md).

```powershell
& {
  $wslc = "$env:ProgramFiles\WSL\wslc.exe"
  if (!(Test-Path $wslc)) {
    wsl --install --no-distribution
    wsl --update
  }
  if (!(Test-Path $wslc)) {
    Write-Host 'Restart the computer, then paste this command again.'
    return
  }
  & $wslc ps -q | Out-Null
  if ($LASTEXITCODE -ne 0) {
    Write-Host 'Windows cannot start the container tool yet. Restart the computer, then paste this command again.'
    Write-Host 'If you see this again after the restart, turn on virtualization (Intel VT-x or AMD SVM) in the BIOS settings of the computer.'
    return
  }

  & $wslc rm -f rct-node 2>$null | Out-Null
  if (Get-Command docker -ErrorAction SilentlyContinue) {
    docker rm -f rct-node 2>$null | Out-Null
  }

  $settings = "$env:LOCALAPPDATA\wslc\settings.yaml"
  if (!(Test-Path $settings)) {
    New-Item -Force -ItemType Directory (Split-Path $settings) | Out-Null
    $gb = [math]::Floor((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory * 0.75 / 1GB)
    Set-Content $settings 'session:', "  memorySize: ${gb}GB", '  hostLoopback: none'
    if (!(& $wslc ps -q)) { & $wslc system session terminate }
  }

  $start = @(
    'iptables -A OUTPUT ! -o lo -m conntrack --ctstate NEW -d 10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,169.254.0.0/16,100.64.0.0/10 -j REJECT'
    'ip6tables -A OUTPUT ! -o lo -j REJECT'
    'exec setpriv --reuid=1000 --regid=1000 --clear-groups --inh-caps=-all --bounding-set=-all --no-new-privs tini -- /app/entrypoint.sh'
  ) -join ' && '

  $options = @(
    '--name', 'rct-node', '--pull', 'always'
    '--user', '0:0', '--cap-drop', 'ALL'
    '--cap-add', 'NET_ADMIN', '--cap-add', 'SETUID', '--cap-add', 'SETGID', '--cap-add', 'SETPCAP'
    '--tmpfs', '/tmp'
    '-v', 'rct-node-data:/data'
    '-v', 'rct-node-work:/workspace'
    '--dns', '1.1.1.1', '--dns', '8.8.8.8'
    '-p', '127.0.0.1:4191:4191'
    '-e', 'RCT_ENGINE=wslc'
    '-e', 'RCT_STOP_WITH_WINDOW=1'
    '-e', 'RCT_JOIN_TOKEN=rctswarm_YOUR_INVITE'
    '--entrypoint', 'sh'
  )
  & $wslc run -d @options ghcr.io/sebthedoc/rct-node:latest -c $start
  if ($LASTEXITCODE -ne 0) { return }

  & $wslc exec rct-node sh -c "echo Your code:; until curl -sf http://127.0.0.1:4191/api/status | jq -r '.supervisor.code // empty' | grep .; do sleep 1; done"
  Start-Process http://localhost:4191

  while ($true) {
    $system = Get-CimInstance Win32_OperatingSystem
    $cpu = Get-CimInstance Win32_Processor
    $gpu = Get-CimInstance Win32_VideoController | Select-Object -First 1
    $disk = Get-PSDrive C
    $load = @{
      model = ($cpu | Select-Object -First 1).Name
      gpu = $gpu.Name
      cores = ($cpu | Measure-Object NumberOfLogicalProcessors -Sum).Sum
      cpuPercent = ($cpu | Measure-Object LoadPercentage -Average).Average
      totalMb = [int]($system.TotalVisibleMemorySize / 1024)
      freeMb = [int]($system.FreePhysicalMemory / 1024)
      diskFreeGb = [int]($disk.Free / 1GB)
      diskTotalGb = [int](($disk.Free + $disk.Used) / 1GB)
    } | ConvertTo-Json -Compress
    try {
      Invoke-RestMethod http://127.0.0.1:4191/api/host-stats -Method Post -ContentType 'application/json' -Body $load -TimeoutSec 4 | Out-Null
    } catch { }
    Start-Sleep 5
  }
}
```

**To stop it at once:** `& "$env:ProgramFiles\WSL\wslc.exe" rm -f rct-node`

**What it does**

| Part | What it does |
|---|---|
| `wsl --install`, `wsl --update` | Installs or updates Windows Subsystem for Linux if its container tool `wslc` is missing. Windows asks for permission. |
| `ps -q` | Checks that the container tool works. Right after installing it needs a restart of the computer; it also needs virtualization to be on in the BIOS settings. |
| `rm -f rct-node` | Removes an older copy of the node, if there is one. Its saved approval stays. |
| `$settings` | Writes the settings file of `wslc`, **only if you have none**: at most three quarters of the memory, and no access from containers to services on your own computer. Applies to every `wslc` container. |
| `run -d @options` | Starts the node in the background. |
| `--pull always` | Fetches the newest version of the program first. |
| `--user 0:0 --cap-drop ALL --cap-add …` | Takes away all special rights except the four needed to close the network and start the node (last three rows). The node itself runs without any. |
| `--tmpfs /tmp` | Temporary files stay in memory and vanish when it stops. |
| `-v rct-node-data`, `-v rct-node-work` | Two storage areas of the node's own, for its settings and its work. **None of your folders is shared.** |
| `--dns` | Looks up names from public servers, because your router is closed to it. |
| `-p 127.0.0.1:4191:4191` | Opens the node's page to this computer only. |
| `-e RCT_ENGINE` | Tells the page which tool runs the node. |
| `-e RCT_STOP_WITH_WINDOW=1` | Closing the window stops the node, within about a minute. |
| `-e RCT_JOIN_TOKEN` | Your invite. |
| `iptables …` | Closes your home network: router, printers, other computers. |
| `ip6tables …` | Closes IPv6, which could be a way around that. |
| `exec setpriv …` | Only now starts the node, as an ordinary user with no special rights. If closing the network failed, it does not start. |
| `exec rct-node sh -c "echo Your code: …"` | Prints your machine's code. Send it to Sebastian, who approves the machine by it. |
| `Start-Process` | Opens the node's page in your browser. |
| `while ($true) { … }` | Every 5 seconds tells the node how busy your computer is: processor and graphics card name, cores, load, memory and disk space, and no more. New work starts only when you are not using the power yourself. |

### macOS

No Docker needed. Apple silicon and macOS 26 or newer; on an older Mac use [Docker](#docker-any-system). Paste into **Terminal**. If the page does not open, see [`mac/README.md`](./mac/README.md).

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
  container image pull --platform linux/arm64 ghcr.io/sebthedoc/rct-node:latest && {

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
      -e RCT_STOP_WITH_WINDOW=1 \
      -e RCT_JOIN_TOKEN=rctswarm_YOUR_INVITE \
      --entrypoint sh ghcr.io/sebthedoc/rct-node:latest -c '
        iptables -A OUTPUT ! -o lo -m conntrack --ctstate NEW -d 10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,169.254.0.0/16,100.64.0.0/10 -j REJECT &&
        ip6tables -A OUTPUT ! -o lo -j REJECT &&
        exec setpriv --reuid=1000 --regid=1000 --clear-groups --inh-caps=-all --bounding-set=-all --no-new-privs tini -- /app/entrypoint.sh
      ' && {

      container exec rct-node sh -c "echo Your code:; until curl -sf http://127.0.0.1:4191/api/status | jq -r '.supervisor.code // empty' | grep .; do sleep 1; done"
      curl -s -m 3 -o /dev/null http://localhost:4191 && open http://localhost:4191

      cpu=$(sysctl -n machdep.cpu.brand_string | tr -d '"\\')
      gpu=$(system_profiler SPDisplaysDataType 2>/dev/null | awk -F': ' '/Chipset Model/{print $2; exit}' | tr -d '"\\')
      cores=$(sysctl -n hw.ncpu)
      total=$(($(sysctl -n hw.memsize)/1048576))
      while sleep 5; do
        load=$(LC_ALL=C ps -A -o %cpu= | LC_ALL=C awk '{s+=$1} END{printf "%.1f", s/100}')
        free=$(vm_stat | awk '/page size of/{p=$8} /^Pages (free|inactive|speculative):/{s+=$NF} END{printf "%d", s*p/1048576}')
        disk=$(df -Pk /System/Volumes/Data | awk 'END{printf "\"diskFreeGb\":%d,\"diskTotalGb\":%d", $4/1048576, $2/1048576}')
        container exec rct-node curl -s -m 4 -X POST -H 'content-type: application/json' \
          -d "{\"model\":\"$cpu\",\"gpu\":\"$gpu\",\"cores\":$cores,\"load\":$load,\"totalMb\":$total,\"freeMb\":$free,$disk}" \
          http://127.0.0.1:4191/api/host-stats >/dev/null
      done

    }
  }
fi
```

**To stop it at once:** `container rm -f rct-node`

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
| `-e RCT_STOP_WITH_WINDOW=1` | Closing the window stops the node, within about a minute. |
| `-e RCT_JOIN_TOKEN` | Your invite. |
| `iptables …` | Closes your home network: router, printers, other computers. |
| `ip6tables …` | Closes IPv6, which could be a way around that. |
| `exec setpriv …` | Only now starts the node, as an ordinary user with no special rights. If closing the network failed, it does not start. |
| `exec rct-node sh -c "echo Your code: …"` | Prints your machine's code. Send it to Sebastian, who approves the machine by it. |
| `open` | Opens the node's page in your browser. |
| `while sleep 5 …` | Every 5 seconds tells the node how busy your computer is: processor and graphics card name, cores, load, memory and disk space, and no more. New work starts only when you are not using the power yourself. |

### Linux

No Docker needed. Paste into a terminal. More, including a microVM: [`linux/README.md`](./linux/README.md).

```sh
{
  if ! command -v podman >/dev/null || ! command -v newuidmap >/dev/null; then
    if command -v apt-get >/dev/null; then
      sudo apt-get update && sudo apt-get install -y --install-recommends podman uidmap
    elif command -v dnf >/dev/null; then
      sudo dnf install -y podman
    elif command -v pacman >/dev/null; then
      sudo pacman -S --noconfirm podman
    else
      sudo zypper install -y podman
    fi
  fi

  { podman rm -f rct-node; docker rm -f rct-node; } >/dev/null 2>&1

  podman run -d --name rct-node --pull always \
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
    -e RCT_STOP_WITH_WINDOW=1 \
    -e RCT_JOIN_TOKEN=rctswarm_YOUR_INVITE \
    --entrypoint sh ghcr.io/sebthedoc/rct-node:latest -c '
      iptables -A OUTPUT ! -o lo -m conntrack --ctstate NEW -d 10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,169.254.0.0/16,100.64.0.0/10 -j REJECT &&
      ip6tables -A OUTPUT ! -o lo -j REJECT &&
      exec setpriv --reuid=1000 --regid=1000 --clear-groups --inh-caps=-all --bounding-set=-all --no-new-privs tini -- /app/entrypoint.sh
    ' && {

    podman exec rct-node sh -c "echo Your code:; until curl -sf http://127.0.0.1:4191/api/status | jq -r '.supervisor.code // empty' | grep .; do sleep 1; done"
    (xdg-open http://localhost:4191 >/dev/null 2>&1 &)

    cpu=$(awk -F': ' '/^model name/{print $2; exit}' /proc/cpuinfo | tr -d '"\\')
    gpu=$(nvidia-smi --query-gpu=name --format=csv,noheader 2>/dev/null | head -1 | tr -d '"\\')
    cores=$(nproc)
    total=$(awk '/^MemTotal/{printf "%d", $2/1024}' /proc/meminfo)
    cpu_times() { awk '/^cpu /{print $2+$3+$4+$7+$8+$9, $2+$3+$4+$5+$6+$7+$8+$9}' /proc/stat; }
    before=$(cpu_times)
    while sleep 5; do
      now=$(cpu_times)
      busy=$(echo "$before $now" | awk '{d=$4-$2; printf "%d", d ? 100*($3-$1)/d : 0}')
      before=$now
      free=$(awk '/^MemAvailable/{printf "%d", $2/1024}' /proc/meminfo)
      curl -s -m 4 -X POST -H 'content-type: application/json' \
        -d "{\"model\":\"$cpu\",\"gpu\":\"$gpu\",\"cores\":$cores,\"cpuPercent\":$busy,\"totalMb\":$total,\"freeMb\":$free}" \
        http://127.0.0.1:4191/api/host-stats >/dev/null
    done

  }
}
```

**To stop it at once:** `podman rm -f rct-node`

**What it does**

| Part | What it does |
|---|---|
| `apt-get`, `dnf`, `pacman` or `zypper` | Installs Podman if it is missing; `sudo` asks for your password. |
| `podman rm -f rct-node` | Removes an older copy of the node, if there is one. Its saved approval stays. |
| `podman run -d --name rct-node` | Starts the node in the background. |
| `--pull always` | Fetches the newest version of the program first. |
| `--user 0:0 --cap-drop ALL --cap-add …` | Takes away all special rights except the four needed to close the network and start the node (last three rows). The node itself runs without any. |
| `--security-opt no-new-privileges:true` | No program inside can gain more rights. |
| `--read-only` | The container's own system cannot be changed. |
| `--pids-limit 8192` | A ceiling on the number of processes. |
| `--tmpfs /tmp` | Temporary files stay in memory and vanish when it stops. |
| `-v rct-node-data`, `-v rct-node-work` | Two storage areas of the node's own, for its settings and its work. **None of your folders is shared.** |
| `--dns` | Looks up names from public servers, because your router is closed to it. |
| `-p 127.0.0.1:4191:4191` | Opens the node's page to this computer only. |
| `-e RCT_STOP_WITH_WINDOW=1` | Closing the window stops the node, within about a minute. |
| `-e RCT_JOIN_TOKEN` | Your invite. |
| `iptables …` | Closes your home network: router, printers, other computers. |
| `ip6tables …` | Closes IPv6, which could be a way around that. |
| `exec setpriv …` | Only now starts the node, as an ordinary user with no special rights. If closing the network failed, it does not start. |
| `exec rct-node sh -c "echo Your code: …"` | Prints your machine's code. Send it to Sebastian, who approves the machine by it. |
| `xdg-open` | Opens the node's page in your browser. |
| `while sleep 5 …` | Every 5 seconds tells the node how busy your computer is: processor and graphics card name, cores, load, memory and no more. New work starts only when you are not using the power yourself. |

### Docker (any system)

If you already use Docker. The commands differ only in how they read your computer's load. To run from a clone with `./docker/start.sh`, see [`docker/README.md`](./docker/README.md).

<details>
<summary><b>Docker on Windows</b> (PowerShell)</summary>

```powershell
& {
  docker rm -f rct-node 2>$null | Out-Null

  $start = @(
    'iptables -A OUTPUT ! -o lo -m conntrack --ctstate NEW -d 10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,169.254.0.0/16,100.64.0.0/10 -j REJECT'
    'ip6tables -A OUTPUT ! -o lo -j REJECT'
    'exec setpriv --reuid=1000 --regid=1000 --clear-groups --inh-caps=-all --bounding-set=-all --no-new-privs tini -- /app/entrypoint.sh'
  ) -join ' && '

  $options = @(
    '--name', 'rct-node', '--pull', 'always'
    '--user', '0:0', '--cap-drop', 'ALL'
    '--cap-add', 'NET_ADMIN', '--cap-add', 'SETUID', '--cap-add', 'SETGID', '--cap-add', 'SETPCAP'
    '--security-opt', 'no-new-privileges:true'
    '--read-only'
    '--pids-limit', '8192'
    '--tmpfs', '/tmp:size=256m,noexec,nosuid'
    '-v', 'rct-node-data:/data'
    '-v', 'rct-node-work:/workspace'
    '--dns', '1.1.1.1', '--dns', '8.8.8.8'
    '-p', '127.0.0.1:4191:4191'
    '-e', 'RCT_STOP_WITH_WINDOW=1'
    '-e', 'RCT_JOIN_TOKEN=rctswarm_YOUR_INVITE'
    '--entrypoint', 'sh'
  )
  docker run -d @options ghcr.io/sebthedoc/rct-node:latest -c $start
  if ($LASTEXITCODE -ne 0) { return }

  docker exec rct-node sh -c "echo Your code:; until curl -sf http://127.0.0.1:4191/api/status | jq -r '.supervisor.code // empty' | grep .; do sleep 1; done"
  Start-Process http://localhost:4191

  while ($true) {
    $system = Get-CimInstance Win32_OperatingSystem
    $cpu = Get-CimInstance Win32_Processor
    $gpu = Get-CimInstance Win32_VideoController | Select-Object -First 1
    $disk = Get-PSDrive C
    $load = @{
      model = ($cpu | Select-Object -First 1).Name
      gpu = $gpu.Name
      cores = ($cpu | Measure-Object NumberOfLogicalProcessors -Sum).Sum
      cpuPercent = ($cpu | Measure-Object LoadPercentage -Average).Average
      totalMb = [int]($system.TotalVisibleMemorySize / 1024)
      freeMb = [int]($system.FreePhysicalMemory / 1024)
      diskFreeGb = [int]($disk.Free / 1GB)
      diskTotalGb = [int](($disk.Free + $disk.Used) / 1GB)
    } | ConvertTo-Json -Compress
    try {
      Invoke-RestMethod http://127.0.0.1:4191/api/host-stats -Method Post -ContentType 'application/json' -Body $load -TimeoutSec 4 | Out-Null
    } catch { }
    Start-Sleep 5
  }
}
```

</details>

<details>
<summary><b>Docker on macOS</b> (Terminal)</summary>

```sh
{
  docker rm -f rct-node >/dev/null 2>&1

  docker run -d --name rct-node --pull always \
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
    -e RCT_STOP_WITH_WINDOW=1 \
    -e RCT_JOIN_TOKEN=rctswarm_YOUR_INVITE \
    --entrypoint sh ghcr.io/sebthedoc/rct-node:latest -c '
      iptables -A OUTPUT ! -o lo -m conntrack --ctstate NEW -d 10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,169.254.0.0/16,100.64.0.0/10 -j REJECT &&
      ip6tables -A OUTPUT ! -o lo -j REJECT &&
      exec setpriv --reuid=1000 --regid=1000 --clear-groups --inh-caps=-all --bounding-set=-all --no-new-privs tini -- /app/entrypoint.sh
    ' && {

    docker exec rct-node sh -c "echo Your code:; until curl -sf http://127.0.0.1:4191/api/status | jq -r '.supervisor.code // empty' | grep .; do sleep 1; done"
    curl -s -m 3 -o /dev/null http://localhost:4191 && open http://localhost:4191

    cpu=$(sysctl -n machdep.cpu.brand_string | tr -d '"\\')
    gpu=$(system_profiler SPDisplaysDataType 2>/dev/null | awk -F': ' '/Chipset Model/{print $2; exit}' | tr -d '"\\')
    cores=$(sysctl -n hw.ncpu)
    total=$(($(sysctl -n hw.memsize)/1048576))
    while sleep 5; do
      load=$(LC_ALL=C ps -A -o %cpu= | LC_ALL=C awk '{s+=$1} END{printf "%.1f", s/100}')
      free=$(vm_stat | awk '/page size of/{p=$8} /^Pages (free|inactive|speculative):/{s+=$NF} END{printf "%d", s*p/1048576}')
      disk=$(df -Pk /System/Volumes/Data | awk 'END{printf "\"diskFreeGb\":%d,\"diskTotalGb\":%d", $4/1048576, $2/1048576}')
      curl -s -m 4 -X POST -H 'content-type: application/json' \
        -d "{\"model\":\"$cpu\",\"gpu\":\"$gpu\",\"cores\":$cores,\"load\":$load,\"totalMb\":$total,\"freeMb\":$free,$disk}" \
        http://127.0.0.1:4191/api/host-stats >/dev/null
    done

  }
}
```

</details>

<details>
<summary><b>Docker on Linux</b> (terminal)</summary>

```sh
{
  docker rm -f rct-node >/dev/null 2>&1

  docker run -d --name rct-node --pull always \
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
    -e RCT_STOP_WITH_WINDOW=1 \
    -e RCT_JOIN_TOKEN=rctswarm_YOUR_INVITE \
    --entrypoint sh ghcr.io/sebthedoc/rct-node:latest -c '
      iptables -A OUTPUT ! -o lo -m conntrack --ctstate NEW -d 10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,169.254.0.0/16,100.64.0.0/10 -j REJECT &&
      ip6tables -A OUTPUT ! -o lo -j REJECT &&
      exec setpriv --reuid=1000 --regid=1000 --clear-groups --inh-caps=-all --bounding-set=-all --no-new-privs tini -- /app/entrypoint.sh
    ' && {

    docker exec rct-node sh -c "echo Your code:; until curl -sf http://127.0.0.1:4191/api/status | jq -r '.supervisor.code // empty' | grep .; do sleep 1; done"
    (xdg-open http://localhost:4191 >/dev/null 2>&1 &)

    cpu=$(awk -F': ' '/^model name/{print $2; exit}' /proc/cpuinfo | tr -d '"\\')
    gpu=$(nvidia-smi --query-gpu=name --format=csv,noheader 2>/dev/null | head -1 | tr -d '"\\')
    cores=$(nproc)
    total=$(awk '/^MemTotal/{printf "%d", $2/1024}' /proc/meminfo)
    cpu_times() { awk '/^cpu /{print $2+$3+$4+$7+$8+$9, $2+$3+$4+$5+$6+$7+$8+$9}' /proc/stat; }
    before=$(cpu_times)
    while sleep 5; do
      now=$(cpu_times)
      busy=$(echo "$before $now" | awk '{d=$4-$2; printf "%d", d ? 100*($3-$1)/d : 0}')
      before=$now
      free=$(awk '/^MemAvailable/{printf "%d", $2/1024}' /proc/meminfo)
      curl -s -m 4 -X POST -H 'content-type: application/json' \
        -d "{\"model\":\"$cpu\",\"gpu\":\"$gpu\",\"cores\":$cores,\"cpuPercent\":$busy,\"totalMb\":$total,\"freeMb\":$free}" \
        http://127.0.0.1:4191/api/host-stats >/dev/null
    done

  }
}
```

</details>

**To stop it at once:** `docker rm -f rct-node`

**What they do**

| Part | What it does |
|---|---|
| `docker rm -f rct-node` | Removes an older copy of the node, if there is one. Its saved approval stays. |
| `docker run -d --name rct-node` | Starts the node in the background. |
| `--pull always` | Fetches the newest version of the program first. |
| `--user 0:0 --cap-drop ALL --cap-add …` | Takes away all special rights except the four needed to close the network and start the node (last three rows). The node itself runs without any. |
| `--security-opt no-new-privileges:true` | No program inside can gain more rights. |
| `--read-only` | The container's own system cannot be changed. |
| `--pids-limit 8192` | A ceiling on the number of processes. |
| `--tmpfs /tmp` | Temporary files stay in memory and vanish when it stops. |
| `-v rct-node-data`, `-v rct-node-work` | Two storage areas of the node's own, for its settings and its work. **None of your folders is shared.** |
| `--dns` | Looks up names from public servers, because your router is closed to it. |
| `-p 127.0.0.1:4191:4191` | Opens the node's page to this computer only. |
| `-e RCT_STOP_WITH_WINDOW=1` | Closing the window stops the node, within about a minute. |
| `-e RCT_JOIN_TOKEN` | Your invite. |
| `iptables …` | Closes your home network: router, printers, other computers. |
| `ip6tables …` | Closes IPv6, which could be a way around that. |
| `exec setpriv …` | Only now starts the node, as an ordinary user with no special rights. If closing the network failed, it does not start. |
| `exec rct-node sh -c "echo Your code: …"` | Prints your machine's code. Send it to Sebastian, who approves the machine by it. |
| `open`, `xdg-open` or `Start-Process` | Opens the node's page in your browser. |
| `while …` | Every 5 seconds tells the node how busy your computer is: processor and graphics card name, cores, load, memory and on macOS and Windows disk space, and no more. New work starts only when you are not using the power yourself. |

## Joining

The computing is handed out by Remote Unlimited, the software Sebastian Sonntag runs the research with. Its server is called the *relay* here, and its owner is Sebastian Sonntag.

1. The relay owner creates an invite token on the **Swarm nodes** page and sends it to you. One token works for every machine.
2. Start the node with the invite in its command, or paste the token on http://localhost:4191.
3. The node makes its own id and secret and shows a short code. It stays **pending** until the owner approves it by hand.

Before approval the node gets nothing. After approval it downloads the agent and connects, and **the relay owner can run shell commands in the container** (see [SECURITY.md](./SECURITY.md)). The relay sends it no project files or credentials.

## Layout

| Directory | For whom | Sandbox | Start |
|---|---|---|---|
| [`docker/`](./docker/) | You already use Docker | Locked-down container (`cap_drop: ALL`, `read_only`, no host mounts, no root) | `./docker/start.sh` |
| [`mac/`](./mac/) | macOS **without Docker** (Apple silicon, macOS 26+) | Apple's `container`: a small virtual machine per container | [One command](#macos) |
| [`linux/`](./linux/) | Linux **without Docker** | Rootless Podman, or a `krunvm` microVM (`KVM`) | [One command](#linux) |
| [`windows/`](./windows/) | Windows **without Docker** | `wslc`, the container tool in Windows Subsystem for Linux | [One command](#windows) |
| [`config-ui/`](./config-ui/) | Shared local admin page | Bound to `127.0.0.1:4191` only | Automatic |

## Auditability and security

Read [SECURITY.md](./SECURITY.md): it lists everything this repository does, what it does **not** do (no shared home directory, no access to SSH keys or the Keychain), and the commands to check that yourself before starting.

## Protocol

See [PROTOCOL.md](./PROTOCOL.md) for the proposal on how CPU, RAM, disk and subscription data reach Remote Unlimited in the `hello` and `pong` messages.

## Show the host computer's processor and load

The commands above already do this. Only if you started the node another way (`./docker/start.sh` or a microVM), paste one of these into a terminal on the host and leave it open. The container sees only its own sandbox; this sends the processor and graphics card names, cores, load, total and free memory and disk space to the node's own page on `localhost`, which passes them to the owner. Nothing is installed or downloaded. Stop it with Ctrl+C.

**Memory.** With Docker Desktop, jobs can use only what Docker's virtual machine gets, often a small part of the computer. The [macOS](#macos) and [Windows](#windows) commands do not use Docker and give up to three quarters with nothing to set. To stay on Docker Desktop, raise Settings → Resources → *Memory limit* (macOS) or `memory=` under `[wsl2]` in `%UserProfile%\.wslconfig` (Windows). Docker Engine on Linux has no such limit.

Separately, the node measures its own speed once per start: a floating point loop on one core and on all cores, and a matrix multiplication (GFLOPS).

**macOS (Terminal)** (with Apple's `container`, write `container exec rct-node curl` in place of `curl`)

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
