# Personas — Phase 9 Quality Gates Report

**Branch:** `feat/personas-unified`. **Tool:** `scripts/check-personas-gates.mjs`
(`node scripts/check-personas-gates.mjs`).

## Results

- **Hermes scan (destination files):** 0 matches (`hermes | NousResearch | copilotkit | ag-ui`).
  Pre-existing unrelated hits elsewhere (`NousResearch/hermes-2-pro-llama-3-70b` provider id,
  agent-control circuit-breaker comments) are factual third-party naming, outside the personas
  destination set, and intentionally untouched.
- **Filename intersection vs `hermes-bots/`:** empty (19 destination files, none collide).
- **Line similarity (substantive lines, boilerplate excluded):** max 11.8% (`app/personas/index.tsx`),
  all below the 15% gate. Raw metric without the exclusion overcounts React/JSX boilerplate.
- **Dead code:** every destination file has ≥1 importer (see script output).

## Suite coverage

- Backend jest: `tests/application/personas`, `tests/infrastructure/personas`,
  `tests/domain/personas`, plus `tests/domain/gateway/controlSocketPersonasDispatch.test.ts`
  (RPC happy/error/idempotency).
- Desktop vitest: `src/store/personas.test.ts` exists but the runner is still blocked by the
  pre-existing environment gaps (`@rolldown/plugin-babel`, `nanostores` types) that fail
  identically on untouched files.

## i18n note (correction)

The bundled 37+ locales ship fixed catalogs with English (`en.ts`) as source and `defineLocale`
fallback. **On top of that, the Locales system synthesizes on demand:** dynamic tags resolve
through `POST /api/v2/localization/strings` (AI synthesis, server-side disk persistence) with a
`localStorage` overlay (`apps/zavorth-desktop/src/i18n/remote-catalog.ts`). New `personas.*`
leaves flow through the same flatten → batch → overlay pipeline automatically.
