# ADR 0009 — Voice checks live in the unified doctor; the CLI voice command is retired from the registry

- Status: accepted (Fase 2 "Flow" — Passo 4: shell integration, doctor, tests)
- Date: 2026-11-12
- Author: voice island work (`feat/voice-island-desktop-step1`)

## Context

ADR-0006 bound the voice dictation to the Electron main process, ADR-0007 gave
the island its renderer surface, and ADR-0008 exposed the voice as a
`system_config` subsystem so the agent can change it by talking. What remained
was the CLI surface and the final tests.

Two things did not survive contact with the code:

1. **`zavorth voice doctor` duplicated the unified doctor.** The CLI voice
   command had its own `voiceDoctor()` that checked TTS, Whisper, model and
   microphone — exactly the same checks the `ZavorthUnifiedDoctorService`
   already runs under the `voice` category (TTS, STT, local recognizer,
   consent per capability, paste, receipts). Two sources of truth about voice
   readiness is a drift waiting to happen.

2. **The `voice` command in the CLI registry routed to a voice-specific
   handler.** The agent reaches voice through `system_config` · `voice-dictation`
   (ADR-0008), not through a CLI command. The CLI `voice` command is a
   human-facing surface for direct voice control — status, speak, listen,
   consent — and it is orthogonal to the meta-tool. Keeping it in the registry
   implied it was a first-class agent-reachable command, which it is not.

## Alternatives considered

1. **Keep `case 'doctor'` in `ZavorthCliVoiceCommand.ts`.** Rejected: the
   unified doctor already owns voice checks, and `ZavorthCliVoiceCommand.voiceDoctor`
   would diverge from it. A remediation that names a CLI command the operator
   cannot run is a lie about the path — the doctor surface already tells the
   operator to grant consent from the island.

2. **Remove the entire `voice` command from the CLI.** Rejected as too
   aggressive: `zavorth voice status`, `speak`, `listen`, `consent`, `arm`,
   `disarm` are useful human-facing surfaces. Only the routing through the
   CLI registry and the `doctor` subcommand are removed.

3. **Keep `voice` in the registry but mark it deprecated.** Rejected: a
   deprecation warning still implies the command is an active part of the
   surface. Removing the routing is clearer — the handler file still exists
   for direct use, but the CLI no longer dispatches to it.

4. **Run E2E and agent conversation tests against a real desktop.** Rejected:
   no microphone, no whisper binary and no Electron display are available in
   CI. The tests prove the flow with in-memory owners and a mocked tool
   runtime — the same boundary the bridge crosses in production.

## Decisions

### D1 — Remove `case 'doctor'` from `ZavorthCliVoiceCommand.ts`

The `voiceDoctor` function and its `case 'doctor'` branch are removed. Voice
checks live only in `ZavorthUnifiedDoctorService`, which already reports TTS,
STT, local recognizer, consent per capability, paste and receipts under the
`voice` category. The `fs` import that only `voiceDoctor` needed is removed
too, along with the unused `LocalVoiceTTS` type import.

### D2 — Remove the `voice` command routing from `ZavorthCliRegistry.ts`

The `handleZavorthCliVoiceCommand` routing (and the `commandName === 'voice'`
entry in the `isSlow` list) are removed from `ZavorthCliRegistry.ts`. The
handler file `ZavorthCliVoiceCommand.ts` is kept for direct use, but `zavorth
voice` is no longer dispatched by the CLI command registry.

The `voice` subcommands (status, speak, read, stop, listen, arm, disarm,
consent) remain available through the handler for operators who call it
directly; they are simply not part of the agent-reachable command surface.

### D3 — E2E test: voice island end-to-end

`tests/e2e/voice-island.e2e.test.ts` proves the full flow:

1. The operator changes the hotkey through the agent — the chat-first bridge
   classifies the turn and dispatches `system_config` with
   `subsystemId: 'voice-dictation'`, `action: 'set_hotkey'`.
2. The `VoiceDictationSubsystem` validates and applies; the hotkey service
   persists the override.
