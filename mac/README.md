# macOS (ilman Docker Desktopia)

Tämä hakemisto ajaa saman `rct-node` OCI-imagen kevyessä **microVM:ssä** Applen oman **Hypervisor.frameworkin** päällä (`krunvm` / `libkrun`). Ei Docker Desktopia, ei root-daemonia, ei jaettuja kotikansioita.

## Asennus (kerran)

```bash
brew tap slp/krun
brew install krunvm
```

> **Apple Silicon (M1/M2/M3/M4):** Suositeltu alusta.
> Halutessasi voit myös käyttää Applen omaa `container`-CLI:tä tai `docker/`-hakemistoa.

## Käynnistys ja pysäytys

```bash
./mac/start.sh          # käynnistää microVM:n ja avaa http://localhost:4190
./mac/stop.sh           # pysäyttää VM:n
./mac/stop.sh --wipe    # poistaa VM:n ja kaiken sen sisällä olleen
```

## Valinnaiset rajat

```bash
RCT_CPUS=4 RCT_MEM_MB=8192 ./mac/start.sh
```

Oletuksena käytetään koneen CPU-ytimiä ja ~75 % RAMista, jotta macOS pysyy sujuvana.

## Miten voit varmistaa, että tämä on turvallinen

Avaa [`start.sh`](./start.sh) — se on alle 50 riviä. Huomaa erityisesti:
- **Ei `--volume`-vipua** → VM ei näe yhtään isäntäkoneen kansiota (`~/Documents`, `~/.ssh`, Keychain jne. eivät ole olemassa VM:n sisällä).
- **Vain yksi portti:** `4190` paikallista konffisivua varten.
- **`./mac/stop.sh --wipe`** tuhoaa koko VM:n levyineen.
