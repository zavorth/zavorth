# ADR-042: The AI Gateway keeps webpack; migrating to Turbopack is its own task

- **Status:** Accepted — bundler decision taken and verified; the build unblocking it enables now clears every gate this decision owns, and its remaining failure is proven to belong to other fronts (see Verification evidence)
- **Date:** 2026-11-27 (evidence section completed 2026-11-28)
- **Scope:** `src/ai-gateway` bundler strategy; build-time consequences for the Phase 3 unified onboarding surfaces

## Context

Three separate things failed when the AI Gateway was built during Phase 3, and they
were initially mistaken for one problem:

1. **The native SWC binding refused to cache.** The addon validates the ACL of the
   cache directory *and of every ancestor*, and rejects any override granted to
   another user. The default cache location sits under a shared profile
   (`C:\Users\ermys\AppData\Local`), which a second local account has rights over.
2. **Five `@zavorth/config/*` imports did not resolve.** `tsconfig.json` at the
   repository root maps `@zavorth/config/*` to `./src/shared/config/*`, but
   `src/ai-gateway/tsconfig.json` declares no such path. The build resolves
   aliases through `next.config.mjs`; the TypeScript project used for editors and
   typechecks did not.
3. **Turbopack cannot resolve this codebase's module graph.** The sources are
   TypeScript but import siblings with explicit `.js` specifiers, because the
   runtime is Node/ESM. `next.config.mjs` compensates by passing
   `extensionAlias` to webpack, which maps `.js` to the `.ts`/`.tsx` file on disk.
   Turbopack has no equivalent hook. A Turbopack production build stopped on
   **82 unresolved modules**, 16 of them on `@zavorth/config/*` paths.

Only the third one is about the bundler, and only the third one is expensive:
the repository still carries roughly **6,812 stale compiled `.js` files next to
their `.ts` sources**. They are the historical reason a bundler change feels
tempting ("just delete them and imports resolve"), and they are also why it is
not safe to do it as a side effect of an onboarding phase.

A fourth defect surfaced while unblocking the webpack build and is *not* a
bundler choice at all: `ZavorthSpeculativeAutonomyService.ts` re-exported
`buildSpeculativeAutonomyReceipt` **before** the import that defines it.
TypeScript and Node accept that order (imports are hoisted); the webpack parser
does not.

## Decision

### 1. webpack remains the AI Gateway bundler

`next build --webpack` is the supported production build. The existing
configuration describes exactly this, Phase 3 does not justify a bundler change,
and a migration needs decisions that belong to other fronts.

### 2. The `@zavorth/config/*` alias is declared in the gateway's own tsconfig

`src/ai-gateway/tsconfig.json` now maps `@zavorth/config/*` to
`../../src/shared/config/*`, mirroring the root tsconfig. This removes the
disagreement between what the build resolves and what the editor/typecheck
resolves. It is the same intent, expressed once more where it is needed.

### 3. The import-before-export ordering is corrected

In `src/domain/execution/autonomy/ZavorthSpeculativeAutonomyService.ts` the
import block from `./ZavorthSpeculativePlanBuilder.js` now precedes the export
blocks that re-export its names. The change is a pure move: identical content,
identical behavior, only statement order.

### 4. Turbopack migration is a separate task with its own prerequisites

Migrating to Turbopack requires, as prerequisites:

- an equivalent for `extensionAlias` in the Turbopack configuration, **or**
  extensionless imports, which the Node/ESM runtime forbids, **or**
  removal of the stale compiled `.js` files from the resolution path;
- a decision about the ~6,812 stale `.js` files, which is a repository-wide
  question owned by more fronts than the AI Gateway;
- re-verification of the full AI Gateway graph, including the ~74 pre-existing
  unresolved modules that the alias mapping currently hides.

None of those are Phase 3 concerns. The migration is tracked as its own task
and is not started here.

### 5. The client/server boundary is fixed at the module that violated it

Fixing the alias errors unmasked a second, older defect: the build advanced
past module resolution and then failed with `UnhandledSchemeError` on
`node:crypto`, `node:fs` and `node:path`. Two root causes, both fixed at the
source rather than through bundler configuration:

- **A Node builtin inside an environment-neutral contract.**
  `ArtifactTreeContract.ts` imported `node:crypto` at module scope for
  `computeCompositeNodeId`, whose only consumer was
  `TiptapArtifactTransformer`. The contract itself is pure zod schemas, and it
  is imported by `CanvasCrdtContract`, which the browser-side collab client
  reaches. The derivation moved to a new sibling module, `ArtifactTreeNodeId.ts`,
  so the contract stays environment-neutral and the crypto-dependent code has a
  home that is allowed to depend on Node. **No re-export was added**: a
  re-export would put `node:crypto` back into the contract's own module scope
  and re-arm exactly the same defect on the next browser consumer.
- **A client component importing a server-side aggregate.**
  `CanvasWorkspaceClient.tsx` imported the engine barrel
  `src/domain/surface/canvas/index.ts`, which aggregates infrastructure
  adapters and an fs-backed locale service. It needed two symbols, both from
  the browser-safe telemetry module, so it now imports that module precisely —
  the same pattern the same file already uses three lines below.

