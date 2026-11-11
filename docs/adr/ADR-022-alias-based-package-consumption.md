# ADR: The shared packages are consumed through aliases, not a workspace

- Status: accepted
- Date: 2026-11-11
- Author: unification phase (branch `feature/unified-surfaces-core-ui`)

## Context

`packages/` is not an npm or pnpm workspace in this repository. The root
installs the backend and the dashboard; the desktop has its own `npm`
installation with a tracked lockfile; `packages/code` has its own Bun
installation with its own `bun.lock`.

The shared packages need to be consumed by hosts that are installed in three
different ways. Making `packages/` a workspace would mean one lockfile for
all of them, which would force the desktop and the CLI to share a resolution
with a backend that they do not otherwise depend on.

## Alternatives considered

1. **Turn `packages/` into an npm workspace.** Rejected: one lockfile would
   couple the desktop, the CLI and the backend to the same dependency
   resolution. The desktop already carries a tracked `package-lock.json` for
   reproducible packaging, and a workspace would take that away.
2. **Publish the packages to a registry.** Rejected: the packages change with
   every commit of the product, and a publish step would put a version
   boundary between a host and the design system it renders.
3. **Copy the package into the host.** Rejected: that is the duplication this
   whole phase exists to remove, and a copy is a third design system as soon
   as it is edited.
4. **Resolve the packages by alias and by path mapping.** Chosen.

## Decision

The packages are consumed as source:

- the bundler resolves `@zavorth/ui` through a Vite alias;
- the type checker resolves it through a `paths` entry in `tsconfig.json`;
- React is deduplicated explicitly, because two copies of React in one tree
  break hooks.

The package keeps its own `package.json` with an `exports` map, so a host can
import the root barrel or a single module, and pays only for what it imports.
Each package keeps its own installation and its own lockfile.

## Consequences

- A host can install, build and package without the workspace root, which is
  what makes the desktop shippable on its own.
- The source of truth for a package is its directory. A change lands in the
  package and every host sees it on the next build, with no publish step and
  no version skew.
- The alias has to be declared in three places per host: the bundler, the
  type checker and the dependency list. That is the price, and it is paid once
  per host rather than once per surface.
- Two copies of React are the classic failure of this setup. Deduplication is
  explicit, and a host that forgets it fails at runtime rather than at build
  time.
- Publishing later means turning the aliases into real versions. The
  `exports` map is already the shape that publication needs.
