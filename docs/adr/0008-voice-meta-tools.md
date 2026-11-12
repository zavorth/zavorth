# ADR 0008 — The voice is a subsystem of the meta-tool that already exists

- Status: accepted (Fase 2 "Flow" — Passo 3: voice meta-tools)
- Date: 2026-11-12
- Author: voice island work (`feat/voice-island-desktop-step1`)

## Context

ADR-0006 gave the new desktop a voice, ADR-0007 gave it a surface. What the
agent has is neither: the chat can change the machine, but the voice is not
among the things the machine can be asked to change. The operator says "mude o
atalho da ditação" and the turn is forwarded to the model as free text, which
is the old way — the answer is a guess, not an action.

The plan (`VOICE-ISLAND-PLAN.md`, Step 3) proposed **four new `BaseTool`
classes** — `voice.getHotkey`, `voice.setHotkey`, `voice.getConsent`,
`voice.setConsent` — registered in a new `bootstrapToolRuntime.Voice.ts`.

That plan does not survive contact with the code, for one reason: **Zavorth
already has meta-tools**. `system_config` reads a subsystem, proposes a change
and applies it under the unified approval harness. The container engine already
answers through it, exactly the way the plan wanted the voice to answer:
`ContainerEngineSubsystem` is a plain DDD subsystem with an id, a sensitivity,
a `describe()`, a `validate()` and an `apply()`. Four new tools would have
created a second mechanism — a second manifest, a second approval path, a
second catalogue entry — for a change that already has a home.

Two more facts decided the rest of the shape:

1. The desktop's chat is served by the Gateway, and the Gateway protocol has
   **no server→client RPC**. The desktop cannot be called back by the runtime
   when the agent changes a shortcut.
2. `src/` may never import from `apps/` (the DDD boundary gate), so the
   shortcut cannot live in the Electron project and be read by the runtime.

## Alternatives considered

1. **Four new `BaseTool` classes (the original plan).** Rejected: it
   duplicates a mechanism that already exists. A new tool carries its own
   manifest, its own confirmation policy, its own entry in the tool catalogue
   and its own path in the approval harness — and the chat-first bridge would
   have to learn four new names instead of one that already answers. The
   operator's request would be governed by a second policy, next to the one
   that governs everything else the agent can change.
2. **A `voice.*` namespace of new tools registered next to `system_config`.**
   Rejected for the same reason, with more ceremony: it would have split the
   question "what can this machine do?" across two catalogues.
3. **Keep the shortcut in the Electron project and let the runtime read it.**
   Rejected: the dependency would point from `src/` to `apps/`, which the DDD
   boundary gate forbids, and the agent's change would live in a per-user
   Electron folder the runtime cannot reason about.
4. **The Gateway calls back into the desktop when the agent changes a
   shortcut.** Rejected: the Gateway protocol has no server→client RPC frame.
   Inventing one is a protocol change for a single shortcut.
5. **The desktop polls the runtime's file.** Rejected: a poll is a timer that
   burns on every window, forever, to notice one change. A watch on the
   directory costs nothing when nothing changes.

## Decisions

### D1 — The voice is a `system_config` subsystem, not a new tool

`VoiceDictationSubsystem` (`src/domain/channels/voice/VoiceDictationSubsystem.ts`)
implements the same `SelfConfigSubsystem` contract as
`ContainerEngineSubsystem`. Its id is `voice-dictation`, its sensitivity is
`sensitive`, and it is registered in `createDefaultSubsystemRegistry`.

`system_config` therefore already knows how to reach it:

- `action: 'get'`, `subsystemId: 'voice-dictation'` → `describe()` returns the
  dictation readiness **and** the shortcut state, side by side.
- `action: 'configure'`, `subsystemId: 'voice-dictation'` → `validate()` then
  `apply()` under the governance posture of the machine.

The plan's four operations become two reads and two mutations of one
subsystem. No new tool was registered, and the catalogue of the runtime did
not grow.

### D2 — The subsystem owns no truth of its own

The subsystem is a decision maker over three owners it does not own:

- the **read-model** (`VoiceDictationReadinessService`) says what this machine
  can hear and who granted what;
- the **consent owner** (`VoiceConsentService`) holds the grants;
- the **shortcut owner** (`VoiceHotkeyService`) holds the operator's choice.

