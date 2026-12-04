# ADR-024 — Unified Forge (Phase 7)

**Status:** Accepted (Phase 7). **Branch:** `feat/personas-unified`.

## Decision

The Forge proposes through the LLM and persists through the canonical
`personas.bringIntoBeing`. No keyword catalog stands between intent and
proposal.

- **Propose:** `ForgeService.propose` calls
  `DynamicPersonaCompilerService.compileWithLlm`, which throws instead of
  falling back to the semantic catalog when the LLM is missing or its JSON
  cannot be parsed (`forge_llm_unavailable` / `forge_llm_invalid`). Forks
  (`forkFromId`) are deterministic and never contact the LLM.
- **Isolation wizard:** five ordered steps
  (`direct → docker → wsl → temp-worktree → microvm`) with transparent
  permission descriptors in `domain/Forge.ts`; Firecracker maps to the
  existing canonical `microvm` mode. No new enum is introduced.
- **Export/import:** versioned `.zavorth-persona.json` (`format` + `version`)
  through `personas.export` / `personas.import`; import validates the
  envelope before creating.
- **Desktop:** `ForgeDialog` is a wizard — intent → editable proposal
  (name, vocation, prompt, isolation) → create; fork selection, export
  download, and import paste live in the same pane. All copy via
  `personas.*` i18n; engine is the `personas.forge` RPC.
