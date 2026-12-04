# ADR-022 — Desktop Personas surface (Phase 4)

**Status:** Accepted (Phase 4). **Branch:** `feat/personas-unified`.

## Decision

The desktop renders personas from backend truth over ControlSocket JSON-RPC
(`/api/ws` → `personas.*` / `habits.*` / `circles.*` / `attention.snapshot`).
No legacy IPC (`window.zavorthDesktop.bots`, `bots-ipc.ts`) is used by the new
surface.

- **Transport seam:** `src/api/personas.ts` wraps `requestGatewayForAgent`
  (lazy `@/store/gateway` import, same as `mcpOAuthRpc` in `src/api/mcp.ts`),
  keyed by `capabilityScoped` so `(connectionId, profile)` routing is preserved.
- **Renderer state:** `src/store/personas.ts` owns narrow nanostores
  (`$personas`, `$personasRoster`, `$personasHabits`, `$personasCircles`,
  `$personasAttention`) with generation-guarded refresh per scope key
  (`connectionId::profile`, AGENTS.md scope-in-key rule). Backend is
  authoritative; the renderer cache merges, never owns.
- **Presentation:** `src/app/personas/` — `roster`, `home`, `habits`,
  `circles`, `forge` panes composed by `PersonasWorkspace`, mounted at the
  top of `AgentsView` (the agent home) so the surface is live without a new
  route/sidebar registration. All copy via `t('personas.*')` in `src/i18n/`
  (English source in `en.ts` + `types.ts` contract; other locales fall back
  via `defineLocale`).
- **Out of scope for this slice:** deleting `app/bots/*`,
  `agents-studio.tsx`, `store/bots.ts` (Phase 9, after E2E evidence), and the
  `plugins/zavorth-agents` rewrite.
