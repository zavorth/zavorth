# Adding a channel

The runtime treats every channel as "just another channel". The operator web,
the decision spine, the task dispatcher and the operations stack are neutral
and composed once during bootstrap. A channel ships an adapter, a descriptor
and presenters — it never edits the core boot path.

## Recipe

1. **Gateway adapter** — `src/gateways/channels/<id>/`
   Implement the platform contract: message ingress, broadcast delivery and a
   lifecycle (`start` + a runtime probe). Use `telegram` as the full reference
   or `email` as the minimal one.

2. **Descriptor** — `src/gateways/channels/registerBuiltinChannels.ts`
   Declare the channel once: feature flags (`supportsMessageEditing`,
   `supportsDrafts`, ...), boot policy and default runtime profiles. Capability
   manifests derive from descriptors automatically in
   `src/services/capability-lifecycle/CapabilityLifecycleManifests.ts` —
   never hand-write a manifest or a parallel flag table.

3. **Presenters** — controllers, keyboards and renderers for the channel UX.
   Consume the ready surface from the container (`ServiceRegistry` +
   `ServiceTokens`); never construct neutral services yourself. Resolve with a
   local construction fallback so standalone tests keep working — the pattern
   lives in `src/bootstrap/operatorSurfaceFactories.ts` and the telegram
   bot-gateway bootstraps.

4. **Wiring** — `src/bootstrap/bootstrapChannelGateways.ts`
   Register the gateway in `composeChannelBootWiring` with its `start` and
   `probeRuntime` entries. The generic loop owns lifecycle, probes and
   `capability:state` bus events.

## Decision spine and chat runtime

- Compose the decision spine through
  `composeSurfaceDecisionSpine` (`src/services/approvals/SurfaceDecisionSpineComposer.ts`)
  with your channel's access gate and decision ports. The first registration
  wins the `OperatorSurfaceDecisionSpine` container token.
- The shared chat runtime is attached to the neutral web by
  `composeSurfaceRuntime` (`src/bootstrap/bootstrapSurfaceComposition.ts`).
  A channel may keep a standalone fallback that only runs when the neutral
  web token is absent.

## Invariants (enforced by gates)

- No builtin channel is `externallyManaged`; every channel boots through the
  generic loop — see `runtimeCapabilityConsistency.test.ts`.
- The operator surface sources import no gateway and no platform SDK.
- Neutral code carries no vendor literals: platform policy data is injected
  by the channel (see `TaskSurfaceSecurityService`); the ratchet ceiling only
  goes down.
- Manifests, display data and boot policies derive from descriptors only.

## Review checklist

- [ ] descriptor added; derived manifest shows in the Atlas
- [ ] gateway registered once in `composeChannelBootWiring`
- [ ] presenters resolve tokens with a local fallback
- [ ] vendor literals only under `src/gateways/channels/<id>`
- [ ] gates green: `ddd-boundary-check`, `agnostic-ratchet`,
      `runtimeCapabilityConsistency.test.ts`
