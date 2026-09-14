# Configuration Governance

Zavorth configuration changes use one governed path across conversation, CLI,
dashboard and API surfaces.

## Natural language

The model does not parse or apply arbitrary configuration text. It discovers
registered settings through the Action Harness and translates the operator's
request into canonical structured arguments:

```json
{
  "setting": "trust.sandboxDefault",
  "value": "worktree"
}
```

The registry validates the setting and value with Zod before writing. Language,
synonyms and translation belong to the model-facing description and the
localization layer, not to hardcoded language lists in persistence code.

## Settings Registry

The registry lives in `src/config/configSettings.ts`. Each setting declares:

- Canonical id and storage path
- Zod value schema
- Sensitivity level
- Model-facing semantic description
- Read and write functions

The generic actions are `config.settings.list` and `config.settings.set`.
`config.settings.list` exposes the contract; `config.settings.set` is the only
generic write path.

## Sensitivity

Settings have one of two registered levels:

- `normal`: standard preview and approval flow
- `sensitive`: conversational writes require an out-of-band approval token or
  an active, time-boxed operator autonomy grant

Critical governance and secret namespaces remain protected by
`ConfigSensitivityGate` and are never covered by agent-apply autonomy.

## Approval

Sensitive conversational changes can request an approval ticket. The ticket is
stored under `data/runtime/policy/config-approval-tokens.json`; only its hash
is persisted. The operator reads the token through an out-of-band CLI or
dashboard surface and supplies it once. Tokens are bound to action, scope and
mode, expire automatically and cannot be reused.

An operator may temporarily grant sensitive-only autonomy with:

```text
zavorth config allow-agent-apply --ttl 30m
```

This never unlocks critical fields. Revoke it with:

```text
zavorth config revoke-agent-apply
```

## Audit And External Drift

Every governed write, concession, autonomy change and approval-token lifecycle
event is appended to `data/runtime/policy/config-audit.json` using a SHA-256
hash chain. `config.audit` verifies the chain and lists recent entries.

The `ConfigWatchService` stores a checksum baseline for `.zavorth/cli-config.json`.
If an editor or external process changes that file outside a governed path,
the next status, audit or governed write detects the drift and appends a
`config.external.detected` event. The event cannot identify the external actor;
it records the fact, timestamp and channel that detected it.

## Certification Matrix

The registry certification covers every registered setting across the supported
surfaces and sensitivity levels:

- Normal settings apply through conversation, CLI, dashboard and API after the
  normal preview/approval path.
- Sensitive settings are blocked from conversation without an out-of-band token
  or active operator autonomy; operator surfaces can apply them directly.
- Unknown settings and invalid enum values fail closed without writing a file.
- Every successful write creates a hash-chained audit entry.

The executable matrix lives in
`tests/certification/ConfigGovernanceCertification.test.ts`.

## Isolation Preferences

The conversational action `config.isolation.set` is a compatibility-specific
adapter for the two registered isolation settings:

- `trust.sandboxDefault`: `copy`, `worktree`, `auto`
- `trust.executionSandbox`: `auto`, `local-copy`, `container`, `microvm`

It follows the same preview, approval, audit and external-drift rules as the
generic settings registry.

## Operator Commands

These commands are optional operator controls. Conversational users normally
do not need to memorize them because the Action Harness exposes the same
contracts to the model:

```text
zavorth config unlock --field <field> --ttl 10m
zavorth config lock --field <field>
zavorth config allow-agent-apply --ttl 30m
zavorth config revoke-agent-apply
zavorth config pending-approvals
```

Use `config.settings.list` or `config.audit` in a governed conversation to
inspect the setting contract and audit state without editing files manually.
