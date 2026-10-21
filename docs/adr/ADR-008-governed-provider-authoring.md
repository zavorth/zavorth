# ADR-008: Governed provider authoring with vault-backed credentials

- Status: Accepted (implementation in progress)
- Date: 2026-10-20
- Scope: provider credential custody, the `provider author` capability, its
  exposure to slash commands, LLM tools and every surface/channel, and the
  approval gate that guards activation of LLM-authored provider plugins.

## Context

Phase 3 moved provider credentials out of `zavorth.yml` into the AES-256-GCM
`ProviderSecretStore`: `zavorth.yml` now carries only `secretRef` /
`keyPoolRefs`, and plaintext `apiKey` / `keyPool` entries are rejected at parse
time. Two paths were still outside that custody, and both are load-bearing:

1. **The authored plugin path.** `ProviderAuthoringService` injected the raw
   key into `process.env` under a derived variable name and recorded only the
   variable name in the generated manifest. The plugin therefore depended on an
   ambient environment variable, which is the last place a credential can leak
   from (process listings, child processes, crash dumps, unrelated tooling that
   inherits the environment).
2. **The control-plane runtime path.** `ProviderRuntimeClientFactory` asked the
   vault for `resolved.providerId` where a *secret reference* is expected, so
   the lookup always resolved to "no credential" and `openai` providers failed
   with `missing_key`. The reference never travelled from
   `ProviderConfig.secretRef` to the invoker.

The `provider author` capability itself was also weaker than its blast radius
demands. The LLM writes a provider adapter, the strict TypeScript gate compiles
it, the contract harness runs it, and the artifact is activated immediately:

- The harness `stream_chat` check **auto-passes** when the plugin has no
  `streamChat`, and the authoring loop additionally skipped `tool_calling` and
  `catalog_discovery`. A plugin with no streaming, no tool calling and no model
  discovery could be activated with a green report.
- Activation had no human gate and no rollback: the previous plugin directory
  was deleted with `rm -rf` and the new artifact registered immediately, and
  the LLM-authored module was imported in-process with full authority.
- The capability was reachable only from the CLI (`zavorth provider author`)
  and from the provider interview. It was not a slash command, it was not
  visible to the LLM as a tool, and it had no representation in the desktop,
  dashboard or web surfaces.

The platform already owns the right seams for all of this: a universal command
registry (`UniversalCommandRegistry`) that feeds both the slash-command surface
and the LLM tool catalog (`CommandToToolAdapter` → `ToolGroupCatalog`), a
unified approval harness (`UnifiedApprovalHarnessService` +
`ApprovalCoordinator`) that every governed mutation uses, and an approval-card
engine (`ApprovalCardEngine`) that renders the operator prompt on every
surface. Building parallel mechanisms for provider authoring would have
produced a second command system, a second approval path and a second tool
catalog — exactly the orphan layers this codebase is trying to shed.

## Alternatives considered

### A. A dedicated `provider_author` tool and slash command outside the universal registry

Rejected. It would have duplicated the registry, the tool catalog and the
exposure profile, and the capability would have been invisible to every
surface that already consumes the universal registry (agent chat, desktop, CLI
fast path, channels).

### B. Keep the environment variable as the only credential source for authored plugins

Rejected. It keeps a plaintext credential outside the vault, contradicts the
Phase 3 objective ("zero API keys outside the encrypted store"), and the
variable name alone carries no way to revoke the credential. It remains
supported as an explicit **fallback** for operators who manage credentials
externally.

### C. Execute the authored plugin in a sandboxed subprocess

Rejected for this increment: the plugin contract returns a live provider
instance to the harness, and a subprocess boundary would change the plugin
contract itself. The security guarantee is instead provided by the approval
gate (nothing activates without an operator decision) plus the existing egress
guard, and the sandbox boundary is recorded as a follow-up.

### D. Keep the harness checks lenient and rely on the review step

Rejected. A green report that silently skipped three of its dimensions is
worse than no report: it certifies something that was never tested. The gates
become real, and the fixture proves them with a chunked SSE response.

## Decision

### 1. Credential custody

- **Every** provider credential is resolved through the vault. The vault
  reference is the only durable pointer; the environment variable is a
  documented fallback for operators who provision secrets outside Zavorth, and
  it is resolved *after* the vault, never before.
- The authored plugin manifest carries `secretRef` next to its `envVars`, and
  the runtime resolves vault first, environment second.
- The selection result carries no credential material. `ResolvedProviderRuntime`
  and `ResolvedProviderRuntimeRoute` stay free of secret references, so
  receipts, routes and audit trails cannot leak them; the boundary that needs
  the key (the runtime client) looks the reference up for the provider at the
  moment of use. The provider id is never a secret reference.
- Providers registered through the YAML/interview path are mirrored into
  `provider_config.secret_ref`, so the control-plane runtime and the provider
  ladder read the same credential.
- Rotating a credential deletes the superseded vault entry: no orphan secrets.

### 1b. The authored artifact is CommonJS

The strict gate compiles the authored plugin to CommonJS and the artifact ships
as `index.cjs`. A dynamic ESM import is not available in every host the
authoring loop runs in (the sandboxed test runtime refuses it), and an artifact
whose loader depends on the host silently disables the contract harness — the
capability would look alive while proving nothing. `.cjs` is unambiguous
regardless of the nearest `package.json`.

### 2. Provider authoring is a governed universal command

