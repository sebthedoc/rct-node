# Windows stop / wipe helper for the rct-node WSL2 sandbox.

param(
  [string]$DistroName = "rct-node",
  [switch]$Wipe
)

$ErrorActionPreference = "Stop"

if ($Wipe) {
  Write-Host "Poistetaan WSL2-sandbox '$DistroName' kokonaan..."
  wsl.exe --unregister $DistroName
  Write-Host "Sandbox '$DistroName' poistettu (puhdas aloitus seuraavalla kerralla)."
} else {
  Write-Host "Pysaytetaan WSL2-sandbox '$DistroName'..."
  wsl.exe --terminate $DistroName
  Write-Host "Pysaytetty. Tyhjentaaksesi kokonaan, aja: .\windows\stop.ps1 -Wipe"
}
