# ADR-025 — Thea + Swarm + Channels (Phase 8)

**Status:** Accepted (Phase 8). **Branch:** `feat/personas-unified`.

## Decision

Personas join Thea, the swarm, and the channels without a new orchestrator.

- **Central isolation:** the Forge wizard and the canonical domain now track
  the Sparks taxonomy (`SPARK_ISOLATION_TO_SECURITY_LEVEL`). `microvm`
  covers Firecracker; `wasm` is the eighth canonical mode. No mode is
  invented locally; unknown modes still fail closed.
- **Thea:** `TheaService` reads `personas.roster` and delegates through
  `personas.invokePersona`, so the completion lands in the persona home.
  RPCs `personas.theaRoster` / `personas.theaDelegate` reuse the one wire.
- **Swarm:** `SwarmPersonaAdapter` maps personas to swarm peers
  (`AgentPeerDescriptor`, role `swarm-bot`) and invokes through the same
  canonical path. RPC `personas.swarmWorker`.
- **Channels:** `/circle` in `SharedSurfaceBotCommandPack` creates, lists,
  and deliberates circles from Telegram/Discord/Slack through the same
  `PersonaService`. `@everyone` already routes through the deliberation
  address resolver.
- **Out of scope:** voice TTS stays an item (contract only), relay
  cross-machine stays out of v1.
