# Docker (`rct-node`)

`docker/`-hakemistossa on lukittu, läpinäkyvä Docker-ajoympäristö kolmella pienellä kontilla:

| Kontti | Rooli | Verkko |
|---|---|---|
| `rct-node` | Itse laskentanode (ei rootia, `cap_drop: ALL`, `read_only`, `pids_limit: 256`, ei host-mountteja) | **Vain** `sandbox_internal` (`internal: true`) — ei suoraa pääsyä kotiverkkoon tai internetiin |
| `egress-proxy` | Läpinäkyvä Squid-allowlist-proxy ([`squid.conf`](./squid.conf), [`egress-allowlist.txt`](./egress-allowlist.txt)) | `sandbox_internal` + `egress_out` — estää kaikki LAN-osoitteet ja listaamattomat domainit |
| `ui-bridge` | Kapea `socat`-silta hallintasivulle (`127.0.0.1:4190`) | `sandbox_internal` + `ui_host` |

## 1. Suositeltu tapa: Docker Compose (estää myös kotiverkon)

```bash
./docker/start.sh    # käynnistää kaikki kolme konttia ja avaa http://localhost:4190
./docker/stop.sh     # pysäyttää kaiken
```

> **Pelkkä laskenta ilman AI-tilauksia?** Kommentoi AI-domainit pois tiedostosta [`egress-allowlist.txt`](./egress-allowlist.txt), jolloin kontti ei voi ottaa yhteyttä mihinkään muuhun kuin Remote Unlimitediin (`.quantitative.fi`).

## 2. Yhden komennon pikakäynnistys (valmis GHCR-image)

Jos haluat käynnistää pelkän `rct-node`-kontin ilman kloonausta (huom: ilman Composea kotiverkon egress-suodatusta ei ole mukana):

```bash
docker run -d --name rct-node --restart unless-stopped \
  --user 1000:1000 \
  --cap-drop=ALL --security-opt no-new-privileges:true \
  --read-only --pids-limit 256 \
  --tmpfs /tmp:size=256m,noexec,nosuid --tmpfs /workspace:size=2g,nosuid \
  -p 127.0.0.1:4190:4190 \
  -v rct-node-data:/data \
  ghcr.io/sebthedoc/rct-node:latest
```

> **Digest-kiinnitys (`@sha256:...`):** Jos haluat varmistaa ettei image muutu koskaan huomaamatta, käytä `:latest`-tagin sijaan GitHub Actions -yhteenvedon `@sha256:...`-tiivistettä. Voit myös tarkistaa alkuperän komennolla:
> ```bash
> gh attestation verify oci://ghcr.io/sebthedoc/rct-node:latest --owner sebthedoc
> ```
>
> **Private repo:** Niin kauan kuin repo ja GHCR-paketti ovat yksityisiä, lataaminen vaatii ensin `docker login ghcr.io`.

## 3. Todista itse, että LAN on estetty

Kun `./docker/start.sh` on päällä:

```bash
# 1. Kotiverkon reititin / sisäverkko — PITÄÄ EPÄONNISTUA
docker exec rct-node curl -m 5 -sS -o /dev/null -w "%{http_code}\n" http://192.168.1.1 || echo "ESTETTY (OK)"

# 2. Listaamaton ulkoinen domain — PITÄÄ EPÄONNISTUA (403)
docker exec rct-node curl -m 5 -sS -o /dev/null -w "%{http_code}\n" https://example.com

# 3. Allowlistissa oleva relay — PITÄÄ SALLIA
docker exec rct-node curl -m 5 -sS -o /dev/null -w "%{http_code}\n" https://remote.quantitative.fi
```

## Pysäytys ja tyhjennys

```bash
./docker/stop.sh
docker volume rm docker_rct-node-data   # valinnainen: poistaa myös tallennetut asetukset
```
