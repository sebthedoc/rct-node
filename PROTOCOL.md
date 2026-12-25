# Resource & Subscription Telemetry Protocol

## 1. Check-in (every 30 s)

`POST /api/swarm/checkin` with `Authorization: Bearer <node secret>`:

```json
{ "nodeId": "swarm-<uuid>", "invite": "rcs_...", "start": "<uuid, new on every start>", "info": { "label": "Alex-Desktop", "hostname": "alex-pc", "platform": "linux 6.8.0", "arch": "x64", "resources": {}, "subscriptions": [] } }
```

`resources` has the shape of `GET http://localhost:4191/api/resources` (measured at most every 5 seconds, disk once a minute) and `subscriptions` lists `{ id, name, installed, signedIn }`. The answer is `{ "status": "pending" | "approved" | "rejected" }`. The invite matters the first time, and again after the owner has deleted the machine: started again with an open invite, it asks to join as a new request.

## 2. After approval

The node secret opens `GET /api/swarm/agent-bundle/version`, `GET /api/swarm/agent-bundle` and the agent WebSocket `/agent/ws` under the node's own id. The relay sends the node only `swarm.start` (`{ jobId, command, timeoutMs }`, 0 = no limit), `swarm.poll` (`{ jobs: [{ jobId, offset }] }` → new output and state), `swarm.cancel` and `swarm.forget`; the node refuses every other request. Jobs are detached and kept on the node's disk until the relay has read them.

## 3. What Remote Unlimited can do with this data

1. **Machines / Nodes view**: shows each node's CPU cores, RAM (used / free / unlimited), load and free disk space.
2. **Scheduling**: sends heavy RAM/CPU work to the node with the most free memory and the lowest load.
3. **Subscription-based routing**: a node with no AI subscription (`signedIn: false`) still takes any compute work (tests, builds, indexing, data processing). AI turns go only to nodes signed in to the subscription they need.
4. **The owner's own protection**: they can set a soft cap (`configuredCapPercent` / `configuredCapMb`) on the admin page or a hard Docker limit (`cpus`, `mem_limit`).

## What a node reports about its power

`resources.bench` is measured once per start by the local page: `single` and `total` (millions of mixed integer/float loop rounds per second, one core and all cores) and `gflops` (matrix multiplication with numpy). `resources.host` is there while the computer's owner runs the host command (README): processor and graphics names, cores in use and free memory and disk space (`diskFreeGb`, `diskTotalGb`: macOS and Windows, where the container sees only a virtual disk) of the computer around the container. It is posted to `http://127.0.0.1:4191/api/host-stats`, accepted from the same computer only, and dropped after 60 seconds without an update. With `RCT_STOP_WITH_WINDOW=1` the container also stops then: closing the window that sends the figures ends everything. Jobs do not use a GPU.

