# ADR: React is the UI language of the shared design system

- Status: accepted
- Date: 2026-11-11
- Author: unification phase (branch `feature/unified-surfaces-core-ui`)

## Context

The unification had to pick one rendering model for the shared package. The
options in play were React, Solid and plain DOM.

The desktop is React. The cockpit is React. The dashboard was already React.
Solid is faster in the lab and would have been a cleaner fit for a design
system that renders mostly static surfaces, but adopting it would mean the
design system could not be used by the desktop without an interop layer, and
the interop layer would be where the real bugs live.

## Alternatives considered

1. **Solid, with a React interop layer for the desktop.** Rejected: the
   interop layer is a second rendering model with its own lifecycle, its own
   test setup and its own failure modes. The speed argument does not apply to
   surfaces that render a few dozen nodes.
2. **Framework-free components with a thin wrapper per host.** Rejected: every
   host would need its own wrapper for every component, and the wrapper would
   drift exactly like the components did before.
3. **Web Components.** Rejected: they carry their own styling model, which
   fights a token graph that has to be theme-aware, and they do not compose
   with React's rendering rules.
4. **React.** Chosen.

## Decision

The shared package is React. It renders `ReactElement`s, it uses hooks, and
it ships `.tsx` sources.

React is not imported by the domain package. `@zavorth/core` stays
framework-free, and the boundary gate enforces it.

The design system never imports a host. It receives capabilities through the
host contract, so a component can ask "can this host open the dashboard?"
without knowing what a dashboard is.

## Consequences

- The desktop and the dashboard consume the same components without an interop
  layer, and there is one rendering model to reason about.
- The shared package needs React as a peer dependency, and a host must
  provide the same major version. Deduplication is handled at the bundler
  level (`resolve.dedupe`), which is a real configuration burden.
- Solid stays available for a future host, but only behind a second package:
  the primitives would have to be written a second time. That cost is real
  and is the price of this decision.
- The domain package is the place where framework independence is kept, and it
  is checked by a gate rather than by convention.
