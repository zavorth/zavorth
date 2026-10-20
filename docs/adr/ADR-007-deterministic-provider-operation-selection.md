# ADR-007: Deterministic provider selection per operation

- Status: Accepted (implemented in `14e4d0c16`)
- Date: 2026-10-20
- Scope: provider/model resolution for every AI operation (`text`, `image`,
  `video`, `speech`, `transcription`, `music`, `embedding`)

## Context

Provider selection used to be a single global choice. That is correct for
chat and wrong for everything else: a workspace may use one vendor for text,
another for image generation, a local model for embeddings, and a different
vendor for speech synthesis and transcription. A global provider forces
operators to either overload one vendor or mutate configuration between
calls.

The previous ladder also had softer failure modes. A missing model could be
filled from an unrelated default, a stale legacy field could win by accident,
and the literal value `auto` could be mistaken for a provider id. Those
behaviours make a run non-reproducible: the same command can resolve to a
different target after an unrelated edit.

This ADR records the selection contract implemented by
`ProviderOperationSelection` and `ProviderResolutionLadderService`.

## Decision

Provider selection is **per operation**, not global. An operation is the
unit of selection because it is more precise than a modality:

| Operation | Accepted model modality |
| --- | --- |
| `text` | `text` |
| `image` | `image` |
| `video` | `video` |
| `speech` | `audio` |
| `transcription` | `audio` |
| `music` | `audio` |
| `embedding` | `embedding` |

`speech` and `transcription` intentionally share the `audio` modality but
remain distinct operations: synthesis and recognition are different
contracts and may use different vendors.

### Precedence

For the requested operation, the first explicit rung wins:

1. **Operation-scoped CLI override** — `--provider-<operation>` and
   `--model-<operation>`.
2. **Process environment** — `LLM_PROVIDER` / `ZAVORTH_DEFAULT_PROVIDER`
   and `LLM_MODEL` / `ZAVORTH_DEFAULT_MODEL`. Text only.
3. **Workspace configuration** — `agent.providers.<operation>` in
   `zavorth.yml`.
4. **Legacy text configuration** — `agent.provider` or `providers.default`,
   with `agent.model` as the model. Text only. The literal `auto` is not a
   provider id and is skipped.
5. **Agent profile** — profile provider/model. Text only.

The generic `--provider` / `--model` flags remain supported as text
aliases. If a generic text override and an operation-scoped text override
are both present and disagree, resolution fails with
`ProviderSelectionError('INVALID_SELECTION')` instead of silently picking
one.

### Selection declaration

`agent.providers.<operation>` accepts:

```yaml
agent:
  providers:
    text: "openai/gpt-4.1"
    image:
      provider: "google"
      model: "gemini-2.5-flash-image"
    embedding: "local-embeddings"
```

- Short form: `"provider/model"`.
- Long form: `{ provider, model? }`.
- A provider-only declaration is valid. It resolves the provider's declared
  default model for the operation.
- A provider-only declaration with no declared default fails with
  `MODEL_REQUIRED`; it never invents a model.

Provider ids, aliases and route ids are resolved through the provider
integration registry. A provider that exists only in the dynamic catalog is
supported for `text` and requires an explicit model. An unknown provider
fails with `PROVIDER_NOT_FOUND` and suggestions.

### Resolution invariants

- **No automatic provider.** There is no `auto`, cheapest, fastest, or
  "first healthy" fallback. The operator's declaration is authoritative.
- **No automatic model.** Missing models fail closed. A model that is not
  declared for the selected provider fails with `MODEL_NOT_DECLARED` unless
  the route explicitly declares passthrough models.
- **No cross-vendor fallback.** A failure for the selected provider is
  reported for that provider; the ladder does not retry another vendor.
- **Operation compatibility is checked before credentials.** If a provider
  cannot perform the requested operation, the operator sees
  `OPERATION_UNSUPPORTED` with the supported operations, not a misleading
  credential error.
- **Credentials are checked after selection.** A selected provider with no
  API key and no key pool fails with `ProviderResolutionError` unless the
  provider is local/direct or the caller explicitly requests a
  selection-only resolution.
- **Determinism.** The same inputs (CLI options, environment, `zavorth.yml`,
  profile) produce the same provider/model pair and the same error code.

### Error contract

`ProviderSelectionError` carries a stable `code` and structured `details`:

- `INVALID_SELECTION` — malformed declaration or conflicting overrides.
- `SELECTION_REQUIRED` — an operation was requested without a declaration.
- `PROVIDER_NOT_FOUND` — unknown provider, with suggestions.
- `OPERATION_UNSUPPORTED` — provider does not declare the operation, with
  `supportedOperations`.
- `MODEL_REQUIRED` — provider-only declaration with no declared default,
  with model suggestions.
- `MODEL_NOT_DECLARED` — explicit model not declared by the route, with
  suggestions.

`ProviderResolutionError` (`PROVIDER_RESOLUTION_FAILED`) is reserved for
missing-rung and credential failures. Callers must surface these errors;
they must not catch them and substitute a different provider.

## Alternatives considered

### One global provider with per-operation model pins

Rejected. It cannot represent different vendors per operation without
rewriting global state, and it makes cross-vendor routing a special case.

### `auto` selection with health-based fallback

Rejected. Health is time-dependent, so runs become non-reproducible. It also
hides authorization and billing changes. Operators may implement routing
above this layer if they need it, but the core remains explicit.

### Modality-only selection

Rejected. `speech` and `transcription` would collapse into one choice even
though they are different contracts.

### Silent model defaulting

Rejected. Defaulting to an unrelated model can send data to a vendor the
operator did not select and can fail at request time with a confusing error.
`MODEL_REQUIRED` surfaces the missing decision at resolution time.

## Consequences

- Every caller must name the operation it is resolving. The default remains
  `text` for backward compatibility, but non-text paths must pass
  `operation`.
- CLI surfaces expose per-operation flags and must reject conflicting
  generic/operation-scoped overrides.
- Configuration validation and docs must describe `agent.providers` as the
  canonical per-operation surface; legacy global fields are text-only
  compatibility rungs.
- Tests must cover each rung, each error code, operation/modality
  compatibility, and the no-fallback invariants.
- Credential storage is orthogonal. Moving plaintext keys to a vault must
  preserve this selection contract; the selected provider's credential
  reference is resolved after the ladder chooses the target.

## Verification

- Unit tests: `tests/domain/providers/application/services/ProviderOperationSelection.test.ts`
  and `ProviderResolutionLadderService.test.ts`.
- Characterization tests:
  `ProviderResolutionLadderService.characterization.test.ts`.
- Config tests: `tests/shared/config/modelsConfig.test.ts`.
- CLI tests: `tests/cli/ProviderOperationFlags.test.ts`.
