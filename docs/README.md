# Zavorth Documentation

This is the public documentation set for Zavorth. It should help users install,
understand, operate and integrate the agent.

## Start Here

| Doc | Use it for |
| --- | --- |
| [Overview](/docs/overview.md) | Product and runtime summary |
| [Quickstart](/docs/quickstart.md) | First local setup |
| [Daily Use Trail](/docs/daily-use-trail.md) | The simplest setup and daily work path |
| [Zavorth Control](/docs/web-zavorthControl.md) | Using `/control` |
| [CLI](/docs/zavorth-cli.md) | Terminal operation and JSON output |
| [Product Certification](/docs/product-certification.md) | Daily product readiness and clean install confidence |
| [Product Fabric](/docs/product-fabric.md) | First-run trail, public commands, hermetic fabric certification |
| [Capability Fabric](/docs/capability-fabric.md) | Absorb skills/plugins/MCP on demand |
| [Reach Fabric](/docs/reach-fabric.md) | Honest channel tiers + nodes |
| [Power Fabric](/docs/power-fabric.md) | Elastic backends, trusted mode, learning promote |
| [Troubleshooting](/docs/troubleshooting.md) | Fixing common runtime issues |

## Core Concepts

| Doc | Use it for |
| --- | --- |
| [Architecture](/docs/architecture.md) | Runtime shape and major planes |
| [Capabilities](/docs/capabilities.md) | How to find, preview and approve usable capabilities |
| [Effect Boundary](/docs/effect-boundary.md) | LLM freedom with governed real effects |
| [Security](/docs/security.md) | Policy, approvals, egress and receipts |
| [Provider Mesh](/docs/provider-mesh.md) | Provider selection and live readiness |
| [Channel Mesh](/docs/channel-mesh.md) | Multi-channel status, setup and connection playbooks |
| [Memory](/docs/mnemos-memory-os.md) | Local memory and recall |
| [Mnemos Dream Cycle](/docs/mnemos-dream-cycle.md) | Consolidate memory into reviewable candidate stores |

## Advanced / internal architecture

Power-user and maintainer docs. Useful for deep runtime work; not required for first-run or daily operation.

| Doc | Use it for |
| --- | --- |
| [Native Evolution, Runtime Profiles and MCP Intake](/docs/native-evolution-runtime-mcp.md) | Daily capability flow, governed prompt candidates, lightweight runtime playbooks and MCP review |
| [Native Autonomy Spine](/docs/native-autonomy-spine.md) | Turn-end learning, Skill Forge, live channel proof, backend proof and review center |
| [Dynamic Mission Harness](/docs/dynamic-mission-harness.md) | Preview, approve and materialize deep multi-worker missions |
| `UniversalIntentEvaluationHarness` (C10) | Prove that natural-language requests cannot bypass security, and that every blocked path still returns a safe next step |

## Product Readiness

- Zavorth checks the active runtime inventory before publishing readiness. Provider and channel routes only become live when this installation has the required credentials, allowlists and proof receipts.
- Intent model3 - Live Consistency Certification tracks modules tracked, providers, channels and signed exclusions. No live external IO is performed by certification itself; production-live claims require an operator receipt ledger.

## Satellite And Device Live Plane

- Intent model1 closes the satellite and device live plane: a paired phone (browser phone proof or the mobile companion) claims a pairing and then heartbeats over the node mesh.
- Device controls are explicit capabilities — `camera.capture`, `location.read`, `notifications.send`, `device.confirm` and `haptics.vibrate` — and every invoke produces a receipt. Sensitive invokes stay blocked unless the allowlist approves them.
- The offline queue holds device work while the phone is away and drains on the next heartbeat. Bonjour discovery and native-only APIs are reported explicitly instead of being faked.
- Readiness moves to `staging-live` only after the closure markers pass; run `npm run qa:web-remote-device-live-plane` to check them.

## Integrations

| Doc | Use it for |
| --- | --- |
| [Telegram](/docs/telegram.md) | Telegram-specific operation |
| [Gateway Control API](/docs/gateway-control-api.md) | Control-plane HTTP surface |
| [REST v1](/docs/protocol/rest-v1.md) | Public REST contract |
| [Runtime API v1](/docs/protocol/runtime-api-v1.md) | GUI/API runtime contract |
| [ACP Server](/docs/acp-server.md) | IDE integration (VS Code, Zed, JetBrains) |

## Module SDK Export Closure (Worker 4)

The `zavorth-native-sdk` surface provides stable, contract-first entrypoints through `./sdk`, `./sdk/module`, `./sdk/contracts`, `./sdk/plugin-os`, `./sdk/capabilities`, `./sdk/runtime/codex`, `./sdk/runtime/openshell` and `./sdk/version`. It does not provide an import path shim for another product's internal source layout. Worker 4 covers Module SDK Export Closure; Worker 5 - provider/channel live smoke proof remains a separate runtime acceptance step.

Run `npm run module-sdk-export:check --silent` to verify the source barrels, package exports and closure contract.

## Configuration & Customization

| Doc | Use it for |
| --- | --- |
| [Internationalization](/docs/i18n.md) | Multi-language support (en-US, pt-BR) |
| [Instance Profiles](/docs/instance-profiles.md) | Multiple isolated runtime instances |
| [Tools Reference](/docs/tools-reference.md) | Complete list of 88+ built-in tools |
| [Provider Mesh](/docs/provider-mesh.md) | Provider selection and live readiness |
| [Channel Mesh](/docs/channel-mesh.md) | Multi-channel status and setup |

## Documentation Rules

- Public docs describe real current behavior.
- Temporary plans and private audits do not belong here.
- Commands in docs should be user-facing commands or stable maintainer commands.

## Architecture (routing)

- [product/agent-tool-routing.md](./product/agent-tool-routing.md) — free text vs slash/tools
- [product/surface-agent-contracts.md](./product/surface-agent-contracts.md) — surface contracts
- [product/telegram-agent-first.md](./product/telegram-agent-first.md) — Telegram free-text path
