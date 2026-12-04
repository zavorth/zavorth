# Personas — Cutover runbook (Phase 10)

**Status:** Cut over. **Tag:** `before-personas-unified` (pre-cutover HEAD).

## Smoke proof

`tests/e2e/personas-smoke.test.ts` — fresh temp home → forge 3 → pinned homes →
circle 2 rounds with `@human` interrupt → habits → Thea roster/delegate → Swarm
worker → restart re-read persists. Run: `npx jest tests/e2e/personas-smoke.test.ts`.

## Deleted prototypes (this phase)

- `apps/zavorth-desktop/src/app/bots/` (3 files)
- `apps/zavorth-desktop/src/app/agents/agents-studio.tsx`
- `apps/zavorth-desktop/src/store/bots.ts` + `bots.test.ts`
- `apps/zavorth-desktop/electron/bots-ipc.ts` + `bots-ipc.test.ts`

Quarantine kept: `plugins/zavorth-agents/` (behavior reference only; the new desktop
`app/personas/` surface is the live one). Rebuild of the plugin itself is future work.

## Rollback

```
git tag --list before-personas-unified
git checkout before-personas-unified -- <path>   # restore single file, or
git reset --hard before-personas-unified         # full revert on the branch
```

Canary: run the smoke test + `npx jest tests/application/personas tests/domain/personas`
after any rollback before reopening the branch.
