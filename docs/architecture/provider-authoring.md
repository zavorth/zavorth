# Provider Authoring — Audit, Decisions and Status

Status: **audit complete, elevation implemented**.
Scope: the `provider author` capability — the agent-authored provider plugin flow
(`ProviderAuthoringService` + `zavorth provider author` + the interview's
`delegate_authoring` path).

Every verdict below is backed by a file:line citation in the current tree.

---

## 0. What was implemented

| Step | Status | Where |
|------|--------|-------|
| Vault custody for every credential | **done** | `ProviderCredentialResolver`, `ProviderAuthoringService`, `ExternalProviderConfigLoader`, `ProviderFactory` |
| Real contract gates (streaming, tool calling, catalog) | **done** | `UniversalProviderContractHarness.requireStreaming`, authoring loop no longer skips dimensions |
| The prompt teaches the full contract | **done** | `ProviderAuthoringPrompts` — chat, streamChat (start/delta/done) and tool calls; the contract is Zavorth's own, not a vendor API |
| Approval before publish + rollback | **done** | `ProviderAuthoringService.draft/activateAuthoredProvider/rollbackAuthoredProvider`, `ProviderAuthoringApprovalAdapter` |
| Chat-first lifecycle (approve in chat publishes) | **done** | the `approval:decided` lifecycle event routes the decision back to the candidate |
| Drafting run has a cost ceiling | **done** | `ProviderAuthoringBudgetPort` + `ProviderAuthoringBudgetAdapter` (the platform's cost guard and cost estimator) |
| Capability gate on the authored source | **done** | `ProviderAuthoringSourcePolicy` — no filesystem, child processes, sockets, dynamic evaluation, process control or environment writes |
| Slash command on every surface/channel | **done** | declared in the canonical command plane (`canonicalCommands.ts`) — the surface contract, the channel menus and the Discord manifest are projections over it |
| LLM tool visibility | **done** | `ProviderAuthorTool` (runtime tool registry), risk `dangerous`, confirmation required, draft-only by design |
| Approval card on the surfaces | **done** | `ProviderAuthoringApprovalCardSpec` (same contract as the selfmod card) |
| Command discoverability | **done** | the `providers` command advertises its subcommands; the CLI command descriptor declares its own risk and the CLI-to-registry bridge honours it |
| Discord slash manifest | **done** | `/provider-author` in the canonical command plane, operator visibility only |
| Lifecycle on the surfaces (list/approve/rollback) | **done** | the universal command and the CLI expose the full lifecycle; the agent tool drafts only |
| One provider truth per concern | **done** | the catalog owns the connection, the database owns the operational state, `ProviderConfigService` joins them on read |
| Out-of-process execution of the authored plugin | **done (verification)** | the contract harness runs in a worker process (`AuthoringHarnessRunner`), so freshly written, unreviewed code never executes in the runtime process; a published plugin still runs in-process, by design |
| Atomic, serialized publication | **done** | the promotion is a staging directory plus a rename; publications of one provider are serialized by a per-provider lock; an interrupted publication is recovered from the archived version |

### What the platform already gave us (not reinvented)

- **Token economy**: every drafting call goes through the LLM runtime, which
  already applies the prompt-cache prefix optimization, the circuit breaker and
  the failure-policy retry. The authoring loop inherits all of it.
- **Cost guard**: the budget comes from the operator's profile and autonomy
  level through the platform's cost guard; the spend is priced by the platform's
  cost estimator, so cached tokens are billed at the cached rate and a local
  model costs nothing.
- **Approval**: the decision window, the receipts, the card and the
  cross-surface resolution are the platform's; the authoring capability only
  binds them.

---

## 1. Decisions taken, and what it costs to undo them

| Decision | Alternative that was rejected | Cost to reverse |
|---|---|---|
| The vault reference is the only durable pointer; the env var is a fallback, always second | Keep the env var as the source of truth (the pre-Phase-3 model) | Low. The vault sits behind `ProviderSecretStore`; a different custody backend is a new implementation of that contract, and the reference stays a pointer, so there is no data migration. |
| The selection result carries no credential material; the boundary that needs the key looks the reference up | Carry the reference in `ResolvedProviderRuntime` (simpler, one hop) | Low. One lookup at the boundary. The invariant is worth keeping: receipts, routes and audit trails stay free of credential pointers. |
| The authored artifact is CommonJS (`index.cjs`) | Ship ESM (`.mjs`), as the first draft did | Low. The gate compiles to CJS; the loader is `require`. The reason is that a dynamic ESM import is not available in every host, and an artifact whose loader depends on the host silently disables the contract harness. |
| Authoring never publishes by itself: the loop drafts, the approval publishes | Activate immediately after a green harness (the original behaviour) | Medium. Removing the gate reverts to immediate activation, but every artifact activated while the gate existed keeps its receipt, and the harness report becomes advisory. |
| The gates cover streaming, tool calling and model discovery, and a missing `streamChat` fails | Excuse the missing dimension (the original behaviour) | Medium. Loosening a gate is a one-line change, but artifacts activated under the strict contract keep the stronger guarantee — an inconsistency to accept knowingly. |
| The agent tool may only draft; the operator command owns the lifecycle | Let the tool approve its own artifact | Low to reverse, high to keep: the approval would move from a human decision to a model decision. |
| The catalog owns the connection, the database owns the operational state, joined on read | Keep both registries independent (the pre-existing model) | Medium. The join is one method; undoing it brings back the drift where a vault-backed provider is reported as credential-less. |
| The drafting run is priced by the platform's cost guard and cost estimator | Invent a dedicated budget for the authoring feature | Low. The budget port is a thin contract; the implementation is the platform's. |
| The contract harness runs in a worker process | Run the harness in the runtime process (the original behaviour) | Medium. The worker is a real artifact of the app; the isolation is what keeps unreviewed code away from the runtime's authority. Running it in-process again would be a one-line change, and would silently give up that guarantee. |
| The publication is atomic and serialized per provider | Delete and copy the artifact, unguarded | Low. A staging directory plus a rename, and a per-provider lock. Without it, two approvals interleave the archive and a crash leaves the provider uninstalled. |
| One truth per concern, one declaration per command (the canonical command plane) | Declare the command again in the surface contract | Low. The surface contract, the channel menus and the Discord manifest are projections; a command is declared once. |


---

## 1. Verdict summary

| # | Dimension | Verdict | One-line proof |
|---|-----------|---------|----------------|
| 1 | Vault integration | **ABSENT** | `ProviderAuthoringService.ts:121-123` injects the secret into `process.env`; no `ProviderSecretStore.saveSecret` call exists in the authoring path |
| 2 | Real contract tests | **PRESENT** | `tests/services/providers/authoring/ProviderAuthoringService.test.ts` drives the full loop against a live fixture server and asserts harness + disk-loader registration |
| 3 | Real SSE / chunked streaming | **PARTIAL (not a gate)** | Harness has a `stream_chat` check, but it **auto-passes** when the plugin has no `streamChat`; the authoring fixture plugin implements only `chat()` |
| 4 | CLI / Desktop / Dashboard / Web UX | **CLI-only** | Only `ZavorthProvidersCliCommand.ts:246` and the interview delegate exist; no authoring entry point under `src/domain/surface/**` or `apps/zavorth-desktop` |
| 5 | Slash-command registration | **ABSENT** | The only `author` occurrence in `src/` is the CLI branch; no channel command catalog registers it |
| 6 | LLM tool visibility | **ABSENT** | Tool registry (`src/domain/ecosystem/tool-runtime/tools/`) exposes browser, connection, iot, os, web — no provider tool |
| 7 | Activation safety | **PARTIAL** | Strict `tsc` gate + live harness + receipt exist, but activation is automatic, the previous plugin dir is destroyed without backup, and authored code is imported in-process |

---

## 2. Detailed findings

### 2.1 Vault integration — ABSENT

`src/domain/providers/infrastructure/authoring/ProviderAuthoringService.ts:119-123`

```ts
const apiKeyEnv =
  input.apiKeyEnv || `${providerId.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}_API_KEY`;
if (input.apiKey && process.env[apiKeyEnv] === undefined) {
  process.env[apiKeyEnv] = input.apiKey;
}
```

The credential is injected into the process environment and the generated
manifest keeps only the **name** of the variable
(`ProviderAuthoringService.ts:296` — `envVars: [args.apiKeyEnv]`).

Consequence: the authored plugin is the only provider surface still bound to an
environment variable, while every other credential path moved to the AES-256-GCM
`ProviderSecretStore` in Phase 3 (`src/domain/providers/application/services/ProviderSecretStore.ts`).
The interview delegates to authoring with the raw key
(`src/domain/providers/infrastructure/interview/ProviderInterviewService.ts:401-406`),
so the Phase 3 vault write is **not** propagated to the authored plugin.

### 2.2 Contract tests — PRESENT (real, not smoke)

`tests/services/providers/authoring/ProviderAuthoringService.test.ts:128-169`
starts a real HTTP fixture server, feeds scripted LLM output, and asserts:

* `result.registered === true` and `result.harnessReport?.allPassed === true`;
* the plugin files and the `authoring-receipt.json` exist on disk;
* `loadDiskProviderPlugins(root)` reports the plugin as loaded.

`tests/services/providers/authoring/ProviderAuthoringService.test.ts:171+`
covers the fail-closed path (harness never green → no registration, no files).

`tests/e2e/ThreeAgnosticFullProgram.test.ts:205-213` exercises the same service
in a full program.

### 2.3 Streaming — the check exists but does not gate

`src/domain/providers/infrastructure/harness/UniversalProviderContractHarness.ts:194-200`

```ts
if (typeof input.provider.streamChat !== 'function') {
  // ...
  passed: true,
  details: { skipped: true, reason: 'Provider does not implement streamChat' },
}
```

The authoring loop skips two other contract dimensions outright
(`ProviderAuthoringService.ts:188-189`):

```ts
skipToolCalling: true,
skipCatalogProbe: true,
```

The authored fixture plugin implements only `chat()`
(`tests/services/providers/authoring/ProviderAuthoringService.test.ts:76-95`),
so the authoring flow can finalize a provider with **no streaming, no tool
calling and no catalog discovery** — the harness report is green anyway.

### 2.4 Surfaces — CLI only

| Surface | Entry point | Evidence |
|---------|-------------|----------|
| CLI | `zavorth provider author <id> --base-url <url> --api-key-env <ENV> --docs-file <path>` | `src/presentation/cli/commands/ZavorthProvidersCliCommand.ts:246-320` |
| Interview | `delegate_authoring` answer | `src/domain/providers/infrastructure/interview/ProviderInterviewService.ts:387-419` |
| Desktop | — | no authoring reference in `apps/zavorth-desktop/**` or `src/domain/surface/**` |
| Dashboard / Web | — | only `ProviderControlPlaneService` / `ProviderDoctorService` are exposed (`src/domain/surface/presentation/shared-surface/factory/SharedSurfaceCommandServiceFactory.ts:212-217`) — readiness, not authoring |

Discoverability gap: the CLI registry entry for the `providers` namespace
(`src/presentation/cli/registry/LazyCommandRegistry.ts:177-191`) lists flags only —
`author`, `list`, `add` and `secret` are not advertised as subcommands.

### 2.5 Slash commands — ABSENT

The only `author` token in `src/` is `subCommand === 'author'`
(`src/presentation/cli/commands/ZavorthProvidersCliCommand.ts:247`). No channel
command catalog (telegram, discord, whatsapp, slack, signal, imessage, teams,
email, instagram) registers a provider-authoring command.

### 2.6 LLM tool visibility — ABSENT

`src/domain/ecosystem/tool-runtime/tools/` exposes `browser`, `connection`, `iot`,
`os`, `web` — nothing provider-related. The only provider-related LLM affordance
is a read-only status action
(`src/domain/ecosystem/application/contracts/ZavorthActiveMissionUxContract.ts:28` —
`kind: 'provider_status'`).

### 2.7 Activation safety — PARTIAL

Present:

* strict TypeScript gate (`ProviderAuthoringService.ts:229-251`);
* staged attempts under `<providersRoot>/.authoring/<id>/attempt-<ts>`
  (`ProviderAuthoringService.ts:140-146`);
* live harness must be green before finalization (`ProviderAuthoringService.ts:194-214`);
* immutable receipt with docs hash and iteration log (`ProviderAuthoringService.ts:308-320`).

Missing:

* **no approval step** — `finalize` writes and registers automatically
  (`ProviderAuthoringService.ts:290-325`); the CLI's `--diff-form` preview exists
  for `provider add`, not for `provider author`;
* **no rollback** — `fs.rmSync(args.pluginDir, { recursive: true, force: true })`
  (`ProviderAuthoringService.ts:290`) destroys the previous plugin version with no
  backup;
* **no sandbox for authored code** — the compiled plugin is imported in-process
  (`await import(pathToFileURL(modulePath).href)`, `ProviderAuthoringService.ts:259`),
  so LLM-authored code runs with full process authority;
* the generated code is trusted for its own manifest (`args.manifest.baseUrl`,
  `ProviderAuthoringService.ts:297`) without validating the target against the
  egress policy before the plugin goes live.

---

## 3. Elevation plan

Ordered by dependency. Each step is independently shippable.

### Step 1 — Vault the authored credential (closes the last plaintext path)

* `ProviderAuthoringService` receives a `secretStore` dependency and calls
  `saveSecret(providerId, apiKey)` instead of writing to `process.env`.
* The generated manifest stores `secretRef` next to `envVars`
  (`{ secretRef, envVars: [apiKeyEnv] }`) so the plugin loader can resolve the
  key from the vault exactly like the YAML-declared providers do
  (`src/shared/config/sections/providerConfig.ts`).
* The env var stays as a **fallback** for operators that still rely on it.
* Tests: authored plugin resolves its key from the vault; no plaintext key in
  the manifest, the receipt or the plugin directory.

### Step 2 — Make streaming and tool calling real gates

* `UniversalProviderContractHarness` gains a `requireStreaming` / `requireToolCalling`
  switch; the authoring loop enables them instead of skipping.
* The `stream_chat` check must fail (not auto-pass) when the authored plugin
  has no `streamChat`, and the check must assert **SSE framing** — the plugin
  must consume `text/event-stream` chunks and emit `start`/`delta`/`done` events.
* Add a fixture that serves a real chunked SSE response and assert the authored
  plugin surfaces the same text.

### Step 3 — Human approval + rollback before activation

* Finalization moves to a *pending* state: the plugin is written to
  `.authoring/<id>/pending/` and only promoted to the providers root after an
  explicit approval.
* The previous plugin version is archived (`.bak-<ts>`) instead of deleted, and
  `zavorth provider author rollback <id>` restores it.
* The CLI prints a diff (manifest + entrypoint summary) before the approval
  prompt; `--diff-form` is reused for consistency with `provider add`.
* The base URL declared by the authored code is validated against the egress
  guard before registration.

### Step 4 — Surfaces

* Desktop/Dashboard/Web: a "Provider authoring" entry that shows the attempts,
  the harness report and an approve/reject action; the approval action reuses
  the same service seam, so no logic is duplicated in the UI layer.
* Slash command: register `/provider author` in the shared channel command
  catalog (one implementation, all channels), with the same approval gate.
* LLM tool: expose a `provider_author` tool that only **drafts** the plugin and
  returns the harness report — activation always requires the human approval
  from Step 3. The tool must never carry the credential (it references the
  provider's vault entry).

### Step 5 — Contract test suite for the elevation

* Vault round-trip for the authored plugin.
* SSE streaming assertion with a chunked fixture server.
* Approval/rollback test: pending → rejected → previous version intact.
* Surface parity test: the same authoring intent produces the same artifact
  from CLI, Desktop and the slash command.

---

## 4. Related defect found during the audit (fixed in Phase 3)

`src/domain/providers/application/services/ProviderRuntimeClientFactory.ts:59-68`
resolved the credential with `store.getSecret(resolved.providerId)` — the
provider **id** was passed where a vault **reference** is expected, so the lookup
always resolved to "no credential" (and `openai` providers failed with
`missing_key`). The factory now looks the vault reference up for the provider at
the boundary that needs the key. The selection result stays free of credential
material: `ResolvedProviderRuntime` and `ResolvedProviderRuntimeRoute` carry no
secret reference, keeping receipts, routes and audit trails clean.

The same audit surfaced a second gap: the module-level `getProviderSettings`
(the runtime port, the provider ladder and the CLI doctor path) resolved env
only, so a vault-backed provider would have been reported as credential-less. It
now resolves persisted references too
(`src/shared/config/sections/providerConfig.ts:197-243`), while the boot-time
snapshots stay env-only so the `config` <-> `Database` require cycle is not
reopened.
