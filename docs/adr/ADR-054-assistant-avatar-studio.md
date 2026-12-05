# ADR-054: Assistant avatar studio

- **Status:** Accepted
- **Date:** 2026-12-04
- **Author:** Zavorth architecture session
- **Scope:** A real, persistent avatar for the assistant, chosen in onboarding or Settings and changeable by the agent through a skill, with preview and confirmation.
- **Related:** ADR-036 (resumable unified onboarding), ADR-039 (operational unified onboarding), ADR-045 (state seeds replaced by real sources), ADR-053 (desktop Phase 1 product foundation).

## 1. Context and problem

The desktop shows a generic icon for the assistant. Onboarding collects sixteen
personalization answers (name, tone, density, initiative and so on) but no
avatar, and the persona contracts already carry an optional `avatar` field that
nothing populates. The result is an assistant that can be named and calibrated
but still looks anonymous.

The operator asked for an avatar that is:

- personalizable and visually good, not a single fixed logo;
- changeable later in natural language, possibly through an agent skill that
  creates and applies an avatar;
- honest: the same choice must survive a relaunch and appear everywhere, and a
  generated image must not be claimed when no image provider exists.

The product decision is **assistant-only** for the first version. The operator's
own avatar is a different contract (`OperatorPresenceService.avatarUrl`) and is
out of scope. The agent may propose an avatar, but it must show a preview and
wait for explicit confirmation before applying it.

## 2. Decisions

### 2.1 The avatar is a compact, typed selection stored in the persona

An avatar is one of three values, encoded as a compact string:

| Prefix | Meaning | Example |
|---|---|---|
| `emoji:` | One emoji plus a deterministic background | `emoji:🦊` |
| `preset:` | A bundled, designed preset identifier | `preset:aurora` |
| `image:` | A locally stored artifact identifier | `image:avatar-01H...` |

The onboarding contract gains an optional `avatar` field validated by a
dedicated schema. The value is written to `IDENTITY.md` as an `Avatar` field by
`FirstRunPersonalizationService`, and `PersonaContract.avatar` reads the same
string. Chat, sidebar, onboarding and Settings render from that one source.

A string was chosen over a structured object because it fits the existing
answer shape, the Markdown identity file and `PersonaContract.avatar` without a
migration. The prefix makes the kind explicit and lets a future version add
kinds without breaking old values.

**Alternatives considered**

1. **Store the choice in `localStorage` only.** Rejected: it disappears on
   another machine, is invisible to the agent and the CLI, and is exactly the
   kind of state seed ADR-045 removed.
2. **Store a free-form image URL.** Rejected: broken links, remote tracking and
   no offline guarantee. Images are artifacts stored locally.
3. **Add a new database table for avatars.** Rejected for the first version:
   the persona identity is already the source of truth and needs no migration.
   A dedicated store can replace the adapter later without changing the
   contract.
4. **Store a structured `{ kind, value }` object.** Deferred: it complicates the
   existing string answer pipeline and the Markdown field for no first-version
   benefit.

**Consequences**

- Positive: one value, one source, works in the desktop, CLI and agent.
- Negative: the identity file carries a small presentation concern; the
  renderer must resolve `image:` artifacts and fall back honestly when one is
  missing.
- **Reversal cost:** low. Remove the field and the renderer falls back to the
  generic icon; old values are ignored.

### 2.2 Three sources, offline-first

The picker offers:

1. **Emoji + background** — deterministic, no asset, always available.
2. **Preset gallery** — bundled illustrations designed with the Zavorth design
   system, available offline.
3. **Image** — an artifact produced by the existing `generate_image` tool and
   stored locally. Direct file upload is deliberately deferred from v1; see
   §2.6 for why and what it would require.

AI generation is an enhancement, not the floor. When no image provider is
connected, the skill composes a preset or an emoji avatar and says that it did
so. It never pretends an image was generated.

**Alternatives considered**

1. **AI generation only.** Rejected: it fails offline and makes the basic
   feature depend on a paid provider.
2. **Presets only.** Rejected: the operator explicitly asked for a personal,
   creatable avatar.
3. **Fetch an avatar from a remote service at render time.** Rejected: privacy,
   latency and offline behavior.

### 2.3 One renderer component, many surfaces

