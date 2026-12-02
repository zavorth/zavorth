# ADR 0006 — The voice island binds to the runtime in the Electron main process

- Status: accepted (Fase 2 "Flow" — Passo 1: bridge, IPC and composition root)
- Date: 2026-11-11
- Author: voice island work (`feat/voice-island-desktop-step1`)

## Context

The dictation core exists and is proven: ADR-0003 decided that the core owns
consent, scope, silence and the receipt, ADR-0004 decided that the ports are
bound to the real infrastructure, and ADR-0005 decided that the Electron host
is a legitimate host of the runtime and that the microphone closes when the
capture ends, not when the transcription does.

The host that will carry the voice island is the **new desktop**
(`apps/zavorth-desktop`). It had no voice at all: no microphone path, no
consent surface, no shortcut, no runtime binding. Step 1 of the voice island
plan is the bridge — Electron, IPC and composition root — and it is the gate
the island feature (Step 2 and beyond) depends on.

Four things in the plan did not survive contact with the code, and this ADR
settles them:

1. The plan placed the composition root in the **renderer**. The renderer
   never touches Node or Electron directly; it owns the microphone and the
   presentation, nothing else.
2. The plan offered an island shortcut (`island.toggle`) with no island to
   toggle. A shortcut that has no handler is a lie about what the product can
   do.
