# Windows without Docker

Runs the same image with `wslc`, the container tool that Microsoft ships in [Windows Subsystem for Linux](https://learn.microsoft.com/en-us/windows/wsl/wsl-container) (WSL 2.9.3 or newer). Containers run in a virtual machine; no Docker Desktop.

Paste into PowerShell:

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

  & $wslc rm -f rct-node 2>$null | Out-Null
  if (Get-Command docker -ErrorAction SilentlyContinue) {
    docker rm -f rct-node 2>$null | Out-Null
  }

  $settings = "$env:LOCALAPPDATA\wslc\settings.yaml"
  if (!(Test-Path $settings)) {
    New-Item -Force -ItemType Directory (Split-Path $settings) | Out-Null
    $gb = [math]::Floor((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory * 0.75 / 1GB)
    Set-Content $settings "session:`n  memorySize: ${gb}GB`n  hostLoopback: none"
    if (!(& $wslc ps -q)) { & $wslc system session terminate }
  }

  $start = @(
    'iptables -A OUTPUT ! -o lo -m conntrack --ctstate NEW -d 10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,169.254.0.0/16,100.64.0.0/10 -j REJECT'
    'ip6tables -A OUTPUT ! -o lo -j REJECT'
    'exec setpriv --reuid=1000 --regid=1000 --clear-groups --inh-caps=-all --bounding-set=-all --no-new-privs tini -- /app/entrypoint.sh'
  ) -join ' && '

  & $wslc run -d --name rct-node --pull always --restart always `
    --user 0:0 --cap-drop ALL `
    --cap-add NET_ADMIN --cap-add SETUID --cap-add SETGID --cap-add SETPCAP `
    --tmpfs /tmp `
    -v rct-node-data:/data `
    -v rct-node-work:/workspace `
    --dns 1.1.1.1 --dns 8.8.8.8 `
    -p 127.0.0.1:4191:4191 `
    -e RCT_ENGINE=wslc `
    -e RCT_JOIN_TOKEN=rctswarm_YOUR_INVITE `
    --entrypoint sh ghcr.io/sebthedoc/rct-node:latest -c $start
}
```

**What it does**

| Part | What it does |
|---|---|
| `wsl --install`, `wsl --update` | Installs or updates Windows Subsystem for Linux if its container tool `wslc` is missing. Windows asks for permission. |
| `rm -f rct-node` | Removes an older copy of the node, if there is one. Its saved approval stays. |
| `$settings` | Writes the settings file of `wslc`, **only if you have none**: at most three quarters of the memory, and no access from containers to services on your own computer. Applies to every `wslc` container. |
| `run -d --name rct-node` | Starts the node in the background. |
| `--pull always` | Fetches the newest version of the program first. |
| `--restart always` | Starts it again if it crashes. |
| `--user 0:0 --cap-drop ALL --cap-add …` | Takes away all special rights except the four needed to close the network and start the node (last three rows). The node itself runs without any. |
| `--tmpfs /tmp` | Temporary files stay in memory and vanish when it stops. |
| `-v rct-node-data`, `-v rct-node-work` | Two storage areas of the node's own, for its settings and its work. **None of your folders is shared.** |
| `--dns` | Looks up names from public servers, because your router is closed to it. |
| `-p 127.0.0.1:4191:4191` | Opens the node's page to this computer only. |
| `-e RCT_ENGINE` | Tells the page which tool runs the node. |
| `-e RCT_JOIN_TOKEN` | Your invite. |
| `iptables …` | Closes your home network: router, printers, other computers. |
| `ip6tables …` | Closes IPv6, which could be a way around that. |
| `exec setpriv …` | Only now starts the node, as an ordinary user with no special rights. If closing the network failed, it does not start. |

If Windows needs a restart after installing, paste the command again. The settings file is [`%LOCALAPPDATA%\wslc\settings.yaml`](https://learn.microsoft.com/en-us/windows/wsl/wsl-container-settings).

- `wslc` has no read-only option, so unlike with Docker the container's own system is not read-only. The process is still unprivileged and cannot change it.
- **After restarting the computer**, paste the command again. The machine keeps its approval.
- The node's page: http://localhost:4191
- Pause and continue: `wslc stop rct-node`, `wslc start rct-node`
- Remove everything: `wslc rm -f rct-node; wslc volume rm rct-node-data rct-node-work`
