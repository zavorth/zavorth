# ADR U2: Sparks Absorb Personas — Sandbox Wiring & Network Segmentation

**Status:** Accepted  
**Date:** 2026-10-28  
**Author:** Zavorth Architecture Team

## Context

The Spark system (`SparkIsolationMode = 'direct' | 'docker' | 'temp-worktree' | 'wsl' | 'desktop'`) defines how a spark's execution environment is isolated. The Swarm Plane workers (spawned via `ZavorthDelegateTool` → `SwarmScalePlaneService`) must execute within the sandbox runtime corresponding to the spark's `isolationMode`.

Currently, sparks are invoked via `/spark run <id> <task>` or `@<spark_id> <task>` but the `isolationMode` is ignored — execution happens in the host process without sandboxing.

## Decision

### 1. SparkIsolationMode → SandboxSecurityLevel Mapping

| SparkIsolationMode | SandboxSecurityLevel | ISandboxRuntime Implementation | Network Default |
|---|---|---|---|
| `direct` | `local-jail` | LocalJailSandboxRuntime (chroot-like, dev only) | `none` |
| `docker` | `container` | DockerSandboxRuntime (+ gVisor) | `bridge` (configurable) |
| `wsl` | `container` | DockerSandboxRuntime (WSL bridge) | `bridge` (WSL) |
| `temp-worktree` | `container` | DockerSandboxRuntime (temp worktree volume) | `bridge` |
| `desktop` | `container` | DesktopSandboxRuntime (Electron UtilityProcess + Xvfb + VNC) | `bridge` (host port publish) |

### 2. Network Segmentation Strategy (`--network`)

| Mode | Description | Use Case |
|---|---|---|
| `none` | No network access (loopback only) | Maximum isolation, air-gapped tasks |
| `bridge` | Docker bridge network, NAT to host | Default for `docker`/`wsl`/`temp-worktree` |
| `host` | Host network namespace | Host tools, legacy compatibility |
| `vnc` | VNC port published to host (loopback only) | `desktop` mode VNC access |

**Default per mode:**
- `direct` → `none`
- `docker`/`wsl`/`temp-worktree` → `bridge`
- `desktop` → `vnc` (VNC port published to loopback)

**Override:** Per-spark `networkMode` in `SparkDefinition` (optional, overrides default).

### 3. Desktop `openDesktop()` Integration

The Bot Screen (BotScreenPane) connects to the DesktopSandboxRuntime's `openDesktop()` which:
1. Creates/reuses a Docker container with Xvfb + VNC server
2. Returns a `DesktopSessionHandle` with `vncUrl`, `display`, `ttlMs`
3. The Bot Screen renders frames via VNC and forwards input events

## Consequences

### Positive
- **Complete isolation hierarchy**: `direct` < `container` < `microvm` < `wasm`
- **Network policy as code**: `--network` per spark, auditable in spark definition
- **Desktop parity**: Bot Screen = VNC client to `DesktopSandboxRuntime.openDesktop()`
- **No host leakage**: `direct` = no network, `container` = bridge by default, `desktop` = VNC only

### Negative
- `desktop` mode requires Docker + Xvfb + VNC server image (`selenium/standalone-chrome` default)
- `desktop` network mode `vnc` publishes port to loopback — operators must understand this is local-only
- `wsl` mode requires WSL2 + Docker Desktop on Windows

## Implementation Plan

### Phase 1: Spark → Sandbox Wiring (Core)
1. **SparkRuntimeResolver** — resolves `SparkDefinition.isolationMode` → `ISandboxRuntime`
2. **SandboxExecutor** — wraps `ISandboxRuntime.execute()` + `serve()` + `openDesktop()` with governance
3. **SparkCommandDescriptor** — `run` action uses `SparkExecutor` instead of returning message

### Phase 2: Desktop Integration (Bot Screen)
1. Wire `BotScreenPane` → `DesktopSandboxRuntime.openDesktop()`
2. VNC frame streaming + input forwarding
3. Desktop session TTL management

### Phase 3: Network Segmentation ADR
1. Document `--network` modes per isolation mode
2. Implement `networkMode` in `SparkDefinition` (optional override)
3. Validate `--network` compatibility per `isolationMode`

## Conformance

- **No host leakage**: `direct` = no network, `container` = bridge by default, `desktop` = VNC only
- **Fail-closed**: Unknown `isolationMode` → fails closed, never falls back to less isolation
- **Audit trail**: Every spark execution logs `isolationMode`, `networkMode`, `sandboxRuntime`

## References

- `ISandboxRuntime` — `src/domain/governance/infrastructure/sandbox/ISandboxRuntime.ts`
- `DesktopSandboxRuntime` — `src/domain/governance/infrastructure/sandbox/DesktopSandboxRuntime.ts`
- `SparkContracts` — `src/domain/ecosystem/sparks/contracts/SparkContracts.ts`
- `SparkCommandDescriptor` — `src/domain/execution/infrastructure/commands/builtin/SparkCommandDescriptor.ts`
- `BotScreenPane` — `src/app/bot-screen/BotScreenPane.tsx`
- `DesktopSandboxRuntime` — `src/domain/governance/infrastructure/sandbox/DesktopSandboxRuntime.ts`