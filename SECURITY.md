# Security and transparency (audit guide)

The principle of this repository is **as little code as possible, easy to check**. You can read the whole repository in a few minutes and confirm that there is no hidden host access or unexplained network traffic.

## What this project NEVER does

- **It does not share host directories** (no `~/Documents`, no `~/.ssh`, no browser profiles, no `/mnt/c`).
- **It does not use the host network** or open ports to the internet (only `127.0.0.1:4190` for the local admin page).
- **It does not run as root** in the Docker container (`USER 1000:1000`, `cap_drop: ALL`, `no-new-privileges`, `read_only` root filesystem, `pids_limit: 8192`).
- **It blocks your home network under Docker Compose** (`sandbox_internal` is `internal: true`; all outbound traffic goes through `egress-proxy` and [`docker/egress-allowlist.txt`](./docker/egress-allowlist.txt)).
- **It has no external npm dependencies** in the admin page (`config-ui/server.mjs` uses only Node.js built-in modules).
- **It does not require AI subscriptions** — a machine can share compute alone.

## What a node can do towards the relay

Anyone who owns the machine can read everything in the container, including the node's secret, and can call the relay from it. The protection is therefore in what that secret opens:

| State | Opens |
|---|---|
| Only the invite token | Asking to join (at most 30 waiting at once) |
| Pending or rejected | Its own check-in |
| Approved | Check-in, downloading the agent source, the agent connection under its own id |

It is not a login, a pairing token or an API token: no sessions, projects, files, backups or credentials.

## What the relay owner can do on your machine

**Once approved, the owner — and AI agents of the owner that they have given your machine to — can run any shell command inside your container**, several at once, and read the output. A job starts in a throwaway folder under `/workspace`, but it runs as the same user as everything else in the container, so it **can read the `/data` volume, including any AI subscription you signed in to there**. Do not sign in to an account you would not let the owner use. It cannot reach your host's files; with Docker Compose it also cannot reach your home network, with plain `docker run` it can. Stop the container to end it (`docker stop rct-node`).

The node also runs whatever agent the relay ships.

## How each platform isolates the run

| Platform | Isolation | Check it yourself |
|---|---|---|
| **Docker Compose** ([`docker/`](./docker/)) | `internal: true` network + Squid egress allowlist (blocks the LAN and unlisted domains), `USER 1000:1000`, `cap_drop: ALL`, `no-new-privileges`, `read_only`, `pids_limit: 8192`, no bind mounts | Read `docker/docker-compose.yml`, `docker/squid.conf`, `docker/egress-allowlist.txt` |
| **macOS** ([`mac/`](./mac/)) | `krunvm` / `libkrun` **microVM** (Apple `Hypervisor.framework`, separate kernel, no `--volume` flag) | Read `mac/start.sh` |
| **Linux** ([`linux/`](./linux/)) | `krunvm` / `libkrun` **microVM** (`KVM`, separate kernel, no `--volume` flag) | Read `linux/start.sh` |
| **Windows** ([`windows/`](./windows/)) | WSL2 VM (Hyper-V) with `automount.enabled = false`, `interop.enabled = false`, `appendWindowsPath = false` | Read `windows/start.ps1` |

## Verifying where the image came from (supply chain)

GitHub Actions (`.github/workflows/docker-image.yml`) prints the immutable `@sha256:...` digest of every published GHCR image. A **SLSA build provenance attestation** is added only when the repository is public (GitHub does not offer it for user-owned private repositories), so the command below works only then:

```bash
gh attestation verify oci://ghcr.io/sebthedoc/rct-node:latest --owner sebthedoc
```

## Quick check before starting

```bash
# No script shares home directories or runs privileged
grep -rnE "/Users|/home|/mnt/c|network_mode|privileged" docker/ mac/ linux/ windows/ config-ui/

# config-ui dependencies (node:* built-ins only)
grep -n "import " config-ui/server.mjs
```

## Removing the sandbox completely

- Docker: `./docker/stop.sh && docker volume rm docker_rct-node-data`
- macOS: `./mac/stop.sh --wipe`
- Linux: `./linux/stop.sh --wipe`
- Windows: `.\windows\stop.ps1 -Wipe`
