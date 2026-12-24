# Resource & Subscription Telemetry Protocol

Ehdotus kevyeen laajennukseen Remote Unlimitedin olemassa olevaan `hello`- ja `pong`-protokollaan (`agent/src/index.js`, 20 sekunnin heartbeat). Näin relay näkee jokaisesta yhdistetystä nodesta sekä **kapasiteetin** että **reaaliaikaisen käytön** ilman uusia WebSocket-yhteyksiä tai inbound-portteja.

## 1. `hello`-viesti (yhteyden avauksessa)

Lisätään kentät `nodeKind`, `resources` ja `subscriptions`:

```json
{
  "t": "hello",
  "agentId": "node-...",
  "label": "Matti-Desktop",
  "nodeKind": "contributor",
  "resources": {
    "capturedAt": "2026-12-24T09:00:00.000Z",
    "hostname": "matti-pc",
    "platform": "linux 6.8.0",
    "arch": "x64",
    "cpu": {
      "cores": 16,
      "model": "AMD Ryzen 9",
      "usedPercent": 12,
      "loadAvg1m": 1.12,
      "loadAvg5m": 0.94,
      "loadAvg15m": 0.81,
      "configuredCapPercent": null
    },
    "memory": {
      "totalMb": 32768,
      "hostTotalMb": 32768,
      "usedMb": 6120,
      "freeMb": 26648,
      "usedPercent": 19,
      "cgroupLimited": false,
      "configuredCapMb": null
    },
    "disk": {
      "totalGb": 400.0,
      "usedGb": 42.3,
      "freeGb": 357.7,
      "ourDataMb": 148.5,
      "ourWorkspaceMb": 612.0,
      "ourUsedMb": 760.5
    },
    "intervalSec": 60,
    "mode": "unlimited"
  },
  "subscriptions": [
    { "id": "claude", "installed": true, "signedIn": true },
    { "id": "codex", "installed": true, "signedIn": false },
    { "id": "opencode", "installed": true, "signedIn": false },
    { "id": "agy", "installed": false, "signedIn": false }
  ]
}
```

## 2. `pong`-viesti (resurssit **enintään 1× minuutissa**)

Itse `ping` → `pong` -yhteystarkistus kulkee edelleen 20 s välein, mutta **`resources`- ja levytilatiedot (`du -sk` `/data` + `/workspace`) mitataan ja lähetetään korkeintaan kerran minuutissa** (`intervalSec: 60`), jotta kuorma pysyy minimaalisena:

```json
{
  "t": "pong",
  "sourceAt": 1766566800000,
  "resources": { "...sama muoto kuin /api/resources..." },
  "subscriptions": [
    { "id": "claude", "installed": true, "signedIn": true }
  ]
}
```

## 3. Mitä Remote Unlimited voi tehdä tällä tiedolla

1. **Machines / Nodes -näkymä**: näyttää jokaisen noden CPU-ytimet, RAMin (käytetty / vapaa / rajoittamaton), kuorman ja vapaan levytilan.
2. **Työnohjaus (scheduling)**: ohjaa raskaat RAM/CPU-tehtävät nodelle, jolla on eniten vapaata muistia ja matalin kuorma.
3. **Tilauspohjainen reititys**: jos nodella ei ole AI-tilauksia (`signedIn: false`), se kelpaa silti kaikkeen laskentaan (testit, buildit, indeksointi, dataprosessointi). AI-turnit ohjataan vain nodeille, joilla tarvittava tilaus on kirjautuneena.
4. **Oma suojaus**: käyttäjä voi halutessaan asettaa pehmeän katon (`configuredCapPercent` / `configuredCapMb`) konffisivulta tai kovan Docker-rajan (`cpus`, `mem_limit`).

## 4. Yhteensopivuus

- Taaksepäin yhteensopiva: vanhat agentit eivät lähetä `resources`/`subscriptions`-kenttiä, joten relay käsittelee puuttuvat arvot `null`:ina.
- Sama rakenne löytyy jo valmiina tämän repon paikallisesta rajapinnasta: `GET http://localhost:4190/api/resources`.
