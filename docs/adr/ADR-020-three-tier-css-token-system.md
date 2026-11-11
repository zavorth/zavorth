# ADR: Three tiers of CSS custom properties, one role per name

- Status: accepted
- Date: 2026-11-11
- Author: unification phase (branch `feature/unified-surfaces-core-ui`)

## Context

The desktop carried 978 arbitrary colour values across 30 files. The values
were close to each other and inconsistent with each other: two greys that were
meant to be the same grey were `#8e8b9e` and `#8e8c9e`, and nothing said so.

Any fix has to answer one question: what is a colour *called*? A token system
that names raw values (`--gray-800`) moves the problem — the name says what
the value is, not what the value is for. A component that asks for
`--zv-alias-text-secondary` cannot silently drift, because there is exactly
one definition of that role.

The number of tiers is the second question. One tier forces components to
pick raw values. Many tiers invite arbitrary splits.

## Alternatives considered

1. **Keep the raw values and lint them.** Rejected: a linter can catch a
   literal that was already seen; it cannot catch a value that is *nearly* the
   right one, and it does not give a component a name to ask for.
2. **A single tier of semantic roles.** Rejected: the roles need raw values
   to point at, and without a value tier the roles become the place where
   literals live.
3. **A design-token pipeline that compiles to a stylesheet.** Rejected as
   premature: it adds a build step, a generator and a cache to a problem that
   CSS custom properties solve natively, and it makes the source of truth a
   JSON file that no editor can type-check.
4. **Three tiers of CSS custom properties.** Chosen.

## Decision

The token graph has three tiers, each with a distinct job:

- **Static** (`--zv-static-*`): the raw values. A ramp of neutrals and one
  ramp per family. Nothing in the product reads this tier directly.
- **Alias** (`--zv-alias-*`): the roles. `--zv-alias-text-secondary`,
  `--zv-alias-surface-canvas`, `--zv-alias-border-default`. A role never
  names a colour; it names a job.
- **Specific** (`--zv-specific-*`): component-level decisions. A component may
  read tier 3 freely, tier 2 for anything it does not override, and never
  tier 1.

Both themes live in one declaration through `light-dark()`, and the host pins
the theme through `data-zv-theme` on the document root. Borders are
alpha-only, so a border inherits whatever it is drawn on instead of becoming a
step of its own.

## Consequences

- A component asks for a role. When the role changes, every consumer changes
  with it, and the change is one edit.
- The alias tier is the vocabulary. It is a closed list: adding a role is a
  decision with a consequence, which is why the token gate exists.
- `light-dark()` keeps both themes in one place. A host that wants to pin a
  theme sets one attribute; a host that follows the system removes it.
- Reading tier 1 directly is a mistake that no type checker catches, so the
  gate checks it: every token a file reads must exist, and every utility it
  uses must have a bridge entry.
- Roles that exist only for one component belong in tier 3. Promoting them to
  tier 2 by accident is how a token graph turns into a junk drawer.
