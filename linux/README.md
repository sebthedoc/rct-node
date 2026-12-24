# Linux (ilman Docker-daemonia)

Tämä hakemisto ajaa saman `rct-node` OCI-imagen kevyessä **microVM:ssä** Linuxin **KVM**:n ja `libkrun`/`krunvm`:n päällä.

## Käynnistys ja pysäytys (KVM + krunvm)

```bash
./linux/start.sh          # käynnistää microVM:n ja avaa http://localhost:4190
./linux/stop.sh           # pysäyttää VM:n
./linux/stop.sh --wipe    # poistaa VM:n ja kaiken sen sisällä olleen
```

## Valinnaiset rajat

```bash
RCT_CPUS=8 RCT_MEM_MB=16384 ./linux/start.sh
```

## Jos `/dev/kvm` ei ole käytettävissä

Voit ajaa saman imagen **rootless Podmanilla** ilman daemonia:

```bash
podman run --rm -it \
  --cap-drop=ALL --security-opt no-new-privileges \
  --read-only --tmpfs /tmp:size=256m,noexec,nosuid --tmpfs /workspace:size=2g,nosuid \
  -p 127.0.0.1:4190:4190 \
  -v rct-node-data:/data \
  ghcr.io/sebthedoc/rct-node:latest
```

Tai käytä [`docker/`](../docker/)-hakemistoa.

## Turvallisuustarkistus

Avaa [`start.sh`](./start.sh) — se on alle 55 riviä:
- **Ei `--volume`-vipua** → isäntäkoneen tiedostot eivät näy VM:n sisällä.
- **Erillinen Linux-kernel (KVM)** → oikea hypervisor-eristys.
- **`./linux/stop.sh --wipe`** tuhoaa koko VM:n levyineen.
