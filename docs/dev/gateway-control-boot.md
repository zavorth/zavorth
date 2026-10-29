# Gateway + Control Engine — Boot Recipe (development)

This is the verified recipe for running the control surface with the real agent
runtime on this machine. It replaces guesswork; every line was proven by a
running system on 2026-10-29.

## Two processes, one runtime

```
node --import tsx src/host.ts        # control engine: agent runtime, tools, swarm plane, workspace
                                     # also serves the Next app itself on port 3000 (zavorthControlPort)
```

The engine owns the runtime and boots the control web app in-process. A
standalone `next dev` also serves the app, but its chat route has no agent
gateway wired (the gateway route module is a thin surface; the runtime lives in
the engine). For control chat with the real agent, boot the engine.

### Engine (required for agent chat)

```powershell
# from repo root, detached, with logs. `--env-file=.env` loads API keys and
# the model override (the engine never reads .env on its own).
Start-Process -FilePath "node.exe" -ArgumentList "--env-file=.env","--import","tsx","src/index.ts" -WorkingDirectory "C:\DEV WORKSPACE\Projetos\Zavorth" -RedirectStandardOutput "scratch\worker.out.log" -RedirectStandardError "scratch\worker.err.log" -WindowStyle Hidden
```

- The engine serves the control surface itself: `[INFO] [ZavorthControlService] ZavorthControl web online at http://127.0.0.1:3000` (watch the log for that line before calling any route).
- Engine experience API used by the gateway chat route and by the E2E matrix:
  `POST /api/experience/ask` with `Authorization: Bearer <token>` (token at
  `data/runtime/web-api-token.txt`), body `{ text, intent, surface, userId, sessionId, responseProfile, metadata }`.
- **Do not run under `src/host.ts` on this machine**: the supervisor's 90-second boot grace kills the worker before the slow-disk boot finishes. Run the worker directly as above.
- **Stale process lock**: after any hard kill, delete `data/runtime/zavorth-runtime.lock.json` or the next boot dies with `ZAVORTH_PROCESS_LOCK_CONFLICT` (the lock stores the dead PID).

### Environment (exact spelling — a typo here silently disables local trust)

File `src/ai-gateway/.env` (create if missing):

```
ZAVORTH_TRUST_LOCAL_REQUESTS=true
ZAVORTH_WEB_HOST=127.0.0.1
```

`ZAVORTH_TRUST_LOCAL_REQUESTS` and `ZAVORTH_WEB_HOST` are read with the exact
spelling `ZAVORTH_` (the V is part of the product name). With these, loopback
requests pass the auth gate without a JWT when no password is set.

### Next.js 16 note (why `next dev` alone breaks imports)

Next 16 defaults to Turbopack for `next dev`. Turbopack ignores the
`webpack.extensionAlias` (`.js` → `.ts`) configured in `src/ai-gateway/next.config.mjs`,
so every relative `.js` import fails to resolve. Run with webpack when you need
a standalone dev server:

```powershell
node node_modules\next\dist\bin\next dev --webpack   # from src/ai-gateway
```

## Smoke before any E2E work

```powershell
node scripts/gateway-control-smoke.mjs
```

It checks `/api/settings/require-login` and the control chat route, and prints
the diagnosis when the chat cannot reach the runtime (`ENGINE_UNAVAILABLE`
means the engine is down; `experience agent gateway is not configured` means
the route lost its delegation).

## What the smoke protects

The gateway chat route (`/api/web/zavorthControl/chat-v1`) delegates to the
engine (`src/ai-gateway/lib/controlEngineClient.ts`). If someone reintroduces a
local `ExperienceCoreService` in that route, the smoke fails with the exact
error instead of the E2E session discovering it after a long boot.