The subsystem only decides *which* of those answers a change may touch, and it
answers with their words: a refused shortcut says why, a granted capability
says who received it.

The readiness is built **lazily**, on the first read: a runtime that never
asks about the voice must not pay for the recognizer probe at boot.

### D3 — The shortcut lives in the runtime, and the desktop binds to it

The registry of the actions, the validation of an accelerator, the rule of the
conflict and the resolution of the effective combos live in
`src/contracts/voice/VoiceHotkeyContract.ts`. The **choice** of the operator
lives in `src/domain/channels/voice/VoiceHotkeyService.ts` and is persisted by
`VoiceHotkeyFileStorage` in `data/runtime/voice/hotkeys.json`.

The desktop registers the shortcuts with the operating system; it does not own
them. `HotkeyBridge` now takes an `owner` port — the runtime — instead of a
`userDataDir`, and `refresh()` re-applies what the owner says.

The override is **exclusive**: a valid override replaces the built-in
candidates entirely. This is the behaviour the desktop already had; it is now
a property of the contract instead of a property of the Electron file.

### D4 — The desktop watches the runtime's file

Because the Gateway cannot call the desktop back, the desktop watches the
directory where the runtime writes the shortcuts and calls
`HotkeyBridge.refresh()` when the file changes.

The watch is on the **directory**, not on the file: the runtime writes through
a temporary name and renames it, so a watch on the file itself would follow an
inode that no longer exists after the first change.

The refresh is ordered: the new combos are registered **before** the old ones
are released, and the old ones are released only once at least one new combo
is live. A chord the operating system refuses never costs the operator the
shortcut they were using.

### D5 — One operator identity for the island

The consent is per capability **and per operator**. The island is the
desktop's surface, so it has its own identity: `VOICE_DICTATION_OPERATOR_ID`
is `'desktop-operator'`, and it lives in the runtime contract
(`src/contracts/voice/VoiceDictationContract.ts`).

The desktop loads that literal through a `require()` with a literal path — the
same pattern ADR-0006 sanctioned for the consent — so the identity the agent
grants to and the identity the desktop asks about cannot drift. The CLI's
`cli-operator` is a different actor of the same machine and keeps its own
namespace; nothing was merged.

### D6 — The agent reaches the root tool through MCP

The agent reaches `system_config` the way it reaches every other root tool:
`zavorth mcp serve` exposes the bootstrap tool runtime's registry. No new
transport was built for the voice.

### D7 — The chat-first bridge classifies the voice before the generic configuration

`ChatFirstMetaToolsBridgeService` already classifies a natural turn into an
intent and dispatches it through the tool runtime, leaving a receipt in the
proof ledger. The voice adds four intents to that classifier:

| Turn | Intent | Dispatch |
| --- | --- | --- |
| "qual é o status da voz?" | read | `system_config` · `get` · `voice-dictation` |
| "qual é o atalho da ditação?" | read | `system_config` · `get` · `voice-dictation` |
| "mude o atalho da ditação para F9" | mutate | `system_config` · `configure` · `set_hotkey` |
| "autorize a voz para capturar o microfone" | mutate | `system_config` · `configure` · `grant_consent` |

The voice block is decided **before** the generic configuration block, so a
request about the shortcut is never mistaken for a request to configure the
system. Inside the voice block, the **mutations are decided before the
reads**: "mude o atalho da ditação" also contains "atalho da ditação", and a
read decided first would answer the question the operator did not ask.

A shortcut that is not a real accelerator is not guessed: the extraction takes
only a combination that validates, and an operator who named none gets an
empty combination, which the subsystem refuses with an explanation.

### D8 — The voice is sensitive

`VoiceDictationSubsystem.sensitivity` is `sensitive`. A shortcut that
hijacks a chord and a grant that opens the microphone are both changes the
operator must see before they happen, and `system_config` already routes a
sensitive subsystem through the approval harness according to the governance
posture of the machine.

The `ConfigSensitivityGate` resolves the sensitivity of the **fields** of the
change (`action`, `hotkeyAction`, `combo`, `scope`) and defaults them to
`normal`; the subsystem's own sensitivity is what raises the risk to `high`.
The two answers are complementary, and neither replaces the other.

### D9 — The old Electron override did not migrate

