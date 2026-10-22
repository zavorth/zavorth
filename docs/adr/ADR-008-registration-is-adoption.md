# ADR-008: Registration is adoption — every channel plugin is born fed

- Status: Accepted (implemented in `315c35e52`)
- Date: 2026-10-22
- Scope: channel capability evidence (`ChannelCapabilityEvidenceStore`),
  plugin registration (`ChannelPluginRegistry`), surface profile resolution
  (`SurfaceProfileRegistry`), approval presentation (`SurfaceCapabilityGate`)

## Context

The capability evidence store already supported three sources — `declared`,
`probed`, `observed` — with precedence and drift detection. What it did not
have was a declared source that came from the channel itself. Its declared
baseline was read from a static per-channel profile table inside the surface
domain, and only some senders registered a live probe. In practice:

- a new channel had to be wired into the store by hand;
- the store's declared truth could disagree with the plugin's own manifest;
- the table was a second, silent source of truth for capabilities.

The requirement is the opposite: creating a channel must not require a
"connect the capability store" step. Registering the channel's plugin must be
enough, for any channel, in any order, without a per-channel branch.

## Alternatives considered

1. **Per-channel registration calls.** Each transport calls
   `recordEvidence`/`registerCapabilityProbe` for its own affordances.
   Rejected: it is exactly the manual connection step we are removing, and it
   scales by editing N files per new capability.
2. **Project the manifest capability flags onto affordances in the core.**
   Rejected: the eight honest flags (`interactiveApprovals`,
   `mediaAttachments`, …) are deliberately coarse. Projecting them onto
   thirty affordances is a guess, would overclaim, and is a heuristic in
   disguise.
3. **Adopt the plugin's own surface declaration at registration.** Chosen: the
   declaration lives with the transport that owns the knowledge, and the core
   derives the complete declared set from it.
4. **Keep the static table and layer adoption on top.** Rejected as the end
   state: two sources of declared truth diverge silently.

## Decision

**Registration is adoption.** `ChannelPluginRegistry.registerChannelPlugin`
hands every successfully registered plugin to
`ChannelCapabilityAdoptionService`, which:

1. derives the channel's surface profile:
   - if the plugin declares `surface` (preset, affordances, limits,
     render target, native mode, metadata), that declaration is registered and
     used;
   - otherwise the profile already registered for the channel id is adopted.
2. records **every** `SURFACE_AFFORDANCE_IDS` entry as `declared` evidence
   (both available and unavailable), chat-wide, with the declaring profile in
   the reason;
3. registers the plugin's optional `capabilityProbe` and runs it **once at
   load**, best-effort, so `probed` evidence exists before the first message.

The store resolves declared truth in this order:

1. adopted declared evidence rows;
2. the surface profile registered by the channel plugin or surface owner;
3. fail closed — `available: false`, `confidence: 0`, reason
   `no channel plugin or surface owner declared this affordance`.

`findSurfaceProfileForChannel` is a no-fallback lookup: an unknown id stays
unknown (it previously coerced to the builtin `plain` profile). The approval
presentation gate interprets "nothing declared at all" as the universal
baseline — numbered text — so an approval prompt is never silently swallowed,
while no extra affordance is ever claimed.

Failure policy: adoption is fail-soft. A rejected surface declaration becomes
a receipt warning and the channel keeps the profile it already resolves to; a
failing probe is logged with context and writes nothing. A registration is
never stranded by storage.

## Consequences

**Positive**

- A new channel is born fed by declaring its plugin. No wiring step, no
  per-channel branch, no ordering requirement beyond registration.
- Declared truth and the transport's own knowledge live in one place (the
  plugin).
- Drift detection compares observed/probed readings against the adopted
  declaration, which is the same declaration used for rendering.
- Isolation is explicit: `capabilityAdopter: null` disables adoption for
  registry unit tests; everything else adopts.

**Negative / limits**

- Every registration writes one row per affordance (30 rows per channel). The
  store uses SQLite and a prepared statement; this is cheap at channel count
  (tens), not designed for thousands of channels per process.
- Probes run at load, before the channel has been used. A probe that needs a
  live, warm client cannot report anything at that moment; plugins that cannot
  introspect must declare no probe and accept declared-only evidence.
- The rendering seed `BUILTIN_CHANNEL_SPECS` still exists (see below). The
  *capability store* no longer reads it, but it remains the default profile
  source for un-bootstrapped contexts.

**Remaining static source (honest limitation)**

`SurfaceProfileRegistry` still seeds channel rendering profiles from
`BUILTIN_CHANNEL_SPECS`. Removing it is not a data move: several modules
snapshot those profiles at import time (`SurfaceProfiles.ts` and its
consumers), so deleting the seed breaks module loading for roughly eighty test
suites and for any context that imports the surface layer before the channel
plugins. The plugin now carries its own declaration (the contract supports
it), but the seed removal requires, in order:

1. a durable declaration map in the surface registry (declarations survive
   `resetSurfaceProfileRegistryForTests`, profiles are derived cache);
2. lazy profile access in every module-level consumer, replacing
   import-time snapshots;
3. importing the channel plugin composition once in the test bootstrap so the
   declarations exist before consumers resolve.

Until then, the seed is a rendering default, not a capability feed: adoption
writes the declared evidence, and the store prefers it.

## Reversal cost

Removing adoption is one constructor argument (`capabilityAdopter: null`) and
one method call in the registry; the store falls back to registered profiles
and then fails closed. Low.

## Date and author

2026-10-22 — implementation session (channel ecosystem unification, phase S3).
