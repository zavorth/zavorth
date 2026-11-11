# ADR 0007 — The voice island lives in the renderer as a port-driven feature

- Status: accepted (Fase 2 "Flow" — Passo 2: renderer feature, store and surface)
- Date: 2026-11-11
- Author: voice island work (`feat/voice-island-desktop-step1`)

## Context

ADR-0006 gave the new desktop a voice: the Electron main process owns the
runtime, the phases and the consent, and the renderer receives them through
the bridge. What the renderer did not have was a **surface** — nothing drew
the dictation, nothing held its state, and the microphone button of the
composer was a dead control with no `onClick`.

Step 2 is the renderer feature: the domain, the store and the React surface
that draw what the machine decided. The rule of the effort is that every
surface that speaks voice goes through the same core, so this step is
translation, not a second implementation.

Seven things in the plan did not survive contact with the code, and this ADR
settles them:

1. The plan placed the feature in `src/features/voice/`. The new desktop has
   no such convention yet: `src/features/` holds a README that announces a
   future module, and every feature that exists lives in
   `src/core/<domain>` plus `src/presentation/zones/<zone>`.
2. The plan migrated the copy as English sentences ("diff = 0"). The renderer
   ships 37 locales; a surface that carries English sentences cannot speak
   any of them.
3. The plan named `framer-motion` and `lucide-animated`. The first is now
   published as `motion`; the second does not exist in this repository, whose
   icon family is `@tabler/icons-react`.
4. The plan named `shadcn/ui` primitives. This product has its own design
   system (`@zavorth/ui`), and its primitives are the surface's vocabulary.
5. The plan asked for a `Progress` bar for the level. The level is the level
   of a voice, and a meter that fills is a different thing.
6. The plan's test gates assume `@testing-library/react` and `axe-core`. The
   app is not an npm workspace, so `workspace:*` breaks `npm install` and the
   testing library cannot be installed.
7. The plan's store owns `level`, `transcript`, `status` and
   `pendingConsent` — and nothing that says **who** is allowed to be right
   about each of them. The level belongs to the machine, the status belongs
   to the machine, and only the outcome of a local capture belongs to the
   renderer.

## Alternatives considered

1. **A feature folder under `src/features/voice/`.** Rejected: it would be
   the only feature in that folder, and it would split the voice between two
   conventions. The app's own convention is the domain in `src/core/` and the
   surface in `src/presentation/zones/`.
2. **Migrate the legacy copy verbatim.** Rejected: the legacy copy is a set
   of English sentences; the renderer resolves catalogue keys. The one
   exception is the runtime's error, which carries the recipe and belongs to
   the machine that wrote it.
3. **Import the Electron contracts directly in the core.** Rejected: the
   renderer would then depend on a runtime import of the main process. The
   types are re-exported from `src/core/bridge/DesktopBridge.ts` (type-only),
   so the voice core depends on a port and never on Electron.
4. **Let the store decide what a phase means.** Rejected: the store would
   grow a behaviour, and the behaviour would be the truth about the
   dictation. The translation is a pure function; the store keeps the
   reactive copy.
5. **Install `@testing-library/react` and `axe-core`.** Rejected: the
   repository is not an npm workspace — `@zavorth/ui` is a `workspace:*`
   dependency that `npm install` cannot resolve in this app. The surfaces are
   drawn by a small local helper instead.
6. **A `Progress` bar for the voice level.** Rejected: the design system has
   no progress primitive, and a filled bar says "how much is done" while the
   level says "how loud the voice is right now". The island draws a meter
   with a role of its own.
7. **A slash command to dictate.** Rejected: the dictation is driven by the
   shortcut and by the surface. A command would put the voice behind the
   agent, and the agent is not the operator.

## Decision

### D1 — The feature lives where the app's features live

The domain is `src/core/voice/` (`VoiceCapture`, `VoiceDictationState`,
`VoiceIslandStore`, `VoiceDictationCopy`, `VoiceDictationSession`,
`VoiceDictationController`) and the surface is
`src/presentation/zones/voice/` (`VoiceIsland`, `VoiceWaveform`,
`VoiceTranscript`, `VoiceConsentRow`, `VoiceStatusToast`). The plan's
`src/features/voice/` is not used: it would be the first and only occupant
of a folder whose convention does not exist yet.

