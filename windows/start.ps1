# Windows runner using a locked-down WSL2 Linux VM (no Docker Desktop needed).
#
# Audit note:
# - /etc/wsl.conf disables Windows drive automount (no /mnt/c), disables interop
#   (Linux cannot execute .exe binaries), and disables Windows PATH injection.
# - Config UI is accessed on http://localhost:4190.

param(
  [string]$DistroName = "rct-node",
  [int]$Port = 4190
)

$ErrorActionPreference = "Stop"

if (-not (Get-Command wsl.exe -ErrorAction SilentlyContinue)) {
  Write-Host "WSL2 ei ole asennettuna."
  Write-Host "Asenna se (kerran) PowerShellissa yllapitajana: wsl --install --no-distribution"
  exit 1
}

# Check if distro exists already
$existing = (wsl.exe --list --quiet 2>$null) -split "`r?`n" | Where-Object { $_ -and $_.Trim() -eq $DistroName }

if (-not $existing) {
  Write-Host "WSL2-sandboxia '$DistroName' ei ole viela tuotu."
  Write-Host "Katso windows/README.md: tuo lukittu juurikuva (rootfs.tar) komennolla:"
  Write-Host "  wsl --import $DistroName `$env:LOCALAPPDATA\rct-node .\rct-node-rootfs.tar --version 2"
  exit 1
}

# Ensure locked-down /etc/wsl.conf before starting the workload
$wslConf = @"
[automount]
enabled = false
mountFsTab = false

[interop]
enabled = false
appendWindowsPath = false

[user]
default = node
"@

Write-Host "Varmistetaan lukittu /etc/wsl.conf sandboxissa '$DistroName'..."
wsl.exe -d $DistroName -u root -- sh -c "cat > /etc/wsl.conf <<'EOF'
$wslConf
EOF"

# Restart distro once so automount/interop settings take effect immediately
wsl.exe --terminate $DistroName | Out-Null

Write-Host "Kaynnistetaan rct-node sandboxissa '$DistroName'..."
Start-Process "http://localhost:$Port" | Out-Null
wsl.exe -d $DistroName -u node -- env RCT_CONFIG_PORT=$Port /app/entrypoint.sh
