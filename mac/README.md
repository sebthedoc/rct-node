# macOS without Docker

Runs the same image with Apple's own [`container`](https://github.com/apple/container) tool. Every container gets a small virtual machine of its own, so there is no Docker Desktop and no memory setting to raise: the command gives it every core and up to three quarters of the memory, taken only as it is used (and given back when the container stops).

Needs Apple silicon and macOS 26 or newer. On an older Mac use [`docker/`](../docker/).

**[The command, and what every part of it does](../README.md#macos)**

- **After restarting the computer**, paste the command again. The machine keeps its approval.
- Show the node's code: `container exec rct-node curl -s http://127.0.0.1:4191/api/status` (field `supervisor.code`). The page at http://localhost:4191 may not open: macOS can keep a published port from reaching the virtual machine until *Local Network* access is allowed.
- Pause and continue: on the node's page. Closing the window stops the node.
- Remove everything: `container rm -f rct-node; container volume rm rct-node-data rct-node-work`
