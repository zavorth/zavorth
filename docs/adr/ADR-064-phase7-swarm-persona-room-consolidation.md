# ADR-064: Swarm, persona and room engine consolidation (Phase 7)

- Status: Accepted
- Date: 2026-12-14
- Author: Phase 7 consolidation

## Context

A full inventory of every `*Swarm*.ts` (24), `*Persona*.ts` (33) and
`*Room*.ts` (12) file under `src/` mapped each engine's exports, non-test
importers, bootstrap wiring and ownership. The finding: the three
subsystems are mostly **layered by design**, with a small, provable set of
dead or duplicated code. "Delete half the files" would have removed live
features; "keep everything" would have left dead decoys.

## Decision

### 1. Removed (zero non-test consumers, verified by literal grep)

| Removed | Evidence |
|---|---|
| `domain/execution/agents/swarm/SelfHealingSwarmLoop.ts` + its test | Only the test imported it; no production caller. The live repair path is the governed tool loop (retries, loop breaker) and `zavorth_self_repair`. |
| `domain/personas/PersonaCapabilities.ts` + barrel export | `CapabilitySurface`/`effectiveTools`/`canUseTool` had no consumer in `src`, `apps` or `packages` (the cockpit's `PluginNodeCapabilitySurface` is a different symbol). |
| `RoomReplyPolicyEvaluator.evaluateRoomReplyPolicy` (+ its 2 test cases) | Tested but never called in production; the room anti-spam behavior it described was never wired. Live room decision layers are `GatewayRoomRoutingService` (deterministic), `GatewayRoomContentRoutingService` (LLM fallback for `auto`) and the permission-override evaluator, which stays. |

### 2. Consolidated

`contracts/swarm/AgentSwarmMeshContract.ts` was a pure re-export shim of
`domain/ecosystem/application/contracts/AgentSwarmMeshContract.ts`. The
three importers (A2A marketplace, mesh service, SLA supervisor) now import
the real contract; the shim is deleted. Baselines updated deliberately in
the same change: test-ratchet (removed test files/counts) and
public-surface (removed shim entry).

### 3. Kept as layers (not duplicates)

- **Swarm**: `SwarmScalePlaneService` is the single mission execution owner
  (ADR-U1) with its event contract, port/board/bus adapters and projector.
  `SwarmOrchestrator` (PTY ensemble sessions) with `SwarmExecutor` and
  `DynamicHierarchySwarmService` serve interactive multi-agent sessions;
  `AgentSwarmMeshService`/`SwarmSlaSupervisor` speak A2A; the static
  `DynamicSwarmPlanner` + `BackgroundSwarmManager` + `StackAwarePersonaEngine`
  + `SwarmTreeRenderer` chain is the documented CLI degradation path when no
  plane port resolves.
- **Personas**: `PersonaService` + disk store over `domain/personas` is the
  canonical catalog (ADR-032); the roster stack (`PersonaRegistryService`,
  `PersonaPipelineExecutor`, `EnsemblePersonaTaskRunner`, `LivingPersonaEntity`)
  serves channel automation; `LegacyPersonaAdapter` is the documented
  canonical<->legacy bridge (ADR-027); `AdaptivePersonaEngine` resolves intent
  for the context engine; `DynamicPersonaCompilerService` synthesizes.
- **Rooms**: gateway chat rooms (routing/content/policy/transcript/handoff/
  federation), surface artifact rooms (`RoomContract` -> Hocuspocus) and LAN
  share records (`RoomCollaborationService`) are three disjoint concepts that
  share a word, not an implementation.

## Consequences

- No behavior change: every removal had zero production consumers; the
  permissions evaluator, the A2A mesh and the room services keep their tests.
- The test ratchet and public-surface baselines were updated surgically, with
  this ADR as the review record; they keep guarding everything else.
- Remaining overlap is intentional layering. If a future phase collapses the
  PTY ensemble onto the scale plane (or the two persona pipelines onto one),
  that is a behavior refactor with its own ADR, not a dedup.
- Reversal cost: low for the removals (git revert restores tested code);
  medium for the shim (import paths only).
