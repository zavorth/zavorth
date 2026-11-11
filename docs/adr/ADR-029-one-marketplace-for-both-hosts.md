# ADR: The marketplace is one shared feature, served by both hosts

- Status: accepted
- Date: 2026-11-11
- Author: unification phase (branch `feature/unified-surfaces-core-ui`)

## Context

The marketplace existed twice, and only one of the two was real.

The desktop had a marketplace bridge that asked the gateway for the installed
plugins, the published catalogue and the skill library. The dashboard had its
own Solid view with 1 122 lines of hardcoded plugins and skills, a local
search over that list and an install toggle that changed a signal.

The shared feature package already carried the view that the desktop used:
`packages/zavorth-ui/src/features/marketplace/`, with the desktop's design
system, the catalogue port and the behaviour tests. The plan
(`PLANO-UNIFICACAO-SUPERFICIES.md`, Fase 3) asks for that feature to serve
both hosts.

The obstacle is that the control UI is Solid and the shared package is React.

## Alternatives considered

1. **Keep two marketplaces and let the dashboard keep its own.** Rejected: it
   keeps the simulation, and the two surfaces would drift on every catalogue
   change.
2. **Convert the shared feature to Solid.** Rejected: the package is React by
   decision (ADR-019), the desktop already consumes it that way, and Phase 5
   moves the dashboard's own surfaces to React.
3. **Mount the shared React feature in the Solid shell through a small
   island.** Chosen.

## Decision

1. The marketplace is the shared feature package. The dashboard mounts it
   through `ui/src/components/solid/react-island.ts`, the one place where the
   two runtimes meet. The island builds the React tree with React's own
   factory, because this project compiles JSX for Solid.
2. The dashboard's entries come from the gateway: `plugins.list`,
   `plugins.catalog.browse` and `skills.library.list`. An install is the
   gateway's own mutation (`plugins.setEnabled`, `skills.library.mutate`), so
   both hosts see the same catalogue and the same result.
3. The dashboard's simulated marketplace is deleted.

### Deviation from the plan, on purpose

The plan says the dashboard gets "the web version (without native install,
with a CLI instruction)". That line predates the transport rewrite: with
ADR-028 in place, the desktop's install is *also* a gateway call and never a
native write, so there is no native install to withhold. The gateway is the
installer for every host, and the dashboard asks it directly.

What the plan asks for is preserved where it is true: the desktop registers a
custom MCP server the way the gateway can accept, and when the gateway cannot
accept it, the desktop says so instead of writing a file the gateway never
reads.

## Consequences

- Positive: one marketplace, one design system, one behaviour test suite. The
  dashboard and the desktop cannot show different catalogues.
- Positive: the dashboard gains a real install. The simulated view could not
  install anything.
- Negative: the control UI now carries a React runtime for this surface
  (about 40 KB of the 86 KB marketplace chunk). Phase 5 dissolves the
  dashboard's remaining Solid surfaces, which removes the second runtime.
- Negative: the island is a boundary between two runtimes. It is the only
  place that crosses it, and it owns the mount lifecycle.

## Cost of reversal

The island is one file. Reverting the dashboard to its own view means
restoring the deleted module and the route; the shared package is untouched
either way, because the desktop consumes it directly.
