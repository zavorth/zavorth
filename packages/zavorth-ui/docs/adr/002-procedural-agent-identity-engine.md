# ADR 002: Procedural Agent Identity Engine

## Title
Adopt a deterministic, name-seeded procedural identity engine as the single source of truth for agent faces, living in `@zavorth/ui` as framework-free domain code.

## Context and Problem
The Bots surface had four different avatar components (`AgentOrb`, `BloubAvatar`, `BotAvatar`, `BotFace`), each with its own geometry, its own palette, and its own notion of what an agent looks like. A bot looked different in the sidebar than in the studio, and in the forge than in a chat.

The product reference (`grok_bot_generator_studio.html`) defines a precise identity model: a name is hashed, the hash seeds a generator, and the generator yields a color, two silhouette archetypes, a blend between them, harmonic waves, a taper, two stretch factors and a spherical eye projection. The face is therefore a *continuous function of the name* — renaming an agent changes its face, which is exactly the behaviour expected while typing in the forge.

The requirements were:
- the identity engine must be faithful to the reference (same geometry, same colors, same eyes);
- the code must be original and proprietary (no copied source, no external brand names);
- the engine must not depend on React, the DOM, a clock, or any source of randomness outside the seeded generator;
- persisted data must not change (`name`, `shape`, `color` are already stored per bot).

## Alternatives Considered

### 1. Keep the four existing avatar components and normalize them
**Pros:** No new engine; small diff.
**Cons:** The four components have incompatible geometry models; normalizing them means rewriting all four anyway. The reference fidelity (64-ray polar spline, spherical eye projection) cannot be reached by tweaking existing components. Visual identity would still differ per surface.

### 2. Generate avatars at runtime as raster images (canvas / server-side)
**Pros:** Rich shading, filters.
**Cons:** Breaks determinism (canvas AA differences across platforms), breaks the "same name, same face" promise, adds a binary asset pipeline, breaks SSR-less tests, and cannot be embedded as inline SVG in a list of 100 rows without 100 canvas contexts.

### 3. Deterministic procedural engine in pure TypeScript, rendered as inline SVG — **SELECTED**
**Pros:**
- Byte-identical output across platforms (pure float math, no rasterizer).
- The face is a pure function of the name → testable without a renderer.
- Inline SVG scales to any size, animates with CSS, themes with tokens.
- Persistence unchanged: the store keeps only `name`, `shape`, `color`.
- Reversible: the engine is a module, not a framework decision.

**Cons:** More code than a static sprite sheet; the geometry must be maintained by hand.

## Decision
Adopt a **pure domain module** `packages/zavorth-ui/src/features/bots/avatarIdentity.ts` that owns the identity model, separated by concern:

| Module | Responsibility | Depends on |
|---|---|---|
| `avatarIdentity.ts` | Identity synthesis, geometry, projection, palette, archetype vocabulary | nothing (pure TypeScript) |
| `ProceduralAvatar.tsx` | Renders an identity as inline SVG, owns pointer gaze and motion levels | `avatarIdentity.ts`, React |
| `AvatarForge.tsx` | Composes the identity editor (stage, name, color, silhouette) | `avatarIdentity.ts`, `ProceduralAvatar.tsx` |

Rules:
1. **One decision, one place.** The identity is derived, never stored twice. The persisted `shape` field holds the *primary* archetype; the secondary archetype and the blend are re-derived from the name. An explicit `shape` means `secondaryShape = primary`, `shapeBlend = 0`, `harmonicAmp = 0.35` — a pinned silhouette is a flat archetype, not a blend.
2. **No clock, no ambient randomness.** The seed is `FNV-1a(name)`; the generator is `mulberry32`. The same name always produces the same face.
3. **The engine never renders.** SVG string production (`buildAvatarSvg`) lives in the domain module as a pure function so it can be diffed and tested; the React component only binds it to the DOM and adds motion.
4. **Controlled component.** `AvatarForge` receives `color` / `shape` as `undefined` when the identity is derived from the name, and an explicit value when the user pinned it. It owns no shadow copy of the identity.
5. **A nameless agent wears the canonical coordinator face.** An absent seed must not produce an arbitrary face; the coordinator is the product's reference identity.

## Consequences

### Positive
- One face per agent, identical in the sidebar, the studio, the forge and the chat.
- The forge is honest: the preview *is* the identity, not an approximation.
- Fidelity to the reference is objectively verifiable (see "Verification").
- Swapping the renderer (SVG → canvas, SVG → WebGL) touches one component, not the domain.

### Negative
- The geometry is hand-maintained; a change to the reference model requires mirroring it in `avatarIdentity.ts`.
- `avatarIdentity.ts` is a large file (~600 lines) that encodes one cohesive model; splitting it would scatter a single decision across modules.

## Verification
The engine was compared against the reference implementation side by side in a browser (reference served on `:8899`, ours loaded from the Vite dev server) over eight names — `Atlas`, `Pulse`, `Forge`, `Scout`, `Sentinel Guard`, `Swarm Orchestrator`, `Astra Fluxo`, `Vetor Sinal`. For every name the two engines produced the same FNV fingerprint, the same color, the same archetype pair and blend, the same harmonic parameters, the same stretch factors, the same gaze angles, the same eye rectangles and a byte-identical 64-ray body path.

## Reversal Cost
**Low.** The engine is one module with a small public surface (`synthesizeAvatarDna`, `buildBodyPath`, `projectEyes`, `buildAvatarSvg`, `resolveAvatarShape`, `proposeAvatarName`). Replacing it with a different identity source (an LLM-backed descriptor, a server-rendered sprite) means reimplementing that surface and changing the three consumers. Persisted data does not have to migrate: the store already only holds `name`, `shape`, `color`.

## Date and Author
2026-11-12 — Zavorth Engineering
