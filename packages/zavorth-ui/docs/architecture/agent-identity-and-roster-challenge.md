# Challenge Review — Procedural Identity, Bots Roster, and Agent-to-Agent Messaging

This document answers the twenty mandatory challenge questions for the Bots reorganization and the agent-to-agent messaging work. It is the written record required before the phase is considered complete.

Scope covered: the procedural identity engine (ADR 002), the roster/forge reorganization (ADR 003), and the `@`-mention plus bot-to-bot messaging path that follows them.

---

## A. Purpose and necessity

**1. What real problem does this solve?**
Three concrete problems, not a preference. (a) The same agent rendered with a different face on every surface, which destroyed the mental model that an agent *is* a specific being. (b) The Bots surface demanded a decision (filter, tab, card, button) before the user could talk to an agent, so the cost of the common action was the cost of the uncommon ones. (c) There was no way to address one agent from inside a conversation with another — the roster existed, but the conversation did not know about it.

**2. Am I accepting the requirement without questioning it? Is there a simpler solution?**
Two places were pushed back on and changed. The requirement "avatar from the reference HTML" was implemented as a *rewritten* engine rather than a copy: the reference defines the algorithm, the repository owns a proprietary implementation of it, and the geometry was verified equivalent rather than assumed equivalent. The requirement "one forge" was interpreted as one *identity* forge, not one modal: the desktop modal is a shell, because a modal is a desktop concern and the forge is a design-system concern. A simpler alternative to the compact row would have been a plain text list with no avatar, but the avatar is the product's core identity signal, so it stays.

**3. Is this complexity necessary now or premature?**
The complexity that remains is necessary: a seeded generator, one pure geometry module, one controlled component, one menu trigger per row. The complexity that was removed was premature: five filter pills over a role taxonomy that had no authoritative definition, three tabs over a surface with one job, a statistics strip nobody acted on. No abstraction was added "for the future" — the forge is controlled because the duplication it replaced was real, not because control is architecturally fashionable.

---

## B. Use cases, from the light to the extreme

**4. What is the simplest, lightest use case?**
One agent, one roster row, click, chat. The identity derives from the name in constant time; the row renders one inline SVG.

**5. What is the expected day-to-day use case?**
A roster of ten to thirty agents, searched by name, handle, role or tool; the user opens a chat with one of them; occasionally forks a new agent from the forge; occasionally addresses a second agent from inside a conversation with `@handle`.

**6. What is the most extreme case that takes this to the limit?**
Five hundred agents in the roster, all rendered at once, each with a 64-ray path and a 3D eye projection. The current implementation renders every row eagerly: 500 inline SVGs is roughly 500 × ~4 KB of path data and a real layout cost. This is a known limitation and is stated as such in section 18. The mitigation path is virtualization (render only visible rows) or a simplified silhouette at low zoom; it was deliberately not built before the roster actually reaches that size, because the current product ships nine agents and the earlier card design would have been *worse*, not better, at 500.

**7. What if the load is 10× or 100×?**
At 10× (90 agents) the roster is still comfortable; the search field becomes the primary navigation. At 100× (900 agents) the eager SVG rendering becomes the bottleneck and virtualization becomes mandatory. The identity engine itself does not degrade: every synthesis is O(1) with respect to roster size and the path is always 64 samples — the cost per agent is fixed, so the total is linear and predictable.

**8. What if a critical component is unavailable for 5 minutes / 5 hours / 5 days?**
The identity engine has no network dependency and no runtime dependency: if everything else fails, faces still render. The roster degrades with the store it reads (`botsStore`); an empty store renders the honest empty state rather than a spinner that never resolves. The forge degrades to "cannot save": the modal stays open, the identity stays editable, and the failure is surfaced instead of silently discarded.

**9. What if user input is malformed, empty, gigantic or malicious?**
The name input accepts any string; it is not HTML-injected anywhere (it is rendered as a React text node) and it is not interpolated into an SVG `d` attribute. An empty name is not an error: it resolves to the canonical coordinator face. A gigantic name is hashed, so the identity cost is constant, and the rendered text is truncated by CSS. The `@`-mention parser is designed to be bounded and to ignore malformed handles rather than to throw (see section 18 for what it does not cover).

**10. What if concurrent requests modify the same resource?**
The roster is read-only; the forge writes on an explicit save. Concurrent edits of the same agent are last-write-wins at the store level — the pre-existing `botsStore` semantics, not introduced here. The identity engine is pure, so a concurrent recomputation can never interleave. `@`-mentions are resolved against the roster at send time, so a roster that changes mid-typing cannot produce a torn handle.

---

## C. Coupling and component replacement

**11. Which layers depend on concrete systems?**
`avatarIdentity.ts` depends on nothing. `ProceduralAvatar.tsx` depends on React and the SVG DOM. `AvatarForge.tsx` depends on React, the i18n catalog and the design-system tokens. The desktop depends on `@zavorth/ui` and on `SessionBus`. The engine is the layer with no concrete dependency, which is what makes it replaceable.

