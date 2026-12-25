# Security and transparency (audit guide)

**Remote commands are the purpose, not a flaw.** This program exists so that the relay owner and their AI agents can use your computer's processor and memory by running commands on it, **only inside the container**. What to check here is therefore not whether they can run commands (they can, any command), but whether the container keeps them away from the rest of your computer.

The principle of this repository is **as little code as possible, easy to check**. You can read the whole repository in a few minutes and confirm that there is no hidden host access or unexplained network traffic.

## What this project NEVER does

- **It does not share host directories** (no `~/Documents`, no `~/.ssh`, no browser profiles, no `/mnt/c`).
- **It does not use the host network** or open ports to the internet (only `127.0.0.1:4191` for the local admin page).
- **It does not run as root** in the Docker container (`USER 1000:1000`, `cap_drop: ALL`, `no-new-privileges`, `read_only` root filesystem, `pids_limit: 8192`).
- **It blocks your home network under Docker Compose** (`sandbox_internal` is `internal: true`; all outbound traffic goes through `egress-proxy` and [`docker/egress-allowlist.txt`](./docker/egress-allowlist.txt)).
- **It has no external npm dependencies** in the admin page (`config-ui/` uses only Node.js built-in modules).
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

**Once approved, the owner — and AI agents of the owner that they have given your machine to — can run any shell command inside your container**, several at once, and read the output. A job starts in a throwaway folder under `/workspace`, but it runs as the same user as everything else in the container, so it **can read the `/data` volume, including any AI subscription you signed in to there**. Do not sign in to an account you would not let the owner use. It cannot reach your host's files; nor, with Docker Compose or the commands in this repository for Docker, Podman, macOS and Windows, your home network (below). With `krunvm` (`linux/start.sh`) assume it can reach your home network. Stop the container to end it (`docker stop rct-node`).

The node also runs whatever agent the relay ships.

## What you decide yourself

The page at http://localhost:4191 carries these out on your computer ([`config-ui/jobs.mjs`](./config-ui/jobs.mjs)), without asking the relay:

- **Don't start new work**: the agent refuses new jobs, the running ones finish.
- **Pause now**: every process of every job is also frozen (`SIGSTOP`) and goes on when you resume. It keeps its memory meanwhile.
- **Processor limit**: jobs are held to that many cores, also those already running (`taskset`). **Memory limit**: new jobs start only below it; a running one is not cut.

These are meant for jobs that behave. A command written to get around them could; the certain ways are to stop the container and the container's own limits.

The page also shows the full command of every running job. It loads nothing from the internet.

## Your home network is closed in the command itself

The start commands for Docker, Podman, macOS and Windows do this, in plain sight, before the node starts:

```sh
iptables -A OUTPUT ! -o lo -m conntrack --ctstate NEW -d 10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,169.254.0.0/16,100.64.0.0/10 -j REJECT &&
ip6tables -A OUTPUT ! -o lo -j REJECT &&
exec setpriv --reuid=1000 --regid=1000 --clear-groups --inh-caps=-all --bounding-set=-all --no-new-privs tini -- /app/entrypoint.sh
```

1. No new connections to private addresses: your router, printers, network drives, other computers, and this computer through the container's gateway.
2. No IPv6 at all, because home devices can have public IPv6 addresses.
3. The node starts as an unprivileged user without any capability, so nothing in it can remove the rules. The container starts as root with four capabilities only for these lines. If a rule fails, the node does not start.

Names are looked up from public servers (`--dns`), as your router no longer answers. The rules are set by the `iptables` program in the image. To test the result, use your own router's address (`docker`, `container` or `wslc`); it must print `blocked`:

```sh
docker exec -u 1000 rct-node sh -c "curl -s -m 5 -o /dev/null http://192.168.1.1 && echo OPEN || echo blocked"
```

## How each platform isolates the run

| Platform | Isolation | Check it yourself |
|---|---|---|
| **Docker Compose** ([`docker/`](./docker/)) | `internal: true` network + Squid egress allowlist (blocks the LAN and unlisted domains), `USER 1000:1000`, `cap_drop: ALL`, `no-new-privileges`, `read_only`, `pids_limit: 8192`, no bind mounts | Read `docker/docker-compose.yml`, `docker/squid.conf`, `docker/egress-allowlist.txt` |
| **macOS** ([`mac/`](./mac/)) | Apple's `container`: a **virtual machine per container** with its own kernel, `USER 1000:1000`, no capabilities, read-only system, no host folders | Read the macOS command in `README.md` |
| **Linux, Podman** ([`linux/`](./linux/)) | Rootless Podman: the container's root is your own unprivileged user, `USER 1000:1000`, no capabilities, read-only system, no host folders | Read the Linux command in `README.md` |
| **Linux, microVM** ([`linux/`](./linux/)) | `krunvm` / `libkrun` **microVM** (`KVM`, separate kernel, no `--volume` flag) | Read `linux/start.sh` |
| **Windows** ([`windows/`](./windows/)) | `wslc`: containers in a WSL virtual machine, `USER 1000:1000`, no capabilities, no host folders, `hostLoopback: none`. The system is not read-only (`wslc` has no such option) | Read the Windows command in `README.md` |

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
- macOS: `container rm -f rct-node; container volume rm rct-node-data rct-node-work`
- Linux: `./linux/stop.sh --wipe`
- Windows: `wslc rm -f rct-node; wslc volume rm rct-node-data rct-node-work`
