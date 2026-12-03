# ADR-035: Unified Error Surface Architecture and Central Action Registry

- Status: accepted
- Date: 2026-11-17
- Context: F0 Primitives & Foundations (`feature/port-legacy`, Lote D+E)
- Amends: ADR-018, ADR-025, ADR-031

## Context

In the legacy desktop application (`apps/zavorth-desktop-legacy`), error handling and keyboard shortcuts evolved organically:

1. **Fragmented Failure Surface**:
   - Turn errors, network drops, credential revocations, and rate limits were reported inconsistently through raw strings, ad-hoc toasts, or partial error boundaries.
   - Users encountered cryptic technical messages (e.g. `HTTP 401 Unauthorized` or `stream aborted`) without clear explanations or actionable recovery paths.
   - Different UI components implemented conflicting recovery heuristics (e.g. attempting to retry deterministic prompt refusals or prompting for API keys when an OAuth session had expired).

2. **Scattered Action & Shortcut Bindings**:
   - Keyboard shortcuts were declared in disparate files, and command handlers were tightly coupled to local React state and component lifecycles.
   - There was no central mechanism to detect hotkey collisions, validate action schema integrity, or dynamically drive command palettes and shortcut help dialogs.
   - Text inputs were frequently hijacked by global single-letter shortcuts when IME composition or non-Latin keyboards were in use.

To establish a resilient, production-grade foundation, the error taxonomy and command registration systems are decoupled into clean domain contracts within `@zavorth/core` and rendered through reusable design system primitives in `@zavorth/ui`.

## Decisions

### 1. Architectural Decoupling: Core vs UI

- **Domain Contracts in `@zavorth/core`**:
  - The structured failure contracts (`ErrorSurface`, `ErrorRecoveryPlan`, `parseErrorSurface`, `errorRecoveryPlan`) and action registry (`ActionRegistry`, `comboFromEvent`, `canonicalizeCombo`) reside in `@zavorth/core`.
  - `@zavorth/core` contains strictly zero DOM, zero React, and zero OS/transport dependencies. It operates as the shared source of truth across the Electron desktop, web cockpit, CLI, and headless runtime workers.
- **Visual Projection in `@zavorth/ui`**:
  - Visual primitives (`FailureCard`, `ErrorBoundary`, `RootErrorBoundary`, `OverlayErrorBoundary`, `ExtensionErrorBoundary`, `CommandPalette`) reside in `@zavorth/ui`.
  - They consume the pure core descriptors and bind them to design tokens (`--zv-*`), i18n translation catalogs, and React lifecycles.

### 2. The 8-Layer Failure Taxonomy

Operational failures are categorized into 8 distinct architectural layers:

| Layer | Responsibility | Primary Recovery Vector |
|---|---|---|
| `provider` | Model provider upstream failures, loop detections, malformed payloads | Switch provider, retry |
| `endpoint` | Local or custom inference server reachability | Verify endpoint status, retry |
| `streaming` | Server-Sent Events (SSE) or WebSocket mid-stream drops | Transport-level retry |
| `auth` | Rejected API keys, revoked tokens, expired OAuth grants | Re-authenticate, update key |
| `billing` | Out-of-credit conditions, quota exhaustion | Switch provider, manage billing |
| `gateway` | Internal orchestration or dispatch failures | Diagnostics export, retry |
| `runtime` | Sandboxed execution, tool evaluation, memory limits | Start fresh session |
| `disk` | Local storage and quota saturation | Open Zavorth folder to free space |

### 3. The 31 Error Codes and 10 Recovery Actions

The system recognizes 31 canonical classifier codes (including 7 free-tier variants and `SESSION_NOT_OWNED`). Rather than presenting generic messages, each code maps deterministically to a subset of 10 recovery actions:

1. `retry`: Re-run the turn in place (suppressed when failures are deterministic).
2. `chooseModel`: Open the model picker when a requested model is unavailable.
3. `compress`: Trigger conversational context compaction on context overflow.
4. `startNewSession`: Spawn a clean session when state corruption occurs.
5. `editMessage`: Open the preceding prompt in the composer to edit safety refusals.
6. `openZavorthFolder`: Reveal local application storage when disk space is exhausted.
7. `updateApiKey`: Navigate to credential settings to replace rejected keys.
8. `signInAgain`: Launch OAuth re-authentication for expired tokens.
9. `signInFreeTier`: Present the free account sign-in prompt.
10. `switchProvider`: Deep-link to provider configuration.

Single resolvers (`errorCardKey` and `errorRecoveryPlan`) guarantee that inline cards, global toasts, and error boundaries present consistent explanations and action sets for any given failure.

### 4. Central Action Registry and Keybind Parser

- **Strict Validation & Collision Prevention**:
  `ActionRegistry.register()` enforces unique action IDs and verifies that declared hotkey combinations do not collide with existing bindings unless explicit collision permission is granted.
- **Platform-Aware Canonicalization**:
  On macOS, `mod` maps to Command (`⌘`) and `ctrl` represents physical Control (`⌃`). On Windows and Linux, `ctrl` folds into `mod` (`Ctrl`).
- **Input Gating**:
  `isEditableTarget()` and `actionAllowedInInput()` ensure that keystrokes inside text areas, inputs, and active IME compositions do not trigger unwanted global actions.
- **Unified Command Palette**:
  The `CommandPalette` primitive provides fuzzy search, keyboard navigation (`↑`/`↓`/`Enter`/`Esc`), and accessibility compliance (`role="combobox"`, `aria-expanded`, `aria-activedescendant`).

### 5. Multi-Layer Error Boundaries

- `ErrorBoundary`: General component-level boundary with transient error recovery and `reportRendererError` IPC dispatch.
- `RootErrorBoundary`: High-level application crash wrapper displaying `FailureCard` in full-bleed modal format.
- `OverlayErrorBoundary`: Lightweight transparent boundary for overlay windows that closes dead windows without mounting heavyweight UI shells.
- `ExtensionErrorBoundary`: Isolated sandbox boundary protecting the host from third-party UI extension crashes.

## Consequences

- Zero duplicate error heuristics across client windows and services.
- Safe, non-colliding keyboard shortcuts across all operating systems.
- 100% testable recovery logic isolated in pure domain code.
- Immediate diagnostic clarity for end users and support engineers.
