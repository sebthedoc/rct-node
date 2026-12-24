# Turvallisuus ja läpinäkyvyys (Audit-opas)

Tämän repon periaate on **mahdollisimman pieni ja helposti tarkistettava koodi**. Voit lukea koko repon läpi muutamassa minuutissa ja varmistaa, ettei missään ole piilotettua host-pääsyä tai epämääräistä verkkoliikennettä.

## Mitä tämä projekti EI koskaan tee

- **Ei jaa isäntäkoneen kansioita** (ei `~/Documents`, ei `~/.ssh`, ei selaimen profiileja, ei `/mnt/c`).
- **Ei käytä host-verkkoa** eikä avaa portteja internetiin (vain `127.0.0.1:4190` paikallista hallintasivua varten).
- **Ei aja rootina** Docker-kontissa (`USER 1000:1000`, `cap_drop: ALL`, `no-new-privileges`, `read_only` juurijärjestelmä, `pids_limit: 256`).
- **Estää kotiverkon Docker Composessa** (`sandbox_internal` on `internal: true`, kaikki ulos menevä liikenne kulkee `egress-proxy`:n ja [`docker/egress-allowlist.txt`](./docker/egress-allowlist.txt):n läpi).
- **Ei sisällä ulkoisia npm-riippuvuuksia** hallintasivussa (`config-ui/server.mjs` käyttää vain Node.js:n sisäänrakennettuja moduuleja).
- **Ei vaadi AI-tilauksia** — kone voi jakaa pelkkää laskentatehoa.

## Miten kukin alusta eristää ajon

| Alusta | Eristysmekanismi | Varmista itse |
|---|---|---|
| **Docker Compose** ([`docker/`](./docker/)) | `internal: true` verkko + Squid egress allowlist (estää LANin & listaamattomat domainit), `USER 1000:1000`, `cap_drop: ALL`, `no-new-privileges`, `read_only`, `pids_limit: 256`, ei bind-mountteja | Katso `docker/docker-compose.yml`, `docker/squid.conf`, `docker/egress-allowlist.txt` |
| **macOS** ([`mac/`](./mac/)) | `krunvm` / `libkrun` **microVM** (Applen `Hypervisor.framework`, erillinen kernel, ei `--volume`-vipua) | Katso `mac/start.sh` |
| **Linux** ([`linux/`](./linux/)) | `krunvm` / `libkrun` **microVM** (`KVM`, erillinen kernel, ei `--volume`-vipua) | Katso `linux/start.sh` |
| **Windows** ([`windows/`](./windows/)) | WSL2-VM (Hyper-V), jossa `automount.enabled = false`, `interop.enabled = false`, `appendWindowsPath = false` | Katso `windows/start.ps1` |

## Image-alkuperän tarkistus (Supply chain)

GitHub Actions (`.github/workflows/docker-image.yml`) tuottaa jokaiselle julkaistulle GHCR-imagelle **SLSA build provenance -attestaation** ja tulostaa muuttumattoman `@sha256:...`-tiivisteen:

```bash
gh attestation verify oci://ghcr.io/sebthedoc/rct-node:latest --owner sebthedoc
```

## Nopea tarkistus ennen käynnistystä

```bash
# Tarkista, että missään skriptissä ei jaeta kotikansioita tai ajeta privileged-tilassa
grep -rnE "/Users|/home|/mnt/c|network_mode|privileged" docker/ mac/ linux/ windows/ config-ui/

# Tarkista config-ui:n riippuvuudet (vain node:* sisäänrakennetut)
grep -n "import " config-ui/server.mjs
```

## Sandboxin täydellinen tyhjennys

- Docker: `./docker/stop.sh && docker volume rm docker_rct-node-data`
- macOS: `./mac/stop.sh --wipe`
- Linux: `./linux/stop.sh --wipe`
- Windows: `.\windows\stop.ps1 -Wipe`
