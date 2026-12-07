---
name: remote-machines
description: Manage remote machines, VPS nodes, SSH tunnels, remote command execution, and cloud sandbox workers directly from chat. Use whenever the user asks to inspect connected nodes, run commands on a remote VPS/server, open an SSH tunnel, or start/manage a cloud worker.
---

# Remote Machines, VPS & Cloud Workers

Use Zavorth's real registered remote infrastructure tools to operate across local machines, remote VPS servers, SSH tunnels, and cloud sandboxes without requiring the user to navigate complex technical screens.

## Real Available Tools
- **`nodes`** (`NodeMeshTool`): Discover, inspect, approve, and coordinate connected mesh nodes (desktops, VPS hosts, and companion machines).
- **`remote_shell`** (`RemoteShellTool`): Execute validated shell commands on a configured remote machine or VPS over SSH.
- **`zavorth_ssh_tunnel`** (`ZavorthSshTunnelTool`): Open, inspect, or close secure SSH port-forwarding tunnels to remote hosts.
- **`zavorth_sandbox_cloud`** (`ZavorthSandboxCloudTool`): Provision, execute workloads in, and inspect isolated cloud sandbox workers.

## Operating Guidelines
1. Always inspect available nodes with `nodes` before guessing host identifiers.
2. Confirm destructive or state-changing remote commands clearly and report exact exit codes, hostnames, and stdout/stderr summaries.
3. For persistent machine registration or gateway switching, remind the user they can also inspect or add endpoints visually under **Settings -> Connections -> Machines & Nodes**.
4. Never fabricate remote host status, latency, or command output; rely strictly on live tool results.
