# Docker (`rct-node`)

`docker/`-hakemistossa on kaikki Docker-ajoon liittyvä: `Dockerfile`, lukittu `docker-compose.yml`, `entrypoint.sh`, `start.sh` ja `stop.sh`.

## Yhden komennon ajo (valmis image, ei kloonausta)

Kun kuva on julkaistu GitHub Container Registryyn (GHCR, `.github/workflows/docker-image.yml`), Docker-käyttäjä voi ajaa noden suoraan yhdellä komennolla:

```bash
docker run -d --name rct-node --restart unless-stopped \
  --user 1000:1000 \
  --cap-drop=ALL --security-opt no-new-privileges:true \
  --read-only --tmpfs /tmp:size=256m,noexec,nosuid --tmpfs /workspace:size=2g,nosuid \
  -p 127.0.0.1:4190:4190 \
  -v rct-node-data:/data \
  ghcr.io/sebthedoc/rct-node:latest
```

Avaa sitten **http://localhost:4190**.

> **Huom (private repo):** Niin kauan kuin repo ja GHCR-paketti ovat yksityisiä, lataaminen vaatii ensin `docker login ghcr.io` -kirjautumisen. Kun olet valmis jakamaan tämän kavereille, vaihda pelkkä GHCR-paketin näkyvyys **Public**iksi (repo itsessään voi halutessasi pysyä yksityisenä tai muuttua julkiseksi).

### Pysäytys ja tyhjennys

```bash
docker stop rct-node && docker rm rct-node
docker volume rm rct-node-data   # valinnainen: poistaa myös tallennetut asetukset
```

## Ajo tästä reposta (Docker Compose)

```bash
./docker/start.sh    # rakentaa paikallisesti ja avaa http://localhost:4190
./docker/stop.sh     # pysäyttää kontin
```
