# Windows stop / wipe helper for the rct-node WSL2 sandbox.

param(
  [string]$DistroName = "rct-node",
  [switch]$Wipe
)

$ErrorActionPreference = "Stop"

if ($Wipe) {
  Write-Host "Deleting WSL2 sandbox '$DistroName'..."
  wsl.exe --unregister $DistroName
  Write-Host "Sandbox '$DistroName' deleted (clean start next time)."
} else {
  Write-Host "Stopping WSL2 sandbox '$DistroName'..."
  wsl.exe --terminate $DistroName
  Write-Host "Stopped. To wipe it completely, run: .\windows\stop.ps1 -Wipe"
}
