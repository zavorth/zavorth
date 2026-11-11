# ADR: Hosts reach the tokens through a Tailwind bridge

- Status: accepted
- Date: 2026-11-11
- Author: unification phase (branch `feature/unified-surfaces-core-ui`)

## Context

The token graph is CSS custom properties, because that is the only mechanism
that themes a document at runtime without rebuilding it. The hosts, however,
write Tailwind utilities: `bg-zv-canvas`, `text-zv-muted`,
`border-zv-line-strong`.

Tailwind does not read custom properties on its own. The two have to be
joined somewhere, and the join has to be complete: a utility that resolves to
nothing renders nothing, silently, at runtime.

## Alternatives considered

1. **Inline styles reading `var(--zv-*)`.** Rejected: it works, but it
   spreads the token vocabulary across every component, loses the utility
   shorthand, and cannot express a hover or a focus variant.
2. **A Tailwind plugin that generates the colour scale.** Rejected: it
   duplicates the token graph in JavaScript, so the CSS and the plugin can
   disagree, and the plugin becomes a second source of truth.
3. **A bridge stylesheet that maps the utilities onto the tokens.** Chosen.

## Decision

`packages/zavorth-ui/src/tailwind.css` declares, in Tailwind's `@theme
inline` block, one entry per utility, each pointing at a token:

```css
@theme inline {
  --color-zv-canvas: var(--zv-alias-surface-canvas);
  --shadow-zv-sm: var(--zv-alias-shadow-sm);
}
```

A host imports it once, right after `@import "tailwindcss"`. The bridge
declares nothing of its own: every value is an alias of a token that already
exists.

The token gate proves the bridge is complete in both directions: every token
the code reads is declared, every utility the code uses exists in the bridge,
and every bridge entry points at a declared token.

## Consequences

- The utility names in the code are the token names, so a reader can go from
  `bg-zv-canvas` to `--zv-alias-surface-canvas` without a lookup table.
- Elevation travels as a complete value. A shadow carries colour, blur and
  offset together, so it lives in the shadow namespace and cannot be
  half-overridden.
- A missing utility is a build failure rather than an invisible style. The
  gate caught `shadow-zv-xs` — a utility that no token backed — before it
  could reach a screen.
- The bridge has to be imported by every host. A host that forgets it renders
  a design system with no colours, which the gate catches by checking that
  every utility in the code exists in the bridge.
- `@theme inline` means the value is not copied at build time, so a runtime
  theme switch is picked up without a rebuild.
