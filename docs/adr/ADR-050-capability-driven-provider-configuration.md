# ADR-050: Provider configuration is capability-driven, not LLM-specific

- **Status:** Accepted
- **Date:** 2026-12-02
- **Author:** Zavorth engineering
- **Scope:** `system_config` provider subsystem, provider records, speech/realtime selection, Meeting voice configuration

## Context

The runtime and the Desktop provider screen already understand more than chat models: text, image, audio, video, local runtimes, and speech providers. The Meeting speech adapters already declare `meeting.pcm16WavInput` and `meeting.pcm16WavOutput`.

The self-configuration subsystem used by the agent (`ProvidersConfigSubsystem`) does not. Its record is `defaultModel`, `baseUrl`, `apiKey`, `enabled`, and `metadata`. It has no roles, no model-level capabilities, and no way to express that a provider supplies transcription, speech synthesis, realtime voice, embeddings, images, or a domain-specific capability such as Meeting PCM16 audio.

That gap has two consequences:

1. The agent cannot configure speech or realtime providers through `system_config`, even though the runtime supports them.
2. Meeting voice configuration lives outside the provider hub, so it cannot reuse the provider connection, credential, and readiness path that every other capability uses.

The goal is not to add Meeting fields to the provider subsystem. The goal is to make the provider subsystem model any capability, with Meeting as one consumer.

## Decision

### 1. Provider records describe roles and capabilities, not one modality

`ProviderRecord` gains:

- `roles: string[]` — what the provider supplies, for example `llm`, `embedding`, `stt`, `tts`, `realtime`, `image`, `video`, `rerank`, or a deployment-defined role.
- `capabilities: string[]` — provider-level capability identifiers, for example `meeting.pcm16WavInput`.
- `models: ProviderModelRecord[]` — optional per-model records with `id`, `roles`, `capabilities`, and `default`.

`defaultModel` remains as a compatibility alias for the existing LLM path. New consumers resolve by role and capability, not by provider ID or `defaultModel`.

### 2. Roles and capabilities are open strings

The schema validates shape, not a closed union: non-empty strings, unique within their array, and bounded in length. Built-in constants document common values, but a new provider or capability does not require a code change to be stored.

This is the same principle as Plugin OS capability metadata and the Adapter Fabric: the consumer asks for the capability it needs, and the provider declares whether it supplies it.

### 3. Configuration is explicit and replace-on-set

`system_config` accepts `roles`, `capabilities`, `models`, and `metadata` in addition to the existing fields. When an array is provided, it replaces the previous array; omitted fields are preserved. Unknown fields fail validation instead of being silently ignored.

Validation rejects malformed arrays, duplicate values, empty strings, non-object metadata, and models without an `id`. Secrets remain represented by `apiKeyConfigured`; raw keys are never returned in snapshots or descriptions.

### 4. Consumers resolve by capability

- LLM routing keeps using the existing model path.
- Speech transcription resolves `stt` plus `meeting.pcm16WavInput`.
- Speech synthesis resolves `tts` plus `meeting.pcm16WavOutput`.
- Realtime voice resolves `realtime`.
- Meeting configuration stores provider IDs, not duplicated credentials.

The Adapter Fabric remains the resolver for registered speech adapters. The provider subsystem becomes the governed configuration source that names those providers.

### 5. Chat-first configuration

The agent configures providers through `system_config`, with the existing proposal, approval, apply, snapshot, and receipt path. No provider-specific settings screen is required. The Desktop provider screen remains the human-friendly view over the same records.

## Consequences

- The agent can configure LLM, speech, realtime, embedding, image, and future providers through one typed path.
- Meeting voice configuration can live in the normal provider connection flow instead of a Meeting-specific key screen.
- The subsystem must preserve older persisted records and older callers that only send `defaultModel`.
- Capability names must be documented where consumers define them; the subsystem does not guess semantics from a provider name.
- Regression tests must cover role/capability round-trips, replacement semantics, validation failures, snapshot/restore, and backward compatibility with legacy records.
