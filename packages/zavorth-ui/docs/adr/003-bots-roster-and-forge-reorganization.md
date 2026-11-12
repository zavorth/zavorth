# ADR 003: Bots Roster and Forge Reorganization

## Title
Reorganize the Bots surface of Zavorth Desktop as a flat, compact roster with a single context menu and one shared identity forge, inside the `@zavorth/ui` design system.

## Context and Problem
The Bots surface had grown into a wall of controls: large cards, four inline action buttons per agent, five filter pills, three tabs and a statistics strip. Every one of those controls was a decision the user had to make before they could simply *talk to an agent*. The desktop app's own guidance (`AGENTS.md`) says the renderer should hide complexity and that interaction state belongs to the surface that owns it.

A second problem was duplication. The identity forge existed twice — once inline inside `BotsStudioView` and once as a modal in `BotForgeModal` — and the two copies had drifted (different copy, different controls, one of them missing its stylesheet entirely). The sidebar had its own divergent roster with a "Chat" button and an inline "+" per row.

The legacy desktop (`apps/zavorth-desktop-legacy/src/plugins/zavorth-agents/bot-row.tsx`) already solved the list problem: **the row is the button**, and every secondary action lives in a context menu. The new desktop had drifted away from that pattern.

Constraints agreed with the requester:
- no large cards, no four buttons per agent, no filter pills, no tabs, no stats strip;
- `packages/zavorth-ui` is the design system — no second component library, no shadcn/Radix/Base;
- the forge must be a single component reused by every surface that needs it;
- code and copy stay English-first in the source, with pt-BR as the default locale and full catalog coverage.

## Alternatives Considered

### 1. Keep the cards and simplify their actions
**Pros:** Least code churn.
**Cons:** A card per agent is the thing that made the surface heavy. Twenty agents still mean twenty large blocks. It also contradicts the pattern the legacy product already established.

### 2. Cards with a hover-only action cluster
**Pros:** Keeps identity of each agent visually prominent.
**Cons:** The identity is already carried by the avatar; the surrounding card adds no information. Hover-only affordances also hide actions from keyboard and touch users.

### 3. Flat compact roster + one context menu — **SELECTED**
**Pros:**
- The list reads as a list: avatar, name, `@handle`, role.
- One trigger per row keeps the density high; the menu carries every secondary action.
- The row itself is the primary action (open the chat), which is what the user wants 90% of the time.
- Keyboard and pointer parity: the menu is a real primitive with focus management, not a hover hack.

**Cons:** Secondary actions are one interaction deeper than an inline button.

## Decision
1. **Roster = rows.** `BotsStudioView` and `BotsSidebar` render the same compact row: procedural avatar, name, `@handle`, role. Clicking the row opens the agent chat.
2. **Secondary actions = one menu.** A single `Menu` trigger per row exposes Chat, Dispatch (swarm), Edit identity and Delete agent. The `Menu` primitive already exists in `@zavorth/ui`; no new component was introduced.
3. **One forge.** `BotForgeModal` is now a thin shell (dialog chrome + save) around the shared `AvatarForge` from `@zavorth/ui`. The inline duplicate inside `BotsStudioView` was deleted.
4. **Editing preserves the agent.** `BotForgeModal.handleSave` rewrites only the fields the forge owns (`name`, `color`, `shape`); role, mandate, tools and composition of an existing agent survive the round trip.
5. **One source of copy.** Every string in the surface comes from the i18n catalog; the dead copy left behind by the removed filters, tabs, generator and persona cards was deleted from the catalog and from all 37 locales. pt-BR covers the catalog 100%.
6. **No new global state.** The roster reads `botsStore`; the forge holds only the field being edited.

## Consequences

### Positive
- The surface is quiet again: a header, a search field, a list.
- The forge behaves identically in the studio and anywhere else it is mounted.
- 512 lines of dead copy removed from the catalog and the dictionaries; pt-BR coverage reached 100%.
- The removed filter/tab/stat vocabulary is gone from every locale, not just English.

### Negative
- The `bots.studio.filter.*` and `bots.studio.pods*` keys were removed, so any external consumer of the catalog that still referenced them breaks. The catalog is internal to the monorepo; the gate confirms no code references them.
- The roster gives no at-a-glance count or filter. This was an explicit rejection of the previous design.

## Reversal Cost
**Low.** The row markup lives in two components and the forge in one. Restoring filters means adding a filter store and a predicate over `botsStore`; restoring cards means changing the row container. Neither affects the identity engine or the persisted model.

## Date and Author
2026-11-12 — Zavorth Engineering