A shared `AssistantAvatar` component in `@zavorth/ui` renders the compact value
at the sizes the product uses (24, 32, 40, 64), with:

- a deterministic background for emoji avatars, derived from the value;
- `alt` text from the assistant name;
- initials as the fallback when an image artifact is missing;
- logical positioning and no physical left/right assumptions;
- light, dark and high-contrast behavior from existing tokens;
- no animation by default, and reduced-motion compliance if one is added.

Chat, sidebar, onboarding and Settings use this component. Per-surface icons are
not allowed: they drift.

**Alternatives considered**

1. **Keep `ZavorthMascot` and add a second icon path per surface.** Rejected:
   two sources of truth and inconsistent fallbacks.
2. **Render the avatar as a CSS background only.** Rejected: no alt text, no
   fallback, poor accessibility.

### 2.4 The skill is instructions; a tool performs the change

`skills/avatar-studio/SKILL.md` teaches the agent to:

1. understand the request (style, colors, mood, references);
2. choose a source: `generate_image` when a provider is connected, otherwise a
   preset or emoji composition;
3. show a preview and ask for confirmation;
4. call the `avatar_set` tool only after confirmation;
5. report a receipt and offer undo.

`avatar_set` accepts `{ action: 'apply' | 'reset', value?: string }`, validates
the compact value, writes the persona through the same service the UI uses, and
returns the previous value so undo is a second apply. The tool never generates
images itself; it composes with the existing media tool.

**Alternatives considered**

1. **A skill without a tool.** Rejected: a skill cannot persist anything; it
   would only produce text.
2. **Apply immediately and offer undo.** Rejected by the operator: the avatar is
   a visible identity change and must be previewed.
3. **Only a Settings picker.** Rejected: the operator asked for natural-language
   creation through the agent.

**Consequences**

- Positive: the same write path for UI, agent and CLI; preview and undo are
  first-class.
- Negative: one more tool to register and test; the skill must handle the
  no-provider case explicitly.
- **Reversal cost:** low. Unregister the tool and remove the skill; the stored
  avatar remains readable.

### 2.5 Safety, privacy and honesty

- Images are accepted only as raster formats or sanitized SVG, with bounded
  dimensions and byte size. SVG scripts, external references and remote URLs are
  rejected.
- Uploaded and generated images live in the local artifact store; the avatar
  value contains an artifact identifier, never a filesystem path or a remote
  URL.
- The compact value passes the existing onboarding credential policy, so an
  avatar cannot smuggle a secret into `IDENTITY.md`.
- A failed generation keeps the current avatar and reports the failure. A
  missing artifact renders initials, not a broken image.
- The agent warns about provider cost before generating an image.
- The avatar is presentation only; it grants no capability and changes no
  permission.

### 2.6 Direct upload is deferred from v1

The first version accepts an `image:` avatar only when the image already exists
as a local artifact (the `generate_image` path). The Settings picker shows the
current image and explains that the agent creates it; it does not render a
disabled upload control that pretends a capability exists.

**Why the upload path is not wired yet**

A conversation upload completes through `upload.start` → `upload.chunk` →
`upload.complete` and returns a **conversation attachment receipt**
(`uploadId`, `filePath`, `sha256`), not an artifact identifier. The avatar
contract resolves `image:` through the artifact store (`downloadArtifact`), and
there is no upload → artifact ingestion route today. Persisting
`image:<uploadId>` would therefore write a value that resolves during the
current session and fails after a relaunch — exactly the fake persistence this
feature forbids.

**What a real upload requires**

1. A host route that validates the uploaded bytes (raster formats or sanitized
   SVG, bounded dimensions and byte size, no external references), stores them
   as a local artifact and returns its artifact identifier.
2. The picker then lists image artifacts as choices, and the same `image:`
   value flows through `avatar_set` and the Settings picker unchanged.
3. Tests for the rejected cases (oversized, malformed, SVG with script, remote
   URL) and for relaunch persistence.

The compact contract does not change when upload arrives, so the reversal cost
is an additive endpoint plus picker options, not a migration.


## 3. Mandatory challenge questions

### A. Purpose and necessity

1. **What real problem does this solve?** The assistant can be named and
   calibrated but still looks anonymous; a personal avatar makes the identity
   concrete and is a direct request from the operator.
