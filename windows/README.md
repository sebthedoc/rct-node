# Windows without Docker

Runs the same image with `wslc`, the container tool that Microsoft ships in [Windows Subsystem for Linux](https://learn.microsoft.com/en-us/windows/wsl/wsl-container) (WSL 2.9.3 or newer). Containers run in a virtual machine; no Docker Desktop.

**[The command, and what every part of it does](../README.md#windows)**

If Windows needs a restart after installing, paste the command again. The settings file is [`%LOCALAPPDATA%\wslc\settings.yaml`](https://learn.microsoft.com/en-us/windows/wsl/wsl-container-settings).

- `wslc` has no read-only option, so unlike with Docker the container's own system is not read-only. The process is still unprivileged and cannot change it.
- **After restarting the computer**, paste the command again. The machine keeps its approval.
- The node's page: http://localhost:4191
- Pause and continue: on the node's page. Closing the window stops the node.
- Remove everything: `wslc rm -f rct-node; wslc volume rm rct-node-data rct-node-work`
