# ADR: One shared design system, two hosts

- Status: accepted
- Date: 2026-11-11
- Author: unification phase (branch `feature/unified-surfaces-core-ui`)

## Context

Zavorth had three surfaces: the desktop (Electron), the dashboard (web) and
the cockpit (Next.js). Each one carried its own palette, its own primitives
and its own idea of what a card looked like. The result was not "one product
in three places" but "three products that share a name".

The dashboard showed a marketplace that the desktop did not have, the desktop
showped a composer that the dashboard did not have, and both were free to
drift in colour, radius and elevation. Every change had to be made twice, and
the second copy was never exactly the first.

The plan that drove this work (`PLANO-UNIFICACAO-SUPERFICIES.md`) asks for one
design system, one transport and two hosts, with the desktop as the reference
implementation and the dashboard consuming the same components.

## Alternatives considered

1. **Keep three codebases and enforce the look with review.** Rejected: the
   drift was already the problem, and review does not scale to a design system
   that has to hold across three surfaces.
2. **Move the dashboard into the desktop.** Rejected: the dashboard is a web
   surface with a different audience, a different deployment and a different
   lifecycle. Merging them would trade drift for a coupling that is harder to
   undo.
3. **A shared component library, two themes.** Rejected as an under-spec: a
   component library without a token graph produces the same class of drift one
   level down.
4. **One design system package, two hosts that consume it.** Chosen.

## Decision

The design system lives in `packages/zavorth-ui` and is consumed by every
host. It owns:

- the token graph (static values, semantic aliases, component specifics);
- the icon registry, with one family per role;
- the localization mechanism;
- the primitives and the shared features (sidebar, chat, marketplace);
- the host contract, so a host tells the design system what it can do rather
  than the design system guessing.

A host owns its own state and its own transport. The desktop keeps its
session bus, its terminal, its gateway bridge and its window chrome; the
dashboard keeps its own. Neither re-implements a surface that the design
system already provides.

The desktop is the reference implementation: when a behaviour is ambiguous, the
desktop decides, and the dashboard follows.

## Consequences

- A surface that exists in the design system exists once. The marketplace
  moved from the dashboard into the desktop and both now render the same
  component.
- A host can no longer invent a colour or a radius. The token gate fails the
  build when a utility has no token behind it.
- Adding a host is a matter of consuming the package, not of copying a
  surface.
- The design system has to be consumed rather than vendored. A host that
  patches a component in place creates a third copy, which is the failure this
  ADR exists to prevent.
- The desktop being the reference means a change lands there first and is
  ported, which is slower for the dashboard but keeps one behaviour.
