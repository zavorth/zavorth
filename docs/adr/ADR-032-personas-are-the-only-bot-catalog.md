# ADR: Personas are the only bot catalog, and the desktop client owns its wire types

- Status: accepted
- Date: 2026-11-16
- Author: unification phase (branch `feature/unified-surfaces-core-ui`)

## Context

Two bot catalogs existed in the repository. The control socket served
`agents.list/create/update` from `GatewayBotRegistryService`, a private JSON
file (`data/runtime/gateway-bots.json`) invented by the gateway. The real
catalog is the persona registry: `~/.zavorth/bots/<id>/persona.json`, read by
the `bot_manage` tool, the channels and the BotForge. A bot created through
the desktop surface was invisible to the tools and to every other surface,
because the two catalogs never met.

While fixing that, a second problem surfaced: the desktop client package
(`packages/gateway-client-core`) imported its wire types from
`@zavorth/gateway-protocol`. A parallel workstream promoted the cockpit's
`gateway-client` and `gateway-protocol` to root `packages/` (commit
`9994b516b`), replacing that package's source with the cockpit's protocol:
typebox schemas shaped for the cockpit backend. The desktop's contract file
was deleted in that promotion, and the survivor `AgentSummary` (typebox
`Static`) has no `role`, no `isolationMode` and no `modelProfile` — it cannot
express a persona, nor the host's session/group/approval shapes the desktop
already speaks. The two packages are two different backends' contracts that
happen to share a name.

## Alternatives considered

1. **Keep the gateway's JSON catalog and sync it with the personas.**
   Rejected: two sources of truth drift by construction; the sync is the
   permanent bug farm the unification exists to remove.
2. **Migrate `gateway-client-core` onto the cockpit's typebox schemas.**
   Rejected: those schemas describe the cockpit backend, not this host. The
   shapes differ (no persona `role`/`isolationMode`; different session, group
   and approval records), and the desktop would need runtime validators for a
   contract its server does not speak.
3. **Restore the desktop's wire types inside the cockpit protocol package.**
   Rejected: one package would then hold two backends' contracts under one
   name — the next consumer cannot tell which backend a type belongs to.
4. **Personas as the single catalog, wire types rehomed with their client.**
   Chosen.

## Decision

1. `agents.list/create/update` are served by `GatewayAgentDirectoryService`,
   which maps the `PersonaRegistryService` onto the wire. `AgentSummary` now
   carries the real persona record: `id`, `name`, `role`, `modelProfile`,
   `isolationMode`, `createdAt`, `updatedAt`. `GatewayBotRegistryService`, its
   test and `data/runtime/gateway-bots.json` are deleted — no successor keeps
   a private copy.
2. The desktop client's wire contract lives at
   `packages/gateway-client-core/src/protocol.ts`, owned by the package that
   speaks it. It is **types only** (no runtime, no zod): the 16 zod schemas in
   the old file had zero consumers, and a renderer bundle pays nothing for
   dead validators. `client.ts` and `transport.ts` import it by relative path;
   the desktop's `RendererGatewayClient` imports the param types from
   `@zavorth/gateway-client-core` (re-exported by its barrel), and the
   desktop `tsconfig.json` gains the `@zavorth/gateway-client-core` path
   (`tsconfig.electron.json` and the Vite alias already had it).
3. `mapAgentToBot` reads the persona truth: `role` is the persona role,
   `modelProfile` is the model preference, `isolationMode` passes through the
   persona's union. Personas carry no composition class, so every real
   persona renders as `specialist` in the sidebar — the old
   `mapComposition` guess over a field that does not exist is gone.
4. `@zavorth/gateway-protocol` remains the cockpit's package. The desktop no
   longer imports it. Two contracts, two homes, no shared name confusion.

## Consequences

- Positive: one catalog for every surface (desktop, CLI, Telegram, future);
  bots created anywhere are the same bots; the desktop renderer bundle loses
  the zod dependency; the desktop typechecks (renderer + electron) pass with
  the relocated contract, and the new service passes 6/6 against the real
  persona registry.
- Negative / honest limitations:
  - The desktop's bot-creator view still writes a local `BotSummary` through
    `SessionBus.saveBot` — creation through that view does not create a
    persona on the host yet. The bots list shown is real; the create flow is
    not. Fixing it is the surface-unification phase, not this one.
  - Personas carry no `composition` class; sidebar visuals for personas are
    uniform (`specialist`) until the persona contract grows a real field.
  - The persona registry seeds `executor`/`researcher`/`architect` on first
    initialize, so a fresh `agents.list` is never empty — defaults, not data.
  - Three sibling suites in `tests/domain/gateway/application` fail at
    `jest.mock` resolution with paths that disagree with their own imports
    (`../../src` vs `../../../../src`); that breakage exists on `HEAD` and is
    unrelated to this decision.
- Reversal cost: low. `protocol.ts` is one self-contained file; reverting
  means pointing the two imports back at a package that does not export these
  names, so the honest reversal is "move the file again", not "unwind logic".
