# ADR-058 — Parity Completion Program: test-first migration of Legacy and Cockpit into the new desktop

- Status: Proposed
- Date: 2026-12-11
- Authors: Architecture review (arquiteto skill), grounded in `docs/migration/complete-desktop-migration.md` and `docs/migration/cockpit-inventory.md`

## Context

The new Electron desktop (`apps/zavorth-desktop`, 868 tracked files, ~246k text lines) has absorbed the headline surfaces of its two predecessors, but the retirement directive in `complete-desktop-migration.md` is explicit: the authoritative legacy and Cockpit sources **must not be deleted during migration** (line 10), retirement is **a separate final gate** (line 12), and both trees stay preserved intact **until final operator sign-off** (line 84). Measured scale of what remains behind:

| Tree | Tracked files | Text lines | Code lines (non-test) |
|---|---:|---:|---:|
| `apps/zavorth-desktop-legacy` | 3,155 | 671,626 | 436,493 |
| `apps/zavorth-cockpit` (TS + Swift) | 31,547 | 6,275,617 | 4,517,736 |
| `apps/zavorth-desktop` (new) | 868 | 246,431 | 206,770 |

(Cockpit counts include its `src/` (17,009 files) and `ui/` (7,823 files) trees as tracked; treat line totals as an upper bound that includes vendored/generated content — see the plan's limitations.)

Zero imports run from the new desktop or root `src/` into either predecessor (only the string `'zavorth-cockpit'` as a dashboard surface label). The remaining work is therefore not link surgery — it is **behavioral parity proof**: named gaps still open in the governing inventory include the legacy `command-center` with no dedicated 1:1 successor, template parity not fully audited, and the final gates (native-speaker Tier-3 locale review, machine-wide UAC installation, packaged acceptance, operator sign-off). The Swift package inside Cockpit (`apps/shared/ZavorthKit`, 541 files / ~167k lines) is a native iOS/macOS/watchOS library with no executable target and no successor in the Electron desktop.

## Alternatives considered

1. **Port surface-by-surface by hand, as today (status quo).** Each lane ports what it notices; completion is declared by assertion. Rejected: the current inventory already drifted from code reality twice in one week (MCP deeplink and templates landed after being listed as gaps), and line-count asymmetry (legacy tests: 232k lines in 48 files; new desktop: 39.5k lines in 163 files) shows the two test estates measure different things, so "no tests failing" proves little about parity.
2. **Test-first parity program (chosen).** Freeze a machine-readable parity matrix (surface × predecessor × successor × state × evidence test), harvest characterization tests from predecessor behavior before porting each remaining gap, unify the four test estates (root jest, desktop vitest, live Electron harness, SwiftPM) under one taxonomy and ratchet discipline, then port gap-by-gap behind evidence gates. Retirement stays the final gate, per the governing directive.
3. **Clean-room recreation of remaining surfaces.** Rejected by directive: faithful transfer from original implementations is mandatory for Codex/Island-class features (lines 8–9), and behavior-only recreations are explicitly unacceptable substitutes.

## Decision

Adopt alternative 2. The full phased plan lives in `docs/migration/parity-completion-plan.md`: (0) executable parity matrix + gap ratchet, (1) unified test taxonomy and characterization harness, (2) legacy parity completion, (3) Cockpit TS parity verification per cluster, (4) explicit Swift decision (keep/port/retire) with its own mini-ADR, (5) new-desktop structure remediation (IPC contracts out of `electron/`, dependency-direction guards), (6) retirement gates. No predecessor tree is deleted before phase 6 exits.

## Consequences

Positive: completion becomes measurable (matrix counts move only with evidence tests); the two test estates stop drifting apart semantically; retirement becomes a checklist execution instead of an opinion. Negative: real upfront cost — characterization fixtures and the matrix are labor before any new surface ships; the Swift decision may conclude "keep a library nobody builds on Windows CI", which needs a macOS runner or an explicit accepted-risk note.

## Reversal cost

Low to moderate. The matrix is additive documentation plus one generator script; abandoning the program keeps it as a harmless inventory. The expensive-to-reverse part would be migrating surfaces off predecessor code before characterization — the plan forbids that, which is precisely the reversibility guard.

## References

- `docs/migration/complete-desktop-migration.md` (governing directive, retention lines 10–12, 84; open gates line 85/95)
- `docs/migration/cockpit-inventory.md` (cluster/surface classification, lines 147–179)
- `docs/migration/parity-completion-plan.md` (this ADR's execution plan)