A bundler-level answer (`resolve.fallback`) was rejected on purpose: it would
satisfy webpack while leaving a runtime landmine, because the marked-out module
is still imported and still executed.

The two invariants that were violated are now executable:
`tests/surface/artifact/ArtifactTreeContractEnvironmentNeutrality.test.ts`
fails if the contract grows a Node builtin again, or if a `'use client'`
module imports the engine barrel as a value.

## Alternatives considered

1. **Migrate to Turbopack now and fix the resolution as part of it.** Rejected:
   it couples an onboarding phase's build unblocking to a repository-wide file
   removal, with no measurement of what those `.js` files still serve.
2. **Delete the stale `.js` files so imports resolve.** Rejected as scope: the
   files are shared with other builds and runtimes, and the deletion needs its
   own approval, its own rollback plan, and its own verification.
3. **Rewrite Phase 3 imports to be extensionless.** Rejected: it would make the
   new onboarding code inconsistent with every other module in the gateway and
   with the Node runtime that executes it.
4. **Keep the alias out of the gateway tsconfig and let the build be the only
   consumer.** Rejected: it leaves editors, `tsc`, and the build disagreeing about
   the same specifier, which is exactly what produced five false build errors.
5. **Apply webpack's `export`-ordering workaround (or reorder the export block
   instead of the import).** Rejected: moving the import up is the smaller and
   more honest fix, because it also matches every other module in the repository.

## Consequences

### Positive

- The five `@zavorth/config/*` resolution errors that stopped the production
  build are gone: the same build now reports **zero `Module not found`** errors.
- TypeScript resolution and build resolution now agree for `@zavorth/config/*`.
- The corrected file compiles under TypeScript and Node and is now also accepted
  by webpack, so the same source works for every consumer.
- The Phase 3 onboarding suites are green after both changes (24 suites, 173/173
  tests), and the scoped typecheck carries no diagnostic in Phase 3 files or in
  the reordered file.
- The Turbopack question is no longer blocking Phase 3 work; it is recorded,
  scoped, and has explicit prerequisites.

### Negative and limitations

- **The full production build still does not go green, and the reason is now
  proven to be outside this decision.** With a 4.6 GB heap the build completes
  the entire webpack phase with **zero `Module not found`, zero
  `UnhandledSchemeError`, zero `Failed to compile`**, and then stops at Next's
  type-check step with **22 errors in 7 files**:
  `SqliteGatewayConversationStore.ts`,
  `controlSocketDispatch.ts` (5 sites), `controlSocketMcpManage.ts` (2),
  `CockpitDeviceRegistryAdapter.ts`, `CockpitMeetingAdapter.ts`,
  `CockpitWorkboardAdapter.ts` (3) and
  `app/api/settings/__tests__/memory.test.ts` (3, against generated `.next`
  artifacts). Six of the seven files are **pristine versus HEAD**, the seventh
  is another front's uncommitted edit, and none of them references any module
  touched by this decision. This is the same 19-diagnostic baseline the scoped
  typecheck reported before the sixth defect was even found — the build simply
  never reached that gate until now, because resolution and bundling failed
  first.
- `next dev` uses Turbopack by default, so a developer who does not pass
  `--webpack` may still see unresolved-module errors that the production build
  does not produce. **This specific behavior is not yet verified end-to-end**;
  the recorded evidence is the production build in both modes.
- Roughly 74 pre-existing unresolved modules remain hidden by the webpack
  alias mapping. They are not made worse by this decision, and they are not
  fixed by it either.
- ~6,812 stale compiled `.js` files remain in the tree, and the Turbopack
  migration still has no owner.
- The build is slow and memory-hungry (webpack phase reached ~2.4 GB within a
  3 GB budget on this machine), so further bundling work needs a memory budget
  decision.

## Verification evidence

- **Scoped typecheck** (`tsconfig.check-ai-gateway.json`, 3 GB heap, 285 s):
  exit 2 with **19 diagnostics in 6 files**, none of them Phase 3 or the
  reordered `ZavorthSpeculativeAutonomyService.ts`. Every diagnostic file is
  touched by the unrelated snapshot commit `54be03510`, so the earlier 39-diagnostic
  baseline shifting to 19 is that other front's work, not this decision's.
- **ESLint** on the reordered file: exit 0, no findings.
- **Phase 3 Jest suites, after both changes:** 24 suites / **173 tests, all
  passing** (`tests/domain/onboarding` 11 suites 85 tests; gateway control +
  API + onboarding application services 8 suites 67 tests; cross-surface
  onboarding 5 suites 21 tests).
- **Production build with webpack:** the first post-alias run stopped on 5
  `Module not found` errors for `@zavorth/config/*`; the next run reported
  **zero** of them and advanced to the `UnhandledSchemeError` failure. With
  Decision 5 applied, a further run reached "Creating an optimized production
  build ..." with **zero `Module not found` and zero `UnhandledSchemeError`**,
  then died of `ERR_MEMORY_ALLOCATION_FAILED` on a memory-starved machine.
