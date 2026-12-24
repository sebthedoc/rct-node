# Windows (ilman Docker Desktopia)

Tämä hakemisto ajaa `rct-node`:n lukitussa **WSL2 Linux-VM:ssä** (Hyper-V-pohjainen virtualisointi) — ilman Docker Desktopin asennusta.

## Kertavalmistelu

1. Asenna WSL2 (PowerShell ylläpitäjänä, kerran):
   ```powershell
   wsl --install --no-distribution
   ```
2. Vie lukittu `rct-node` OCI-kuva `rootfs.tar`-tiedostoksi (esim. julkaisusta tai build-koneelta) ja tuo se erillisenä sandboxina:
   ```powershell
   mkdir "$env:LOCALAPPDATA\rct-node"
   wsl --import rct-node "$env:LOCALAPPDATA\rct-node" .\rct-node-rootfs.tar --version 2
   ```

## Käynnistys ja pysäytys

```powershell
.\windows\start.ps1          # lukitsee wsl.conf:in, käynnistää ja avaa http://localhost:4190
.\windows\stop.ps1           # pysäyttää sandboxin
.\windows\stop.ps1 -Wipe     # poistaa koko sandboxin levyineen
```

## Miten tämä on lukittu (tarkista `start.ps1`)

Skripti pakottaa `/etc/wsl.conf`-tiedostoon seuraavat rajoitukset **ennen käynnistystä**:
- `automount.enabled = false` → Windows-levyjä (`C:\`, `/mnt/c`) **ei liitetä** sandboxiin.
- `interop.enabled = false` → Linux ei pysty käynnistämään yhtään Windows-`.exe`-ohjelmaa.
- `appendWindowsPath = false` → Windowsin `PATH` ei vuoda sandboxiin.
- Ajetaan ei-root-käyttäjänä (`node`, UID 1000).

> Vaihtoehtoisesti Windowsilla toimii myös [`docker/`](../docker/) (Docker Desktop).
