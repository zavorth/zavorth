# App Script Execution

P0-c provides a governed, adapter-based path for running an application's own
scripting interface without requiring mouse clicks. It does not contain a
list of preferred applications and it does not guess a target from free text.
The model or operator selects a registered adapter explicitly.

## Model

```text
operator/model chooses adapter + script
              |
              v
     AppScriptAdapterRegistry
              |
              v
     preview -> approval -> execute
              |
              v
     sandbox/host adapter + receipt
```

An adapter declares its target kinds (`application`, `website`, `cli` or
`unknown`), supported languages, and whether live execution is allowed. New
apps, sites or runtimes are added as adapters; the core does not need to know
their brand or UI.

## Governance

- Preview is the default and starts no process.
- Live execution requires explicit operator approval.
- The existing `SecurityPolicyBroker` evaluates the live boundary.
- Execution results are stored in `.zavorth/receipts/app-script.json`.
- Unknown adapters, missing scripts and adapters that do not allow live runs
  fail closed.
- A failed or unavailable adapter never claims that work happened.

## Generic Command Adapter

The service can register a user-selected executable at runtime:

```typescript
const adapter = service.registerCommandAdapter({
  executable: process.execPath,
  language: 'javascript',
  targetKinds: ['application', 'cli'],
});
```

The same contract can represent a Blender Python runner, an `ffmpeg` pipeline,
an OpenSCAD CLI, a browser-side script adapter, or a user-created runtime.
Those are capabilities, not hardcoded product assumptions.

## Voice

Speech-to-speech is also optional. The classic STT -> agent -> TTS path remains
the default. When the operator explicitly enables a configured S2S endpoint,
the native PCM duplex path can send one audio turn in and play one audio reply
out. Missing configuration or provider failure falls back to the classic path.