The desktop used to keep the override in `userData/island-hotkeys.json`. That
file is not migrated: the desktop has not shipped, there is no operator whose
choice would be lost, and a migration would need a reader for a format that
the runtime has never written. The truth is now in
`data/runtime/voice/hotkeys.json`.

## Consequences

### Positive

- The agent can change the voice by talking, and the change is governed by the
  same harness that governs everything else it changes.
- The runtime catalogue did not grow: no new tool, no new manifest, no new
  approval path.
- The desktop and the agent can no longer disagree about a shortcut: there is
  one registry, one validation, one file.
- The operator identity is a single literal in the runtime, and the desktop
  loads it instead of repeating it.
- The plan's four operations are covered by one subsystem with one change
  schema, and the schema is discoverable by the tool itself.

### Negative

- The voice is a **row of an enum** (`subsystemId`) and a paragraph of a
  description, not a tool with its own name in the catalogue. A tool that an
  operator can call directly (`voice.setHotkey`) would be more discoverable for
  a model that does not classify natural language — and would also be the
  second mechanism this ADR refuses.
- The read-model of the dictation is constructed inside the subsystem
  registry, which means the registry now knows about the voice's owners. It is
  the same wiring the `ContainerEngineSubsystem` uses.
- The desktop keeps a filesystem watch alive for the lifetime of the window.
  It is one watcher on one directory, and it is released on cleanup.
- The mutation intents of the voice are decided by phrase matching, like every
  other intent of the bridge. A phrasing that the table does not know falls
  through to the model, which answers in free text.

### Neutral

- No existing channel changed; the voice adds a subsystem and four intents.
- The CLI keeps `cli-operator`; the island keeps `desktop-operator`.
- The root typecheck of the repository still fails with its 304 pre-existing
  errors; this step adds none.

## What this ADR does not decide

- The island as a window of its own, and the `island.toggle` shortcut
  (Step 4).
- The doctor surface for the dictation in the new desktop (Step 4).
- Whether the next voice verb (`island.toggle`) joins the registry — the
  conflict rule is already in place for it, but the registry still has one
  row.
- The vocabulary that reaches the recognizer: ADR-0006 settled it in the main
  process.

## Challenge questions

**A.1 — What real problem does this step solve?** Without it the agent can
change the machine but not the voice: the operator asks for a new shortcut and
receives a sentence. With it, the request reaches the same owner that the
desktop reads, and the receipt of the change lands in the proof ledger.

**A.2 — Is there a simpler solution?** Registering four tools, as the plan
said. It is fewer lines of code and it is a second mechanism: a second
catalogue entry, a second confirmation policy, a second place where the
approval of a change is decided. The subsystem reuses all of it.

**A.3 — Is the complexity premature?** The step adds one contract, one
service, one storage, one subsystem, four intents and one watcher. The
watcher is the only piece that is not pure, and it exists because the Gateway
protocol cannot call the desktop back — not because it is elegant.

**B.4 — Light case.** The operator asks "mude o atalho da ditação para F9":
the bridge classifies the intent, `system_config` validates it against the
subsystem's schema and the shortcut owner's conflict rule, the file is
rewritten, the desktop's watcher fires, the new chord is registered with the
operating system and the old one is released.

**B.5 — Extreme case.** The operator asks for a chord another application
already owns: the registration fails, the old shortcut stays registered, the
file is not rewritten, and the answer says which chord was taken.

**B.6 — Malformed input.** A turn that names no accelerator produces an empty
combination, which the subsystem refuses with the reason. A turn that names an
unknown capability produces a scope that the enum rejects. A turn the table
does not know is forwarded to the model as free text — the bridge never
guesses.

**C.7 — Interfaces that allow swapping any component.** The subsystem depends
on three ports (readiness, consent, hotkeys). The desktop depends on one
(owner) and on the operating system (shortcuts). Another storage, another
host, another recognizer: the meta-tool does not change.

**D.8 — What does the user see?** The operator types a sentence in the chat.
The machine answers in the same chat with what the voice is, with what
changed, and — when the governance demands it — with a request for approval.
No slash command, no new panel, no new card.

**E.9 — What is being omitted?** The island window, the `island.toggle`
shortcut, the doctor surface and the migration of the old Electron override
are explicitly out of this step, and each one is a later step of the plan.