### D2 — The renderer reaches the voice through a port, never through Electron

`DesktopBridge` gains `voice: DesktopVoiceApi | null`. The port carries
exactly what the renderer uses: `toggle`, `stop`, `pushFrame`, `endCapture`,
`onEvent`, `onCommand` and `grantConsent`. `start` and `readConsent` stay
in the preload because no renderer caller needs them — a shortcut without a
caller is a promise nobody keeps.

The port is `null` on a host that does not own a microphone. The surface asks
the bridge and never reaches for Electron by itself, so a host that cannot
dictate says so (the composer's microphone is disabled) instead of pretending.

### D3 — The translation of a phase is pure, and the store only moves state

`applyVoiceDictationPhase(state, event)` is a pure function: a phase goes in,
the facts the island draws come out. The store is `atom<VoiceIslandState>`
whose actions only mutate it — `publishVoicePhase`, `grantVoiceConsent`,
`failVoiceCapture`, `clearVoiceOutcome`, `resetVoiceIsland`. No action
reaches the microphone, the bridge or the clock.

### D4 — The renderer reacts; it never decides

Every fact about the dictation comes from a phase of the runtime: the level,
the transcript, the outcome and the capabilities the operator still owes. The
renderer never infers an outcome, never guesses a permission and never
decides that the dictation ended. `capture-ended` is what it says — a fact
of the machine (the microphone closed), not the end of the transcription.

The one fact the renderer owns is the failure of its own capture: the
runtime never heard a word, so the island says so with its own copy and
leaves the runtime's outcome untouched.

### D5 — The copy is resolved by catalogue key, not by migrated sentences

`VoiceDictationCopy` returns `MessageKey`s — `voiceActivityCopy`,
`voiceOutcomeCopy` and `voiceConsentAbilityCopy` say which words the island
needs, and `resolveVoiceCopy` resolves them with the translator of the
surface. Twenty-one keys (`voice.*`) were added to the shared catalogue.

The runtime's error is the single exception: it carries the recipe ("no
model configured — configure this"), and rewriting it here would throw that
recipe away.

A refused consent has no toast. The island asks for the permission instead,
and a toast that said "denied" would only repeat it.

### D6 — The animation uses `motion` and honours `prefers-reduced-motion`

`motion/react` is the current name of the library the plan called
`framer-motion`. The icons come from `@tabler/icons-react`, the family this
repository uses. `useReducedMotion()` answers `boolean | null`, so the
components compare it with `=== true`: the island appears without a slide,
the transcript arrives all at once, and the waveform stops springing.

### D7 — The level is a meter, and the transcript is written

`VoiceWaveform` draws the level the machine measured with `role="meter"`, an
accessible name and `aria-valuenow`. `VoiceTranscript` writes the words one
character at a time, because a dictation that appears all at once hides the
fact that it is being written — unless the operator asked for reduced motion.

### D8 — The surfaces are drawn by a local helper, and the a11y gate is explicit

`src/test-support/renderSurface.tsx` draws a surface with React 19's `act`
and `createRoot` inside the design system's `I18nProvider`, and offers
`click`, `find`, `findAll` and `text`. It exists because
`@testing-library/react` cannot be installed in this app.

The accessibility gate is therefore explicit assertions — the role of the
meter, the `aria-label` of the island, the `aria-live` of the activity, the
role of the toast — and not axe-core. This is a limitation of the step, and
it is recorded here rather than hidden.

### D9 — The session follows the intended state, not the order of the messages

Opening a microphone is asynchronous. A "stop" that arrives while the
microphone is still opening would be lost and would leave the microphone
open after the dictation ended. The session therefore tracks the **intended**
state of the capture: a capture that opens after the dictation ended is
closed at once, and a frame of a capture that already ended is dropped
instead of leaking into the next dictation.

There is one session per window. The shortcut alternates, so a second capture
would only fight the first one for the frames.

### D10 — The consent grant is a fact of the dictation

A grant removes the capability from what is still missing and adds it to what
was granted. The island then says what just happened ("Allowed. Dictate
again.") instead of asking again for a permission the operator already gave.

### D11 — The composer's microphone is the bootstrap of the feature

The composer already had a microphone control; it was dead — no `onClick`.
It now toggles the dictation and is disabled when the host cannot dictate.
The session is opened by the shell (it belongs to the window, not to a
surface: the shortcut has to reach the microphone whatever the operator is
looking at) and closed when the shell goes away.

### D12 — The dead options of the legacy capture did not migrate

The legacy capture declared `onError` and `requestPermission`; neither had a
production caller, and `onError` was never invoked. The browser's own
permission prompt is the real gate, and the session owns the failure of the
capture. The options did not migrate: a port with no caller is a promise
nobody keeps.

## Consequences

### Positive

- The new desktop draws the dictation: the level, the words, the permission
  it asks for and what the dictation did.
- The renderer grew no second truth about voice: every fact comes from a
  phase, and the only local fact is the failure of its own microphone.
- The feature follows the convention the app already has, so the next
  feature has a home to copy.
- The copy is translatable: twenty-one catalogue keys, and the sentences the
  runtime owns kept their recipe.
- The surfaces are proven: 61 renderer tests draw the island, drive its
  buttons and assert what an operator and a screen reader would perceive —
  including the reduced-motion path.
- The dead code did not travel: two legacy options and one store action were
  left behind instead of being copied into a new home.

### Negative

- The renderer tests carry their own helper instead of a shared testing
  library. It is 56 lines and it owns the `act` discipline, and it will have
  to grow if the surfaces grow.
- The a11y gate is explicit assertions, not axe-core. A regression in an
  attribute nobody asserted would pass.
- The `motion` package was added to the app's dependencies, and the bundle
  grew accordingly (about 1.38 MB in total, of which the animation library
  is a part).
- The dictation is driven by the shortcut and by the composer button. A
  command that starts a dictation does not exist, on purpose.

### Neutral

- No existing channel changed; the voice port is additive to the bridge.
- The store is a nanostore atom, like the other stores of the app.
- The island is a zone of the workspace shell: it floats above every surface
  and is not a window of its own. Its own window is Step 4.

## What this ADR does not decide

- The meta-tools that let the agent read the voice state (Step 3).
- The island as a window of its own, and the `island.toggle` shortcut
  (Step 4).
- The doctor surface for the dictation in the new desktop (Step 4).
- The project vocabulary reaching the recognizer from the renderer: ADR-0006
  settled it in the main process, and the renderer has no opinion about it.

## Challenge questions

**A.1 — What real problem does this step solve?** Without it the desktop can
dictate into the void: the machine speaks, the renderer draws nothing, and
the operator cannot see the level, read the words or grant the permission.

**A.2 — Is there a simpler solution?** A component that subscribes to the
bridge directly and draws whatever arrives. It would work, and it would put
the interpretation of the phases in the presentation — which is the seam the
whole effort forbids.

**A.3 — Is the complexity premature?** Six core modules and five surfaces is
a narrow waist: the capture, the pure translation, the store, the copy, the
session and the controller. Each one has a single owner and one job, and the
whole cycle is provable without a microphone and without Electron.

**B.4 — Light case.** The operator presses the shortcut, speaks, presses it
again: the island draws the level while the words arrive, the runtime
transcribes, and a toast says where the text went.

**B.5 — Extreme case.** The operator refuses the microphone: the capture
fails, the island says it could not open the microphone, and the runtime is
told that no more frames will arrive — so the session it opened ends
instead of waiting for a silence that will never come.

**B.6 — Malformed input.** A phase the renderer does not know leaves the
state untouched. A capture scope the island does not know is drawn as "a
capability Zavorth asked for" instead of being guessed. A frame of a
capture that already ended is dropped.

**C.7 — Interfaces that allow swapping any component.** The bridge port, the
capture factory and the logger are injected. Another microphone, another
host, another surface: the session and the reducer do not change.

**D.8 — What does the user see?** A floating island above the workspace:
the voice being heard, the words as they are written, the permission the
dictation needs, and a short toast that says what the dictation did.

**E.9 — What is being omitted?** The meta-tools, the island window, the
shortcut registry row and the doctor surface are explicitly out of this
step, and each one is a later step of the plan.
