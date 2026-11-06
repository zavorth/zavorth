# ADR 0002 — Session Context Anchor and Memory Scope by Identity

- Status: accepted (Milestone 1 — Fases 1.0 a 1.9 100% concluídas e verificadas)
- Date: 2026-11-03
- Author: Zavorth memory work (`feat/memory-scope`)

## Context and problem

Memory today is global by omission. Measured at the baseline (tag `memory-audit-baseline`,
`docs/memory-audit.md`): 61,5% of `user_memory` rows have no workspace at all, so they are visible
to every project of the user. When a scope does exist it is the **last path segment**
(`deriveWorkspaceScope`), so `/work/api` and `D:\outro\api` collide. The scope is re-derived
**every turn** from a hint the surface happens to send (`workspaceScopeBySession`, "most recent
wins"), so a session that wanders into another folder splits its memory mid-conversation.
Channels without a project receive no context at all and write globals.

The gateway already owns the truth that solves this: `projects.db` binds sessions to projects,
`projects.for_cwd` resolves a folder to a project, `projects.set_active` keeps an active project
per profile, and the runtime already enforces a workspace root (`allowedWorkspaceRoots`,
`session.cwd`). The memory layer simply never asks.

## Alternatives considered

- **A. Reinforce optional hints** — rejected: nothing changes by default and it fails in silence.
- **B. Delete global memory** — rejected: destroys legitimate knowledge without a replacement.
- **C. Ask the user to govern memory (opt-in, whitelist, "approve this fact?")** — rejected:
  it governs *on top* of the user. A non-technical person does not understand "scope" or
  "whitelist", and in practice it fails silently — the user approves what they did not read, or
  stops using the feature. It also requires the user to keep their own usage tidy, which is
  exactly what a system must not ask.
- **D. One anchor per session + a scope ladder + evidence-based classification** — **chosen**.

## Decision

1. **One anchor per session, resolved once.** Surfaces report facts only (session-project binding,
   cwd-resolved project, workspace root, git remote, active project). A single resolver in the
   domain core decides, in this order: session project → cwd project → repository signature →
   workspace root → profile active project → profile scope. The first rung is recorded as the
   anchor source and never re-derived, so a session cannot drift scope mid-conversation.
2. **Scope identity is an identity, not a path.** `profile:<id>/project:<id>` for projects,
   `profile:<id>/repo:<remote signature>` for repositories, `profile:<id>/path:<sha256>` for plain
   folders. Renaming or moving a folder therefore does not create a new scope. The label is
   display only.
3. **Three levels, all automatic.** `session` (ephemeral, not persisted), `anchor` (the project),
   `profile` (the user's own facts — the only shared level, and it never leaves the profile).
   Recall is `anchor + profile`; it never reads another profile.
4. **Evidence decides the level, not a guess.** Structural binding (which paths the agent touched),
   graph reachability (`mcc_nodes`/`mcc_edges`), an abstaining pluggable classifier with a safe
   default of `anchor`, and promotion by accumulated reuse across two or more anchors. Semantics
   are deduplicated across scopes; the most specific wins and the other becomes a shadow.
5. **A misclassification never discards memory.** A write is never rejected because of its scope.
   The worst case is a memory stored in the wrong place, which stays readable, stays visible in
   receipts and is corrected by accumulation or by the doctor. Promotion to `profile` requires
   evidence (it is asymmetric to writing), and a relevance gate at recall time prevents a project
   fact misfiled as personal from leaking into other projects.
6. **No null scope exists.** `scope_id` is NOT NULL and uniquely indexed as
   `(user_id, scope_id, key)`. A recall without a scope is an invalid query, never "see everything".
7. **No legacy, no compat.** The launch starts empty, so old memory data is deleted and the old
   code paths (`deriveWorkspaceScope`, last-scope-wins, `workspaceHint`, the `NULL = global`
   filter, the legacy gateway workspace resolver, the single `mnemos_vault` collection) are
   removed in the same commit as their replacement. There is no `compat` flag and no data
   migration code; rollback is `git revert` plus a rebuild of the database.

## Consequences

Positive: real isolation across projects in every surface with one implementation; zero
configuration and zero consent from the user; the anchor survives renames; memory stops being
global by omission; every memory can be traced to the evidence that placed it.

Negative: classification is evidence-based but still heuristic, so it can err (bounded,
visible and auto-corrected); the resolver depends on project facts, so new facts require an
extension of the generated gateway contract (an explicit cross-repository dependency); the old
behaviour disappears at once instead of being retired gradually.

Reversal cost: low. `git revert` restores the previous behaviour and the empty database makes
data loss impossible; no compatibility path is left to maintain.

## Implementation status

- **Fase 0 (Auditoria e Inventário do Legado)**: Concluída (`docs/memory-audit.md`, `docs/legacy-memory-inventory.md`).
- **Fase 1.0 & 1.1 (Value Object `MemoryScope` & Resolvers)**: Concluída (`src/domain/memory/domain/scope/`).
- **Fase 1.2 (Âncora de Sessão Imutável)**: Concluída (`SessionAnchorResolver`).
- **Fase 1.3 (Escada Canônica de Recall & Isolamento)**: Concluída (`MemoryScopeLadder`, `EpisodicMemoryBridge`).
- **Fase 1.4 (Schema Estrito SQLite & `user_memory_history`)**: Concluída (`scope_id NOT NULL`, purge de `workspaceScopeFilter`).
- **Fase 1.5 (Canais & Gateway com Resolução Dinâmica)**: Concluída (`ChannelSurfaceOpsAdapter`, `/project` slash commands portados).
- **Fase 1.6 (Mnemos Vetorial por Escopo Canônico)**: Concluída (coleções particionadas `mnemos_<hash>`, zero coleções globais).
- **Fase 1.7 (Cérebro Unificado & Descarte de Memória Paralela)**: Concluída (`user_memory` unificado com FTS5, drop de `zavorth_learning_memory`).
- **Fase 1.8 (A Purga do Legado L1–L9 & Fechamento do Gate 1.8)**: Concluída (zero resíduos fora de `docs/`).
- **Fase 1.9 (Benchmark de Escala 10⁵, Doctor Checks & Encerramento)**: Concluída (100k scale bench verde, doctor category `memory` ativa, 100% de isolamento e zero vazamento cruzado comprovados).