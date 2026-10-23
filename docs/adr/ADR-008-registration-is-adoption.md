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
- The registry keeps no static channel seed. There is no channel default that
  could silently stand in for a channel that failed to declare itself: a
  channel without an adopted profile resolves to the neutral fallback profile
  (`plain`), which renders text only.
- Sandboxes that render channel surfaces must load the channel plugins first
  (the same composition root as the runtime). The capability-awareness CLI now
  does this explicitly instead of relying on a seed.

**Channel profiles have one source: the plugin**

`BUILTIN_CHANNEL_SPECS` was removed. The registry seeds only surface targets
(`cli, web, desktop, plain, api, chat, mobile, system`); every channel profile
comes from its plugin's declaration:

1. Each plugin owns its data in `plugins/<id>/surfaceDeclaration.ts` (pure
   data, no transport imports). `registerChannelGateway.ts` passes it as
   `surface: <ID>_SURFACE`.
2. `registerChannelPlugin` hands the plugin to
   `ChannelCapabilityAdoptionService`, which maps the declaration through
   `toSurfaceProfileRegistration()` — the single mapping function — and
   registers the profile. There is no second mapping to drift.
3. `SurfaceProfileRegistry` keeps a durable `surfaceDeclarations` map. A
   declaration is replayed after `resetSurfaceProfileRegistryForTests()`, so a
   reset clears the profile cache without losing channel truth. `SurfaceProfiles.ts`
   no longer snapshots channel profiles at import time; only surface targets
   are snapshotted.
4. The channel vocabulary lives in `SURFACE_CHANNEL_IDS` (mirror of the
   `SurfaceChannelId` union) in the surface contract, so trimming the seed
   cannot shrink which channel ids are valid.
5. Every capability consumer reads the adopted profiles — there is no parallel
   hand-curated channel table left in the capability path. The checkpoint-7
   awareness gate resolves each gate channel's adopted surface profile and
   projects it through `surfaceProfileToLegacySupport` (fail-closed when a
   channel has no adopted profile; the required-7 set is gate scope, not
   capability data). The support bridge derives facts from declared
   affordances, so a channel that declares a capability claims it everywhere
   at once.

Tests that need channel profiles do not boot gateways: `tests/setup/
channelSurfaceDeclarations.ts` imports the same nine declaration modules and
registers them through the same `toSurfaceProfileRegistration()` function. It
holds no fixture data; each declaration remains owned by its channel. The
harness costs ~10s for the surface suites instead of ~145s when it imported the
transport gateways.


## Reversal cost

Removing adoption is one constructor argument (`capabilityAdopter: null`) and
one method call in the registry; the store falls back to registered profiles
and then fails closed. Low.

## Date and author

2026-10-22 — implementation session (channel ecosystem unification, phase S3).