**12. Which interfaces are exposed to allow swapping any component?**
`synthesizeAvatarDna(name, overrides)`, `buildBodyPath(dna, samples)`, `projectEyes(dna)`, `buildAvatarSvg(dna)`, `resolveAvatarShape(value)`, `proposeAvatarName(nonce)`, plus the `ProceduralAvatar` and `AvatarForge` React components. A different identity source (server descriptor, LLM-authored look, sprite sheet) only has to satisfy this surface.

**13. If we swap X for Y tomorrow, what breaks and what does it cost?**
- Swap the identity model → reimplement the six functions above; no persisted data migrates (`name`, `shape`, `color` remain valid).
- Swap the renderer (SVG → canvas/WebGL) → rewrite `ProceduralAvatar.tsx`; the engine is untouched.
- Swap the list pattern (rows → table) → rewrite the two row components; no engine or store impact.
- Swap the menu primitive → `Menu` is already a design-system primitive with a props-based trigger contract; replacing it is confined to the primitive.
- Swap the framework (React → another) → the engine survives intact; only the two components do not.

**14. Am I creating a single point of failure?**
Two potential ones were examined. `avatarIdentity.ts` is a single point of failure for every face in the product — mitigated by the fact that it is pure, dependency-free and objectively verifiable against the reference, and by the fact that the desktop can still run with a missing avatar (it degrades to an empty slot, not a crash). `botsStore` is a second one — pre-existing, owned by `SessionBus`, not introduced by this work.

---

## D. Simplicity for the user

**15. What does the user see and interact with? Is it simple?**
A header with a title and a "Forge Bot" button, a search field, and a list of rows. Each row is one clickable target with an avatar, a name, a handle and a role; one secondary trigger opens a menu with the four secondary actions. The forge is a single column: stage, name, color, silhouette, two actions. The internal complexity — seeds, splines, harmonics, spherical projection — never reaches the surface; the only thing the user sees of it is the fingerprint and the archetype mix in the forge's telemetry line, which is there because it makes the identity feel *derived* rather than random.

**16. Is the configuration direct, or does it require technical knowledge?**
Typing a name is the only required action. Color and silhouette are optional pins; leaving them alone is a valid, meaningful choice ("derived from the name"), and the UI states that in place ("∞ Nome", "∞ DNA Polar") rather than requiring the user to understand what "auto" means.

**17. Would a non-technical user understand what to do without explanation?**
Yes. The forge shows the consequence of every action immediately on the stage; the name field morphs the face as it is typed; the Auto chip shows the color the name would produce. The one element that assumes literacy is the telemetry line (fingerprint and archetype percentages), and it is deliberately small, monospaced and non-interactive.

---

## E. Honesty and limitations

**18. What are the real limitations of this architecture?**
- The roster renders every row eagerly. It is comfortable at tens of agents and will need virtualization at hundreds. No virtualization is implemented today.
- The identity model is a faithful *reimplementation* of the reference algorithm, not the reference code. It was verified byte-identical on eight names against the reference's own output; it has not been verified over an exhaustive name corpus, so a rare disagreement is possible.
- `@`-mention routing depends on the roster being loaded. A mention typed for an agent that is not in `botsStore` is not resolved and is not delivered.
- Bot-to-bot messaging reuses the existing session machinery. It does not add an independent transport, scheduling or delivery guarantee: a message to an agent that cannot start a session fails visibly, it is not queued for later.
- The identity engine is single-process and in-memory. There is no cross-device synchronization of a pinned color or silhouette beyond what the existing bot persistence already provides.
- The vitest suite of `@zavorth/ui` cannot execute in this working tree because of a pre-existing `vite@8` / `rolldown` / `vitest` incompatibility (`viteWasmFallbackPlugin` missing). The engine's determinism was therefore verified by direct browser comparison and by typecheck, not by an automated unit test. That is a real gap and it is recorded as such.

**19. Am I omitting any important limitation in the final explanation?**
No. The items in section 18 are the ones that matter: eager roster rendering, unverified exhaustive name corpus, mention resolution limited to the loaded roster, no delivery guarantee for bot-to-bot messages, and the blocked unit-test suite.

**20. What is the maintenance cost at 6, 12 and 24 months?**
- **6 months:** the main cost is keeping the identity engine in sync with the reference algorithm if the reference evolves. The cost is one module and a comparison script.
- **12 months:** the roster will need virtualization if the agent count grows, and the forge will need the `Menu` primitive to support keyboard traversal across rows. Both are additive.
- **24 months:** the `shape` vocabulary may need migrating if the archetypes change. Because the store keeps the *primary* archetype and re-derives the rest, a migration touches the vocabulary mapping (`resolveAvatarShape`) and one backfill — the same shape as the legacy vocabulary mapping already in place.