3. The plan left the **runtime root** ("where the consent and the receipts
   live") implicit. The desktop and the runtime are two processes with two
   working directories, and a proof written where nobody looks for it is not
   a proof.
4. The plan did not say how the **project vocabulary** reaches the recognizer.
   ADR-0005 registered this gap explicitly (the scope was decided by the
   gateway, which the main process does not have). It has a solution: the
   memory plane already answers the scope of an operation that has no session
   anchor.

The legacy desktop (`apps/zavorth-desktop-legacy`) proved the shape of this
path. It is retired, and its files were not copied: the new desktop has its
own contracts, its own bridge conventions and its own operator identity.

## Alternatives considered

1. **Composition root in the renderer.** Rejected: the renderer would need
   the runtime modules (Node), the filesystem (consent, receipts) and the
   operating system (clipboard, paste). It would also put the decision where
   the presentation lives, which is the seam the desktop forbids.
2. **Reimplement the dictation in the desktop.** Rejected: the rule of the
   effort is that every surface that speaks voice goes through the same core.
   A second implementation is a second truth about consent, about the
   recognizer and about the receipt.
3. **Static import of the runtime modules.** Rejected: the Electron project
   compiles with a `rootDir` that does not contain the repository runtime. A
   static import would drag the runtime into the desktop's type check and
   break its build — the reason the legacy used a runtime `require`, and the
   reason the bundler still ships the code inside the application.
4. **Copy the legacy's voice files.** Rejected: the copy would carry the
   legacy's IPC surface, its operator id (`cli-operator`) and the island
   window assumptions of a shell that is being replaced.
5. **Declare the hotkey actions twice — in the main process and in the
   renderer.** Rejected: two lists drift, and the operator would be offered a
   shortcut the process cannot honour.

## Decision

### D1 — The composition root lives in the Electron main process

`electron/bridge/VoiceDictationRuntime.ts` is the one place where the
dictation meets the machine. It loads the runtime modules, binds the ports and
hands the host a session. The renderer sends frames and receives phases; it
never decides anything about the dictation.

### D2 — The runtime is loaded with a literal runtime `require`

The runtime modules are resolved at runtime from literal paths
(`require('../../../../src/...')`), and the shapes the desktop depends on are
declared locally. The bundler resolves the literal paths and ships the code
inside the application — the bundle carries the composition, the audio
adapter, the surface adapter, the paste bridge, the consent service and the
scope provider.

### D3 — Every machine dependency is a port

The audio port, the surface port, the clipboard, the paste keystroke, the
scope reader, the runtime module loader and the operating system's shortcuts
are all declared as shapes the desktop owns. The bridge is therefore provable
in a plain node environment: the tests run without booting Electron, and the
consent, the state machine, the frame validation and the hotkey resolution are
proven as behaviour, not as mocks of the framework.

### D4 — The hotkey registry in the shared contract is the source of truth

`ISLAND_HOTKEY_REGISTRY` lives in `IpcContracts.ts`, beside the channels and
the payloads, and the action type is derived from it
(`keyof typeof ISLAND_HOTKEY_REGISTRY`). An action exists only when it has a
handler: `island.dictate` exists now because the dictation exists;
`island.toggle` arrives with the island, in Step 4, as one registry row.

### D5 — An override replaces the defaults, and only the bridge's own combos are released

The override of a hotkey is **exclusive**: a valid override replaces the
built-in candidates entirely, so rebinding away from a chord releases it. The
overrides are persisted under the Electron `userData` directory
(`island-hotkeys.json`), read tolerantly — a broken file reads as no
overrides — and written sanitized: only known actions with valid
accelerators survive. The cleanup unregisters only the combos the bridge
registered itself.

### D6 — The runtime root is one ladder

The consent grants and the receipts must land where the runtime keeps its own
state. The root is resolved by a single ladder, written in one place
(`VoiceRuntimeRoot.ts`): the `ZAVORTH_PROJECT_ROOT` override, then the source
checkout, then the canonical install, then the profile home. The resolver
answers nothing when it knows nothing, and the runtime resolves its own root
in that case.

### D7 — The operator identity is `desktop-operator`

The consent is per capability and per operator, so the desktop needs a stable
identity of its own. The grants the operator gives in the desktop are the
grants the desktop asks about, and they survive the process.

### D8 — The project vocabulary reaches the recognizer

The composition injects the scope reader of the memory plane
(`memoryScopeProvider()`), which answers the scope of an operation that has no
session anchor: the active project of the profile, or the personal scope. The
vocabulary of the project therefore reaches the recognizer from the desktop,
and the receipt records the scope the text came from. This closes the gap
ADR-0005 registered.

### D9 — The IPC boundary validates what crosses it

A frame is accepted only when it is a `Uint8Array` (or an array of bytes) of
at most 1 MiB; anything else is refused without reaching the core. A consent
grant must name a capability, and an unknown capability is refused by the
runtime's own consent owner.

### D10 — The phases carry codes and content, never sentences

The phase contract carries `listening`, `waveform`, `capture-ended`,
`transcript` and `result`, with the status, the transcript and the list of
capabilities the runtime found missing. The copy belongs to the surface that
shows it: a surface that speaks many languages cannot show an English
sentence the runtime happened to write. The error is the exception — the
runtime owns it and it carries the recipe.

### D11 — The bridge asks for "the voice window", not for a window

The phases and the microphone commands are published to a window obtained
through a port (`getVoiceWindow`). Until the island exists (Step 4), that
window is the main window; when the island arrives, it becomes the island's
window, and the bridge does not change. The capture lifecycle stays with the
machine: the renderer closes the microphone when the capture ends, and the
result phase remains the terminal safety net.

## Consequences

### Positive

- The new desktop can dictate: the shortcut opens the capture, the renderer
  captures, the runtime decides, the receipt proves.
- Every voice surface goes through the same core — the desktop did not grow a
  second implementation of the dictation.
- The bridge is provable without Electron: 61 tests cover the state machine,
  the frame validation, the consent, the hotkey resolution, the runtime root
  and the composition wiring.
- The project vocabulary reaches the recognizer, and the receipt records the
  scope.
- The shortcut list cannot drift: the renderer, the main process and the
  persistence all read the same registry.

### Negative

- The runtime is inside the desktop bundle, which makes the main bundle
  larger (about 2.2 MB). That is the price of running the core in the host
  process, and it is the same trade the legacy made.
- The runtime modules are reached through a runtime `require`, so the desktop
  does not type-check them: the shapes the desktop depends on are declared
  locally and the boundary is checked by the tests.
- The desktop declares `@zavorth/config/*` in its Electron `tsconfig` so the
  bundler can follow the runtime's own alias into the bundle.
- The voice window is the main window until the island exists. A dictation
  started from the shortcut reaches the renderer that is open — which is the
  honest interim, not the final shape.

### Neutral

- No command was added: the dictation is driven by a shortcut and by the
  surface, never by a slash command.
- The consent is granted where the dictation happens, one capability at a
  time, and the runtime names the capabilities that are missing.
- The phase contract and the channel names are additive; no existing channel
  changed.

## What this ADR does not decide

- The island itself: its window, its presence, its view of the dictation and
  the `island.toggle` shortcut (Step 4).
- The renderer feature: the store, the React surface and the meta-tools that
  let the agent read the voice state (Steps 2 and 3).
- The doctor surface for the dictation in the new desktop (Step 4).

## Challenge questions

**A.1 — What real problem does this step solve?** The dictation core is
proven and the legacy host is retired: without this bridge the new desktop
cannot dictate at all, and the island has nothing to draw.

**A.2 — Is there a simpler solution?** A script in the Electron main process
that captures, transcribes and pastes. It would decide provider, scope and
consent on its own — a second truth about voice, with no receipt.

**A.3 — Is the complexity premature?** The ports are thin and each one has a
single owner. The complexity that matters (the core deciding, the host
driving) was decided in ADR-0003, ADR-0004 and ADR-0005; this step is
translation.

**B.4 — Light case.** The operator presses the shortcut, speaks, presses it
again: the microphone closes at the end of the capture, the runtime
transcribes, the clipboard receives the text, the paste keystroke delivers
it, and the receipt proves consent, provider, language, scope and
destination.

**B.5 — Extreme case.** The runtime cannot be reached: the failure surfaces
when the operator asks for a dictation, with an honest message, and the
desktop that never dictates never pays for the runtime.

**B.6 — Malformed input.** A frame that is not audio, or that is larger than
1 MiB, is refused at the boundary. A grant that names no capability is
refused. An accelerator that is not a valid combo never costs the operator
the shortcut they were using.

**C.7 — Interfaces that allow swapping any component.** The ports are the
swap surface: another operating system, another microphone, another renderer,
another runtime module set. The core does not change.

**D.8 — What does the user see?** The shortcut opens the capture, the
phases reach the surface that draws them, and the text lands in the field
that had the focus.

**E.9 — What is being omitted?** The island's own window, the renderer's
feature, the meta-tools and the doctor surface are explicitly out of this
step, and each one is a later step of the plan.
