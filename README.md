# rct-node — Remote Unlimited Compute Node

Kevyt, eristetty ja täysin läpinäkyvä laskentanode, jonka kuka tahansa voi käynnistää omalla koneellaan antaakseen **CPU:ta ja RAMia** (ja halutessaan omia AI-tilauksiaan) **Remote Unlimitedin** käyttöön.

- **Yksi OCI/Docker-image, neljä helppoa tapaa ajaa** — valitse omasi alta.
- **Vain ulospäin soittava** — ei portinohjauksia, ei kiinteää IP:tä.
- **Ei AI-tilauspakkoa** — kone auttaa pelkällä CPU:lla ja RAMilla.
- **Avoin & tarkistettava** — jokainen käynnistysskripti on pieni (~30–60 riviä). Katso [SECURITY.md](./SECURITY.md).

## Hakemistorakenne

| Hakemisto | Kenelle | Sandbox | Käynnistys |
|---|---|---|---|
| [`docker/`](./docker/) | Jos Docker on jo käytössä | Lukittu kontti (`cap_drop: ALL`, `read_only`, ei host-mountteja, ei rootia) | `./docker/start.sh` |
| [`mac/`](./mac/) | macOS **ilman Docker Desktopia** | `krunvm` / `libkrun` microVM (`Hypervisor.framework`) | `./mac/start.sh` |
| [`linux/`](./linux/) | Linux **ilman Docker-daemonia** | `krunvm` / `libkrun` microVM (`KVM`) tai rootless Podman | `./linux/start.sh` |
| [`windows/`](./windows/) | Windows **ilman Docker Desktopia** | Lukittu WSL2-VM (`automount=false`, `interop=false`) | `.\windows\start.ps1` |
| [`config-ui/`](./config-ui/) | Yhteinen paikallinen hallintasivu | Sidottu vain `127.0.0.1:4190` | Automaattisesti |

## Pika-aloitus

### Docker-käyttäjälle (yksi komento, valmis image)

```bash
docker run -d --name rct-node --restart unless-stopped \
  --user 1000:1000 \
  --cap-drop=ALL --security-opt no-new-privileges:true \
  --read-only --tmpfs /tmp:size=256m,noexec,nosuid --tmpfs /workspace:size=2g,nosuid \
  -p 127.0.0.1:4190:4190 \
  -v rct-node-data:/data \
  ghcr.io/sebthedoc/rct-node:latest
```

Avaa **http://localhost:4190**. (Huom: multi-arch `amd64`+`arm64`-kuva rakentuu GitHub Actionsissa osoitteeseen `ghcr.io/sebthedoc/rct-node:latest`; katso [`docker/README.md`](./docker/README.md) yksityisen/julkisen paketin huomio.)

### Reposta / ilman Dockeria

1. Valitse oma hakemistosi (`docker/`, `mac/`, `linux/` tai `windows/`) ja aja sen käynnistysskripti.
2. Avaa **http://localhost:4190**.
3. Näet reaaliaikaisen CPU-, RAM-, load- ja levytilakäytön, voit asettaa yhteyden ja (halutessasi) kirjautua omiin tekoälytilauksiisi.

## Tarkistettavuus ja turvallisuus

Lue [SECURITY.md](./SECURITY.md): siinä on lista kaikesta, mitä tämä repo tekee, mitä se **ei** tee (nolla jaettua kotikansiota, nolla pääsyä SSH-avaimiin tai Keychainiin), ja komennot joilla voit tarkistaa sen itse ennen käynnistystä.

## Protokolla

Katso [PROTOCOL.md](./PROTOCOL.md) ehdotuksesta, miten CPU-, RAM-, levy- ja tilaustiedot välitetään Remote Unlimitedille `hello`- ja `pong`-viestien mukana.