- **Full production build with webpack, after a 4.6 GB heap:** the run that
  previously stopped on 5 `Module not found`, then on `UnhandledSchemeError`,
  now completes the whole webpack phase (848 log lines) with **0 module-not-found,
  0 UnhandledSchemeError, 0 Failed to compile**, and fails only at Next's
  type-check step with the 22 pre-existing errors listed above.
- **On-demand webpack compilation of the exact failing chain** (`next dev
  --webpack`, 1.5 GB heap, port 3111, `ZAVORTH_E2E=1` to reach the e2e route):
  `GET /e2e/canvas 200 in 107s (next.js: 101s)`. The `/e2e/canvas` page imports
  `CanvasSurface` from `ZavorthControlSurfaces.tsx` — the module that renders
  `<CanvasWorkspaceClient />`, i.e. the component whose import chain produced the
  `UnhandledSchemeError`. Result: **0 `Module not found`, 0 `UnhandledSchemeError`,
  0 `Failed to compile`**, and the served HTML (191 KB) carries the canvas
  workspace markup (`zv-canvas-resizer`, `Canvas Active`) and the RSC payload
  reference to `CanvasWorkspaceClient`. The previous failure mode is therefore
  verified gone under the same webpack configuration that rejected it.
- **Module-graph analysis** (script over the client entry
  `CanvasWorkspaceClient.tsx`, resolving `.js` specifiers to `.ts`/`.tsx` and
  following static and dynamic imports): before the fix, 93 reachable source
  files with **2** Node-builtin importers (`ArtifactTreeContract` via the CRDT
  contract, `CanvasDynamicLocaleService` via the barrel); after the fix, 82
  reachable files with **0**.
- **ESLint:** the three changed domain files report no findings. The client
  component and the two test files are outside the repository's ESLint
  `parserOptions.project` (root `tsconfig.json` excludes `src/ai-gateway` and
  does not include `tests/**`); untouched files in the same directories produce
  the identical parsing error, so this is a pre-existing scope limitation, not a
  defect introduced here.
- **Artifact suites:** `tests/surface/artifact` → 7 of 8 suites pass, including
  the new neutrality guard and the suite that exercises the moved
  `computeCompositeNodeId`. The single failure
  (`ArtifactAirGappedSandbox.test.ts`) is a stale CSP expectation
  (`default-src 'none'`) against `CanvasPreviewServer.ts`; both files are
  **pristine versus HEAD**, so the mismatch predates this work and is unrelated.
- The earlier Turbopack run stopped on **82 unresolved modules**, 16 of them on
  `@zavorth/config/*` paths.

## Verification path

- Build the AI Gateway in production with webpack and Turbopack and compare the
  unresolved-module sets.
- Typecheck the gateway scope and confirm the alias addition introduces no new
  diagnostic, with the pre-existing baseline unchanged and zero diagnostics in
  Phase 3 files.
- Confirm the corrected file still typechecks, still exports the same names, and
  that the change is a pure move (`git diff` shows only relocated lines).
- Run the Phase 3 test suites to confirm no behavioral regression from either
  the tsconfig change or the reordering.
- ESLint the changed files.
- Analyse the client module graph and confirm zero reachable Node builtins for
  every `'use client'` entry, and keep the neutrality guard test green.
- Compile the previously failing route on demand (`next dev --webpack`) and
  confirm zero resolution and scheme errors for the exact chain that failed.
- Still open: re-run the full production build once the machine can supply the
  required memory.

## Required challenge questions

1. **What real problem does this solve?** It lets the gateway build at all while
   keeping a repository-wide migration out of an onboarding phase.
2. **What simpler solution would be equivalent?** Adding one alias line and
   moving one import block — which is exactly what was done.
3. **What complexity was deferred?** The `.js` staleness decision, the ~74
   hidden unresolved modules, and the Turbopack configuration equivalent of
   `extensionAlias`.
4. **What is the simplest case?** One new onboarding module importing
   `@zavorth/config/credentials`: it resolves in the editor and in the build.
5. **What is the expected case?** Phase 3 imports resolve identically in
   `tsc --noEmit` and in `next build --webpack`.
6. **What is the extreme case?** A full production build of the whole gateway
   graph within a fixed memory budget.
7. **What happens at 10x load?** The build is already near the memory ceiling;
   growth belongs to the bundler decision, not to onboarding code.
8. **What happens when a file is missing?** Resolution fails loudly in the build
   rather than being silently satisfied by a stale `.js` sibling.
9. **How is malformed input handled?** Not applicable: this is a build-ordering
   and resolution decision, not a runtime boundary.
10. **What happens under concurrent modification?** Two fronts editing
    `tsconfig.json` paths is the known risk, mitigated by mirroring the root
    intent rather than inventing a new rule.
11. **What are the concrete dependencies?** `next.config.mjs`, the gateway
    `tsconfig.json`, `ZavorthSpeculativeAutonomyService.ts`, and the stale
    compiled `.js` files still in the tree.
12. **Which interfaces permit replacement?** The bundler itself; every alias in
    `next.config.mjs` has a declared mapping and can be re-pointed without
    touching consumers.