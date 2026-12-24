# Resource & Subscription Telemetry Protocol

A proposed light extension to Remote Unlimited's existing `hello` and `pong` protocol (`agent/src/index.js`, 20-second heartbeat). The relay sees both the **capacity** and the **live usage** of every connected node without new WebSocket connections or inbound ports.

## 1. The `hello` message (when the connection opens)

Adds the fields `nodeKind`, `resources` and `subscriptions`:

```json
{
  "t": "hello",
  "agentId": "node-...",
  "label": "Alex-Desktop",
  "nodeKind": "contributor",
  "resources": {
    "capturedAt": "2026-12-24T09:00:00.000Z",
    "hostname": "alex-pc",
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

## 2. The `pong` message (resources **at most once a minute**)

The `ping` → `pong` liveness check still runs every 20 s, but **`resources` and disk usage (`du -sk` of `/data` + `/workspace`) are measured and sent at most once a minute** (`intervalSec: 60`), to keep the overhead minimal:

```json
{
  "t": "pong",
  "sourceAt": 1766566800000,
  "resources": { "...same shape as /api/resources..." },
  "subscriptions": [
    { "id": "claude", "installed": true, "signedIn": true }
  ]
}
```

## 3. What Remote Unlimited can do with this data

1. **Machines / Nodes view**: shows each node's CPU cores, RAM (used / free / unlimited), load and free disk space.
2. **Scheduling**: sends heavy RAM/CPU work to the node with the most free memory and the lowest load.
3. **Subscription-based routing**: a node with no AI subscription (`signedIn: false`) still takes any compute work (tests, builds, indexing, data processing). AI turns go only to nodes signed in to the subscription they need.
4. **The owner's own protection**: they can set a soft cap (`configuredCapPercent` / `configuredCapMb`) on the admin page or a hard Docker limit (`cpus`, `mem_limit`).

## 4. Compatibility

- Backwards compatible: old agents send no `resources`/`subscriptions` fields, so the relay treats missing values as `null`.
- The same structure is already served by this repository's local API: `GET http://localhost:4190/api/resources`.
