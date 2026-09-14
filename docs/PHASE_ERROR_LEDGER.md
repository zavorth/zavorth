# Phase Error Ledger

This ledger records repository-wide verification failures that are intentionally tracked separately from feature work. Entries remain open until the end-of-phase review confirms ownership, scope, and remediation.

## Open

No known typecheck or test-drift blockers remain in the tracked ledger.

## Resolved

### Global runtime typecheck

- Command: `npm run runtime:check --silent`
- Affected areas:
  - `src/domain/surface/presentation/zavorthControl/ZavorthControlOperationsOverviewSnapshotService.ts`
  - `src/services/ZavorthRolloutReadinessControlPlaneService.ts`
- Symptoms: `unknown`, `null`, adapter contract, and rollout type incompatibilities.
- Status: resolved. `npm run runtime:check --silent` exits successfully.

### Global runtime typecheck history

- Previously observed syntax failure in `src/runtime/actions/ZavorthActionHandlersConfigIsolation.ts`.
- Status: fixed during Phase 3 continuation; retain this entry for end-of-phase verification history.

### Operational test warnings

- Canvas sandbox preview may log expected SQLite initialization and supervised-runtime fallback warnings when the host runtime is not fully configured.
- These warnings do not fail the request or test contract and are retained as operational diagnostics, not correctness blockers.

### R1/R5 process termination race

- Windows can keep a terminated PID observable briefly after `taskkill`.
- The Killswitch now marks the tracked root terminal before OS-specific kill commands complete, while still reporting the physical kill receipt separately.
- Status: resolved. The R1+R5 integration test and the full 26-test M6 suite pass.

### Sandbox host availability

- Environment check: Docker Desktop daemon is now running and the Linux engine is available.
- WASM runtime package is not installed, and Firecracker is not available on Windows; Docker is the active sandbox backend.
- `CanvasSandboxExecution.integration.test.ts` executed JavaScript in the governed sandbox and verified stdout plus an audit receipt id.
- Status: resolved for this host through Docker; WASM/Firecracker remain optional alternative backends.

### CLI runtime typecheck regression

- `src/tools/ZavorthCliToolsTool.ts` had a duplicate schema property and attempted to call an execution method not exposed by `FederatedDiscoveryTransport`.
- Status: resolved. The schema is unique and `exec-remote` now reports the published transport limitation explicitly instead of calling a nonexistent method.

### Canvas browser fixture boundary

- The permanent Vite Playwright fixture and the Next Canvas surface are separate products, so they are validated by separate fixtures.
- `scripts/next-canvas-fixture` mounts the real `CanvasSurface`, `CanvasWorkspaceClient`, Canvas panel, Mermaid renderer and workspace API contract without duplicating the UI.
- `scripts/run-next-canvas-e2e.mjs` validates the real Next Canvas browser surface with six tabs, resizer, Node Map and workspace API.
- The real governed sandbox integration test passes with Docker Desktop: JavaScript execution returns stdout and an audit id.
- Status: resolved. The dedicated Next fixture no longer uses `SKIPPED` for Canvas coverage.

### Shared web interaction test drift

- Test: `tests/services/WebAppRuntimeInteractionRouteService.test.ts`
- Scenario: Intelligence Fabric demotion.
- Symptom: test expects the older Portuguese text and omits the current `rollbackInstruction` metadata; implementation returns the current English-first payload.
- Status: resolved. The test now matches the current English-first payload and passes.

### Web app route type drift

- Check: `npx tsc -p tsconfig.webapp.json --noEmit --pretty false`
- Affected area: `src/domain/surface/presentation/web-app/routes/WebAppRouteZavorthControl.ts`
- Symptom: a `{}` value is passed where the route expects `RuntimeRecord`.
- Status: resolved. `npx tsc -p tsconfig.webapp.json --noEmit --pretty false` exits successfully.

### Canvas sandbox envelope contract

- Area: `ZavorthControlCanvasPanel` / `CanvasWorkspaceClient`.
- Symptom: `SandboxExecutionService` requires a ready, approved `ZavorthCapabilityRunEnvelope`, but no canonical Canvas route currently creates or authorizes that envelope.
- Current behavior: Canvas preview and apply now use the governed sandbox action service and `SandboxExecutionService.executeEnvelope`; execution still blocks honestly when no approved envelope/runtime profile is available.
- Status: resolved as a contract gap. No unsafe direct execution or simulated success was added.