2. **Is the requirement accepted without question?** No. It is narrowed to the
   assistant only, with three sources and a mandatory preview; the operator's
   avatar is deferred.
3. **What happens if it is not built?** The product keeps the generic icon; no
   other feature depends on it. It is personalization, not a Phase 1 blocker.
4. **Does it create a new source of truth?** No. `IDENTITY.md` remains the source
   and `PersonaContract.avatar` already exists.

### B. Use cases, light to extreme

5. **Everyday case:** the operator picks an emoji or preset during onboarding;
   the avatar appears in the chat and sidebar immediately and survives a
   relaunch.
6. **Agent case:** "quero um avatar de raposa minimalista em azul" → the agent
   generates or composes, shows a preview, the operator confirms, the avatar is
   applied with a receipt.
7. **No provider case:** the agent says image generation is unavailable and
   offers a preset or emoji composition instead.
8. **Missing artifact case:** the stored `image:` no longer resolves; the
   component renders initials and the Settings picker offers to replace it.
9. **Extreme case:** a 10 MB upload, a 20,000 px image, an SVG with a script, a
   value with a newline, a value with `OPENAI_API_KEY`, a deleted artifact.
   Each is rejected or falls back without corrupting the identity file.
10. **10x/100x load:** one avatar per assistant, not per message. Rendering is a
    cached local image or a deterministic emoji background; no network call per
    render.

### C. Coupling and swapping components

11. **Concrete dependencies:** the onboarding contract, the persona identity
    service, the local artifact store, the existing `generate_image` tool and
    the shared UI component.
12. **Interfaces exposed:** `OnboardingAvatarSelection` (compact string),
    `avatar_set` tool input, `AssistantAvatar` props and the persona `avatar`
    field.
13. **If X becomes Y:** replacing the artifact store changes the resolver, not
    the compact value; replacing the image provider changes the media adapter,
    not the skill; replacing the UI component changes one import.
14. **Single point of failure:** the identity service. A write failure keeps the
    previous avatar and returns an error; the UI never shows an unpersisted
    choice as saved.

### D. Simplicity for the operator

15. **What the operator sees:** one avatar preview, three source tabs (emoji,
    presets, image), a "create with the agent" action, and a confirm step. No
    JSON, no path, no artifact identifier.
16. **What the operator must learn:** nothing new; the picker uses the same
    preview-and-confirm pattern as other sensitive actions.
17. **What happens on failure:** a plain-language message, the current avatar
    unchanged, and a retry or fallback.

### E. Honesty and limitations

18. **Real limitations:** the first version is assistant-only; image generation
    needs a connected provider; direct upload is deferred until the host can
    ingest uploads as validated artifacts; the identity file carries a
    presentation field; preset names are product names and are not translated.
19. **Nothing is omitted here:** the provider dependency, the artifact fallback
    and the deferred operator avatar are stated in the decisions.
20. **Maintenance cost:** 6 months - low, one field and one component; 12
    months - medium, the artifact resolver and preset gallery need curation; 24
    months - the persona store may be replaced, but the compact contract can
    survive it.

## 4. Milestones and verification

| Milestone | Deliverable | Verification |
|---|---|---|
| 1. Contract and persistence | `avatar` field in the onboarding schema, `IDENTITY.md` write, backward-compatible reads | Schema accepts the three prefixes and rejects malformed values; service writes and preserves the field; existing tests stay green |
| 2. Picker and renderer | `AssistantAvatar` in `@zavorth/ui`, onboarding and Settings picker, emoji/preset sources and agent-created image artifacts | Component tests for sizes, fallback and RTL; visual review in light/dark; no physical left/right CSS; a stored image artifact resolves and a missing one falls back |
| 3. Agent skill and tool | `skills/avatar-studio/SKILL.md`, `avatar_set` tool, preview/confirm/undo | Tool tests for apply/reset/previous value; skill eval for the no-provider path; receipt and undo |
| 4. End-to-end | Choose in onboarding → appears in chat/sidebar; agent creates → preview → apply → relaunch persists | Desktop typecheck, targeted onboarding tests, i18n completeness, design review |

**Acceptance:** the avatar survives a relaunch; every surface shows the same
value; the agent never applies without confirmation; a failed generation or a
missing artifact falls back honestly; no secret or remote URL can be stored.