3. The effective combo is what the desktop bridge would register with the OS.
4. A consent grant flows through the same subsystem (`grant_consent`).
5. The agent routes a natural voice turn through `system_config` and the
   receipt lands in the proof ledger.

The test uses in-memory owners so it runs without a microphone, whisper or
Electron — the same boundary the bridge crosses in production.

### D4 — Agent conversation test

`tests/agent/voice-tools.conversation.test.ts` proves that natural voice
turns reach the canonical meta-tool:

- "qual é o status da voz?" → `system_config` · `get` · `voice-dictation`
- "qual é o atalho da ditação?" → `system_config` · `get` · `voice-dictation`
- "mude o atalho da ditação para X" → `system_config` · `configure` · `set_hotkey`
- "autorize a voz para capturar o microfone" → `system_config` · `configure` · `grant_consent`

Each mutation dispatches through `toolRuntime.executeTool('system_config', ...)`
and writes a receipt to the proof ledger.

## Consequences

### Positive

- One source of truth for voice readiness: the unified doctor.
- The CLI registry no longer implies `voice` is an agent-reachable command;
  the agent reaches voice through `system_config` · `voice-dictation` (ADR-0008).
- The E2E and agent conversation tests prove the voice meta-tool flow end to
  end without needing a microphone or Electron.
- No dead code: the `fs` and `LocalVoiceTTS` imports that only `voiceDoctor`
  needed are removed.

### Negative

- `zavorth voice doctor` no longer works. Operators use `zavorth doctor`
  (the unified doctor) instead, which already covers voice under its `voice`
  category.
- The CLI `voice` command is still present in `ZavorthCliVoiceCommand.ts` but
  no longer routed by the registry; direct callers still work, but the command
  is effectively retired from the CLI surface.
- The test ratchet required adding one replacement test (the `doctor` test
  was replaced with a "no longer exposes voice doctor" test) so the test count
  does not decrease.

### Neutral

- The handler file and its existing subcommands (status, speak, listen,
  consent, arm, disarm) are untouched.
- The desktop shell (`WorkspaceShell.tsx`) and the hotkey registration
  (`hotkeyBridge.registerAll()`) were settled in Steps 2 and 3 and are not
  changed here.

## What this ADR does not decide

- The island as a window of its own and the `island.toggle` shortcut (a later
  step).
- The doctor surface for the dictation in the new desktop (a later step).
- Whether `zavorth voice` is fully removed from the CLI in a future release;
  this step only removes it from the command registry routing.

## Challenge questions

**A.1 — What real problem does this step solve?** Without it, `zavorth voice
doctor` and the unified doctor could disagree about voice readiness, and the
CLI registry implied `voice` was an agent-reachable command when it is not.

**A.2 — Is there a simpler solution?** Keeping both doctors. It is fewer lines
but it is a second truth about voice readiness — exactly the drift this
effort forbids.

**A.3 — Is the complexity premature?** This step removes code, it does not add
complexity. The tests are the only addition, and they prove the boundary the
bridge crosses in production.

**B.4 — Light case.** The operator runs `zavorth doctor`: the unified doctor
reports voice TTS, STT, local recognizer, consent and receipts — one report,
one truth.

**B.5 — Extreme case.** The operator runs `zavorth voice doctor`: it no
longer exists; the help text points elsewhere, and the operator uses the
unified doctor instead. No crash, no silent wrong answer.

**B.6 — Malformed input.** The E2E test uses an in-memory hotkey storage and
consent service; an invalid accelerator is refused by the subsystem before it
reaches the desktop bridge.

**C.7 — Interfaces that allow swapping any component.** The E2E test injects
in-memory owners for readiness, consent and hotkeys. Another storage, another
consent service, another recognizer: the test and the subsystem do not change.

**D.8 — What does the user see?** `zavorth doctor` shows one voice report.
`zavorth voice doctor` is gone. The agent changes the voice by talking in the
chat, and the receipt proves it.

**E.9 — What is being omitted?** Full removal of the `voice` CLI command, the
island window, `island.toggle`, and the desktop doctor surface are explicitly
out of this step.
