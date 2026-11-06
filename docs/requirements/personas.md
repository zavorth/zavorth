# Personas — Behavioral Requirements (Zavorth canonical)

**Status:** Phase 0 complete. This is the behavioral spec for the Phase 1–10 build. Behavior is inherited from the Bot Mode experience; implementation is 100% Zavorth-native. No gateway semantics from external projects appear here — only Zavorth transport (`personas.*` / `habits.*` / `circles.*` over `/api/ws`).

**Language of this doc:** English (English-first codebase rule). User-facing strings are i18n keys, never hardcoded copy.

## Domain vocabulary (normative)

| Concept | Canonical name | Meaning |
|---|---|---|
| Agent entity | `Persona` | Single canonical entity. `id` is the immutable slug; `displayName` is the human name. |
| Role | `Persona.vocation` | What the persona does. |
| Face | `Persona.face` | Deterministic `{ seed, archetype, palette }` derived from `id`. Lockable per persona. |
| Home | `PersonaHome` | Exactly one permanent conversation per persona (`homeConversationId`). Public id is the persona; the durable conversation id is stored on the record. `/new` inside the home never forks — it compacts. |
| Roster | `Roster` / `RosterEntry` | Activity-ordered roster of personas + circles, with unread, active-window, pinned-first, collections, and shelving. |
| Habit | `PersonaHabit` | Recurring task owned by a persona (cron engine underneath, never exposed as “cron” to the user). |
| Circle | `Circle` | 2–6 personas deliberating in serial rounds with hard caps. |
| Equipment | `PersonaCapabilities` | Effective tools = `allowedTools` (persona) ∩ surface capabilities. `null` means inherit surface defaults; `[]` means no tools. |
| Speak-to | `persona.speak_to` | Agent-to-agent message with attribution and loop guard. |

## User-visible behaviors

### Roster
- One entry per persona: face, displayName, latest-message preview, timestamp, unread.
- Active window: owner of focused turn + writers < 90 s + recent heartbeat.
- Search, kind/activity/collection filters; toolbar only when filters exist.
- Collections (user folders) stored on persona metadata (`presentationHints.collectionId + collectionName`); order is local. Deleting a collection un-files members, never deletes personas. Undo offered.
- Shelve/un-shelve is display-only: mentions, circles and habits unaffected; badge accumulates silently.
- Needs-attention badge only for non-transient failure classes (`provider_auth_or_access`, `provider_quota_limit`, `missing_config`); rate-limit/5xx/timeout never badge.

### Lifecycle
- Bring into being: `displayName` → `id` slug `^[a-z0-9][a-z0-9_-]{0,63}$`; the persona exists in seconds and posts an intro into its home. Advanced: clone from, fresh start, model pin, capabilities, identity text.
- The default persona cannot be dismissed.
- Edit/revise is CAS: concurrent writer wins, never silent overwrite.

### Faces
- Default: deterministic from `id` (same id → same face forever; live preview while typing; randomize / lock / pin one of six archetypes).
- Optional: uploaded image, AI portrait, mascot sprite (local only).

### Habits
- Habit docked beside the persona while the Personas tab is active. Runs land in the home transcript. Namespace `[persona:<id>] <habitName>` underneath.

### Circles
- 2–6 seats. One visible conversation in arrival order. One user post triggers up to 3 serial rounds; @handle responds (or everyone when none mentioned); each replies briefly or passes; circle settles when a full round is silent.
- Hard caps: 10 messages/turn, 3 rounds, 2 continuations (extendable to 5). User post in the same thread continues.
- Rename carries log, member sessions, memberships and picture. Taken name rejected (never suffixed).
- Manage seats: add/remove, history preserved, new seat reads recent history on first turn.
- Needs-you: escalations via `@human`, pending approvals, open requests badge on the row.
- Order/pin/collection is local to the window; transcript/membership is the durable log.

### Agent-to-agent
- `@handle` autocomplete from live roster (≤ 8 rows). The mentioning user’s text is never forwarded verbatim; the addressed persona composes its own reply.
- `persona.speak_to` is fire-and-forget with dispatch ack; final reply arrives as completion. Loop guard: `maxHops = 4`; a reply back to the originating persona is notify-only in the same exchange.

## Backend contracts (Zavorth-native)

```
personas.list | personas.describe | personas.bringIntoBeing | personas.revise | personas.dismiss
personas.roster | personas.home | personas.invoke | personas.setFace
habits.list | habits.place | habits.pause | habits.dismiss
circles.list | circles.create | circles.rename | circles.dismiss | circles.post | circles.chooseSeat | circles.pause | circles.resume
attention.snapshot
```

- Every method validates at the boundary with `zod`; domain trusts only validated DTOs.
- Writes are idempotent: create, post, habit-place, and speak-to can retry safely without duplication (durable ids + leases).
- Unknown isolation mode fails closed with a typed error — never silently downgrades to `direct`.

## Out of scope for v1 (non-goals)

- Multi-machine relay / gateway-owned rooms, screen portal, peer DMs, AG-UI/A2UI transport.
- Vector/semantic memory (substring match is the documented v1 contract).

## Constants

`MAX_SEATS = 6` · `MIN_SEATS = 2` · `MAX_ROUNDS = 3` · `MAX_MESSAGES_PER_TURN = 10` · `MAX_CONTINUATIONS = 2` · `SPEECH_MAX_HOPS = 4` · `ACTIVE_WINDOW_S = 90`
