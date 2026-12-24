# Resource & Subscription Telemetry Protocol

## 1. Check-in (every 30 s)

`POST /api/swarm/checkin` with `Authorization: Bearer <node secret>`:

```json
{ "nodeId": "swarm-<uuid>", "invite": "rcs_...", "info": { "label": "Alex-Desktop", "hostname": "alex-pc", "platform": "linux 6.8.0", "arch": "x64", "resources": {}, "subscriptions": [] } }
```

`resources` has the shape of `GET http://localhost:4190/api/resources` (measured at most once a minute) and `subscriptions` lists `{ id, name, installed, signedIn }`. The answer is `{ "status": "pending" | "approved" | "rejected" }`. The invite matters only the first time.

## 2. After approval

The node secret opens `GET /api/swarm/agent-bundle/version`, `GET /api/swarm/agent-bundle` and the agent WebSocket `/agent/ws` under the node's own id. The relay sends the node only `swarm.start` (`{ jobId, command, timeoutMs }`, 0 = no limit), `swarm.poll` (`{ jobs: [{ jobId, offset }] }` → new output and state), `swarm.cancel` and `swarm.forget`; the node refuses every other request. Jobs are detached and kept on the node's disk until the relay has read them.

## 3. What Remote Unlimited can do with this data

1. **Machines / Nodes view**: shows each node's CPU cores, RAM (used / free / unlimited), load and free disk space.
2. **Scheduling**: sends heavy RAM/CPU work to the node with the most free memory and the lowest load.
3. **Subscription-based routing**: a node with no AI subscription (`signedIn: false`) still takes any compute work (tests, builds, indexing, data processing). AI turns go only to nodes signed in to the subscription they need.
4. **The owner's own protection**: they can set a soft cap (`configuredCapPercent` / `configuredCapMb`) on the admin page or a hard Docker limit (`cpus`, `mem_limit`).
