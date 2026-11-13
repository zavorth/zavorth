# ADR: A skin tier, and a theme with two independent axes

- Status: accepted
- Date: 2026-11-13
- Author: unification phase (branch `feature/unified-surfaces-core-ui`)
- Amends: ADR-020 (three tiers of CSS custom properties) — the tier graph gains
  a tier, and `light-dark()` is replaced by an explicit mode scope.

## Context

ADR-020 gave the product three tiers of custom properties and one way to
choose between two palettes. It solved the hardcoded-colour problem: a
component asks for a role, and the role resolves to a value.

It did not solve the palette problem. The product had exactly one palette,
baked into the stylesheet, and the only choice a host could offer was
brightness. The legacy desktop offered twenty-two skins and a picker; the new
desktop offered three buttons. A skin was not a capability the design system
had — it was a set of values somebody had to paste into a stylesheet.

Three facts forced the shape of the answer.

**A theme has two axes.** Brightness is not identity. An operator who picks a
purple palette at noon still wants the window to be readable at noon. A
palette that only exists in the dark is a palette the operator cannot read
half the time. Mode and skin are therefore separate decisions, and they
multiply: Nord in light is a cold daylight blue-grey, Nord in dark is the same
hue at midnight.

**One ramp cannot express one skin.** `light-dark()` resolves a pair of values
against the computed `color-scheme`, so both palettes have to be expressed in
the same vocabulary of raw ramps. A purple skin needs neutrals that carry the
purple at noon and neutrals that carry it at midnight, and those are two
different ramps. A static ramp with two brightness steps cannot say that.

**Universal means no per-screen work.** The requirement is that every screen
and tab, current and future, is thematic without anyone remembering to theme
it. A system where a skin is a stylesheet swap satisfies that only if every
surface already reads roles — which is true — but it still leaves one file per
skin to author and maintain, with the role vocabulary duplicated twenty-two
times.

## Alternatives considered

1. **One stylesheet per skin, swapped at runtime.** Rejected: twenty-two files
   each repeating eighty-three role declarations, with no way to keep them in
   agreement, and the two palettes of a skin still have to be authored by
   hand. The role vocabulary becomes twenty-two copies of itself.
2. **Keep the three tiers and let a skin re-tint the accent only.** Rejected:
   the identity of every palette in the legacy lives in its neutrals as much
   as in its accent. A skin that changes only the accent produces twenty-two
   versions of the same product.
3. **Keep `light-dark()` and express a skin as one ramp.** Rejected: the
   neutral ramp of a skin is not one ramp with two brightness steps, so the
   expression would be a lie that shows at the extremes.
4. **A design-token pipeline that compiles a stylesheet per skin.** Rejected as
   premature: it adds a build step, a generator and a cache to a problem CSS
   custom properties solve natively, and it moves the source of truth into a
   file no editor can type-check.
5. **A skin tier filled at runtime from a small seed, measured and derived.**
   Chosen.

## Decision

### The tier graph gains a tier

```
static  ->  skin  ->  alias  ->  specific
```

- **Static** (`--zv-static-*`) stays what it was: raw, theme-independent
  material. Nothing in the product reads it directly.
- **Skin** (`--zv-skin-*`) holds the palette a theme replaces: one value per
  role, for one mode.
- **Alias** (`--zv-alias-*`) becomes a pure rename. A role no longer holds a
  colour; it names the skin value that plays the role:
  `--zv-alias-text-primary: var(--zv-skin-text-primary)`.
- **Specific** (`--zv-specific-*`) is unchanged: component decisions.

The consequence is the one that matters: a skin fills the skin tier and
nothing else changes. A surface reads a role and is themed by construction.

### The mode is an explicit scope

The document root carries `data-zv-mode="light|dark"` and the resolved mode
is what the stylesheet and the engine agree on. `light-dark()` is gone, and
`data-zv-theme` is gone with it — the old attribute named a preference that
the mode attribute now names, and keeping both would be dead code.

The skin is named on the same root: `data-zv-skin="<id>"`.

### The default skin is the stylesheet

The product's own palette is declared by the token stylesheet and follows the
resolved mode through `data-zv-mode`. Applying the default skin therefore
*removes* the overrides instead of writing them. There is exactly one source
of truth for the product's palette, and re-deriving it would paint a slightly
different product than the one that ships.

### A skin is a seed, and the roles are derived

A skin is authored as two seeds — one per mode — of ten raw colours. The
derivation turns a seed into the eighty-three roles in OKLab/OKLCH, because a
colour that moves toward another colour has to keep its hue: a lerp on
gamma-encoded channels bends a saturated blue into lavender.

Every derivation that can be measured is measured:

- body copy (primary and secondary) clears 4.5:1 against the canvas;
- the quiet text clears 3:1;
- the ink on any solid fill clears 4.5:1 against that fill;
- the status families bend 22% toward the brand rather than being replaced by
  it, so "done" and "running" keep their meaning.

A skin that only authored the night gets its daylight synthesised from it,
because a palette the operator cannot read at noon is not a palette they get
to keep.

### The host owns the wiring, the design system owns the decision

The host mounts `ThemeProvider` once and says nothing else. The provider
follows the operating system while the preference says `system`, persists the
choice in `localStorage` beside the renderer that paints it, and synchronises
across windows through the `storage` event.

Previewing a skin is not committing it: a preview paints and writes nothing;
clicking commits and persists.

The first frame is painted by an inline script that the design system owns
(`ZAVORTH_THEME_BOOT_SCRIPT`) and the host injects — the desktop injects it
through a Vite `transformIndexHtml` plugin, so there is one copy of the
string and it lives next to the storage keys it reads.

### The twenty-two skins of the legacy ship

They are carried as seeds, generated from the shared preset table rather than
transcribed, and they keep the legacy's semantics: `primary` is the solid
fill, `ring` and `midground` are the brand stroke, and a preset without a
`darkColors` is a night palette whose daylight is synthesised. The design
system does not depend on `@zavorth/shared` — a package must not depend on an
application.

The legacy's green `zavorth` preset ships as `obsidian` ("Obsidian Velvet"),
because the design system already owns the `zavorth` name for its own indigo
palette.

## Consequences

- A surface built tomorrow is themed by construction: it reads a role, and the
  role resolves through the palette on screen. No screen is ever wired to a
  theme.
- A new skin is one seed entry and one catalogue entry. Nothing in the token
  graph changes.
- The alias tier is now a rename, so the role list is the contract between the
  stylesheet and the engine. The list and the stylesheet are checked against
  each other by a test, and the token gate reads the skin tier as well.
- A skin can never ship an unreadable body text: the floors are measured at
  derivation time, and the suite proves it for every skin in both modes.
- The host loses the ability to pin a theme with one attribute; it gains the
  ability to offer a catalogue of palettes with no per-surface cost. The
  native window overlay follows both attributes, so the chrome keeps pace
  with the page.
- The theme lives in the renderer, not in the runtime: it decides what the
  window paints. A peer window learns about a change through the `storage`
  event, which is the same mechanism the legacy used.