- The capability is expressed as a `UniversalCommandDescriptor`
  (`provider.author`), registered in the universal command registry. That
  single registration makes it reachable as a slash command on every surface
  and channel, and exposes it to the LLM as the tool `provider_author` through
  the existing `CommandToToolAdapter` → `ToolGroupCatalog` pipeline, with its
  risk level and approval requirement carried by the descriptor.
- The descriptor declares `riskLevel: 'sensitive_approval_required'` and
  `requiresApproval: true`. The CLI→registry bridge stops hard-coding
  `safe_mutation` for every command and honours the declared risk, so the
  approval requirement travels with the capability instead of being
  re-implemented per surface.
- **Authoring never activates.** The authoring loop produces a *candidate*
  artifact plus a harness report; activation is a separate, approval-gated
  step. The LLM tool may draft and report, but activation always requires an
  operator decision through the unified approval harness, rendered by the
  approval-card engine on whichever surface is present.

### 3. The contract harness gates what it claims to gate

- `stream_chat`, `tool_calling` and `catalog_discovery` are mandatory for the
  authoring path. A plugin that does not implement `streamChat` fails the
  gate instead of being silently excused.
- The streaming check asserts real chunked SSE: the fixture server answers with
  `text/event-stream` chunks and the check requires the provider to surface
  `start`/`delta`/`done` events from those chunks.
- The gate is fail-closed: an exhausted iteration budget produces no
  artifact.

### 3b. The authored source is capability-checked before it runs

An authored plugin may talk to one HTTP endpoint and read the credential
environment variable. Anything that grants process authority — the
filesystem, child processes, raw sockets, dynamic evaluation, process control,
environment writes — is refused before the source is compiled or loaded. The
violations are fed back to the agent, so a refusal is a repairable instruction
rather than a dead end. The published artifact is additionally validated as a
regular file inside the plugin directory, reusing the platform's own entrypoint
guardrail.

### 3c. One truth per concern across the provider registries

The catalog owns the *connection* (base URL, credential reference, declared
model); the database owns the *operational state* (enabled, whether a key is
required, the model pin the control plane forces). The two are joined on read:
a provider the operator registered in the catalog is visible to the runtime
even when it was never persisted, and a persisted row that lost its credential
reference recovers it from the catalog. Without the join the registries drift
and a vault-backed provider is reported as credential-less.

### 3d. The operator drives the lifecycle; the agent only drafts

The universal command is operator-facing and covers the whole lifecycle
(draft, list, approve, rollback). The runtime tool is agent-facing and may
only draft: an agent can never approve its own artifact.

The approval decision is the publication trigger: the platform's
`approval:decided` lifecycle event carries the decision, and the authoring
adapter routes it back to the candidate it belongs to. Approving in the
conversation publishes the provider; denying leaves it unpublished. No second
command is needed, and the decision carries the platform's receipt.

### 3e. The drafting run is priced by the platform

Drafting calls a real model, so the run has a ceiling: the cost guard
resolves the budget from the operator's profile and autonomy level, and the
cost estimator prices the usage the model reported (cached tokens included).
The loop stops when the budget is exhausted, and nothing is published.

The token economy itself is inherited rather than reinvented: every drafting
call goes through the LLM runtime, which already applies the prompt-cache
prefix optimization, the circuit breaker and the failure-policy retry.

### 3f. The authored contract is Zavorth's own, and the prompt teaches all of it

The plugin contract is the platform's provider contract — the same shapes every
built-in provider implements — not any vendor's API. The prompt states that
explicitly and teaches the complete surface: `chat`, `streamChat`
(`start`/`delta`/`done`) and tool calls. A prompt that taught an incomplete
contract would make the mandatory gates unsatisfiable.

### 4. Activation is reversible

- The previous artifact of a provider is archived, not deleted, and
  `provider author rollback <id>` restores it.
- The authored artifact is written to a pending location first. It is promoted
  to the providers root only when the approval is granted.

## Consequences

### Positive

- One credential custody rule for every provider, including authored ones.
- The authoring capability becomes reachable from every surface and channel
  and from the LLM, without a single new subsystem.
- A green harness report now means the plugin was exercised for streaming,
  tool calling and model discovery.
- Activation of LLM-authored code always passes through the platform's own
  approval path, with a receipt and a rollback.

### Negative

- Authored plugins must implement streaming, tool calling and model discovery
  to pass the gate. Some providers genuinely do not support them; those
  plugins are rejected rather than activated with caveats. The gate is
  configurable per provider in a follow-up, at the cost of weakening the
  default guarantee.
- The approval step adds latency and a human in the loop to a flow that used
  to be a single command.
- The CLI→registry bridge becomes risk-aware: a command can now declare that
  it needs approval, which the bridge must honour for every surface.

### Neutral

- The environment variable fallback keeps legacy setups working, so the
  migration is not forced on operators who manage secrets externally.

## Cost of reversal

| Decision | Cost to reverse |
| --- | --- |
| Vault-first credential resolution | Low. The vault is behind `ProviderSecretStore`; a different custody backend is a new implementation of that contract. The reference stays a pointer, so no data migration is needed. |
| Authoring as a universal command | Low. The descriptor is one registration; removing it removes the capability from the slash/tool surfaces without touching the authoring engine. |
| Mandatory harness gates | Medium. Loosening a gate is a one-line contract change, but artifacts activated under the strict contract keep their stricter guarantee — an inconsistency that must be accepted knowingly. |
| Approval-gated activation | Medium. Removing the gate reverts to immediate activation, but any artifact activated while the gate existed stays auditable through its receipt. |

## Date and author

- Date: 2026-10-20
- Author: Zavorth architecture review (provider authoring increment)
