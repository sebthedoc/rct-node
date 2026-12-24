# rct-node — Remote Unlimited Compute Node

Kevyt kontti (tai paikallinen agentti), jonka kuka tahansa voi käynnistää omalla koneellaan antaakseen **CPU:ta ja RAMia** (ja halutessaan omia AI-tilauksiaan) **Remote Unlimitedin** käyttöön.

- **Soittaa vain ulospäin** (outbound WebSocket) — ei portinohjauksia, ei kiinteää IP:tä, ei palomuurimuutoksia.
- **Kevyt levytilan suhteen** — ei raskaita tietokantoja tai Chromiumia; optimoitu RAM- ja CPU-käyttöön.
- **Ei rajoituksia oletuksena** — kontti saa käyttää koko koneen vapaan CPU:n ja RAMin (halutessasi voit asettaa rajat).
- **Tekoälytilaukset ovat täysin valinnaisia** — kone on arvokas pelkällä laskentateholla, vaikka käyttäjällä ei olisi yhtään AI-tilausta.
- **Paikallinen konffisivu** — osoitteessa `http://localhost:4190` (sidottu vain `127.0.0.1`).

## Pika-aloitus (Docker)

```bash
cp .env.example .env   # valinnainen: voit syöttää tokenin myös selaimessa
./start.sh
```

Avaa selain osoitteessa **http://localhost:4190**.

Sivulla näet:
- reaaliaikaisen CPU-, RAM-, load- ja levytilakäytön
- yhteyden asetukset (relay-osoite, koneen nimi, pairing token, valinnaiset rajat)
- asennettujen tekoälyagenttien tilan ja kirjautumiskomennot

### Pysäytys

```bash
./stop.sh
```

### Valinnaiset resurssirajat

Oletuksena `docker-compose.yml` **ei rajoita** CPU:ta tai RAMia. Jos haluat rajoittaa niitä kovasti, poista kommentit `docker-compose.yml`-tiedostosta:

```yaml
cpus: "4.0"
mem_limit: 8g
```

## AI-tilauksiin kirjautuminen (valinnaista)

Mikään näistä ei ole pakollinen. Kirjaudu vain niihin palveluihin, jotka sinulla on:

```bash
# Claude Code
docker exec -it rct-node claude

# OpenAI Codex
docker exec -it rct-node codex login

# OpenCode
docker exec -it rct-node opencode auth login
```

Kirjautumiset tallentuvat Docker-volyymiin `rct-node-data`, joten ne säilyvät uudelleenkäynnistysten yli.

## Ehdotus ei-teknisille käyttäjille (ilman Dockeria)

Docker vaatii asennuksen, virtualisoinnin ja komentorivin — siksi se ei ole paras ratkaisu henkilölle, joka ei ole IT-tyyppiä. Helpoin ratkaisu tällaiselle käyttäjälle on **yksi kaksoisklikattava sovellus**:

1. **Paras vaihtoehto (suositus): Kevyt Desktop / Tray App (Tauri + Node/sidecar)**
   - macOS: `RCT-Node.dmg` (vedä Applications-kansioon ja avaa)
   - Windows: `RCT-Node-Setup.exe` (Next → Finish)
   - Käynnistyessä valikkopalkkiin / system trayhin ilmestyy kuvake: **Päällä / Tauolla / Avaa asetukset / Lopeta**.
   - **Avaa asetukset** avaa tämän saman konffisivun (`localhost:4190`), jossa käyttäjä liittää vain kutsukoodin (tai QR-/linkki-koodin) ja halutessaan kirjautuu AI-tilaukseensa.
   - Ei Dockeria, ei terminaalia, ei komentojen kopioimista.
   - Sovelluksen käärijä (Tauri) on tyypillisesti vain ~10–15 MB ja kuluttaa minimaalisesti muistia.

2. **Kevyt väliaskel (ennen natiivia appia): Yhden rivin asennusskripti**
   - `curl -fsSL https://.../install.sh | sh` (macOS/Linux) tai PowerShell-rivi Windowsille.
   - Asentaa Node-agentin ja rekisteröi sen käynnistymään automaattisesti sekä avaa konffisivun.

## Protokolla

Katso [PROTOCOL.md](./PROTOCOL.md) ehdotuksesta, miten CPU-, RAM-, levy- ja tilaustiedot välitetään Remote Unlimitedille `hello`- ja `pong`-viestien mukana.
