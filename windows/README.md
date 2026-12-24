# Windows without Docker

Runs the same image with `wslc`, the container tool that Microsoft ships in [Windows Subsystem for Linux](https://learn.microsoft.com/en-us/windows/wsl/wsl-container) (WSL 2.9.3 or newer). Containers run in a virtual machine; no Docker Desktop.

Paste into PowerShell:

```powershell
$w="$env:ProgramFiles\WSL\wslc.exe"; if(!(Test-Path $w)){wsl --install --no-distribution; wsl --update}; if(!(Test-Path $w)){Write-Host 'Restart the computer, then paste this command again.'; cmd /c exit 1}else{& $w rm -f rct-node 2>$null|Out-Null; if(Get-Command docker -ErrorAction SilentlyContinue){docker rm -f rct-node 2>$null|Out-Null}; $s="$env:LOCALAPPDATA\wslc\settings.yaml"; if(!(Test-Path $s)){New-Item -Force -ItemType Directory (Split-Path $s)|Out-Null; $m=[math]::Floor((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory*0.75/1GB); Set-Content $s "session:`n  memorySize: ${m}GB`n  hostLoopback: none"; if(!(& $w ps -q)){& $w system session terminate}}; & $w run -d --pull always --name rct-node --restart always --user 1000:1000 --cap-drop ALL --tmpfs /tmp -v rct-node-data:/data -v rct-node-work:/workspace -p 127.0.0.1:4191:4191 -e RCT_ENGINE=wslc -e RCT_JOIN_TOKEN=rctswarm_YOUR_INVITE ghcr.io/sebthedoc/rct-node:latest}
```

Step by step: installs or updates WSL if `wslc` is missing (Windows asks for permission; if a restart is needed, paste the command again after it); replaces an older `rct-node`; writes [`%LOCALAPPDATA%\wslc\settings.yaml`](https://learn.microsoft.com/en-us/windows/wsl/wsl-container-settings) **only if there is none**; starts the container as an unprivileged user with no capabilities and none of your folders.

That settings file holds two lines: `memorySize`, three quarters of the memory instead of the default half, and `hostLoopback: none`, which takes away the name containers can use to reach services on your own computer. It applies to every `wslc` container you run.

- `wslc` has no read-only option, so unlike with Docker the container's own system is not read-only. The process is still unprivileged and cannot change it.
- **After restarting the computer**, paste the command again. The machine keeps its approval.
- The node's page: http://localhost:4191
- Pause and continue: `wslc stop rct-node`, `wslc start rct-node`
- Remove everything: `wslc rm -f rct-node; wslc volume rm rct-node-data rct-node-work`
