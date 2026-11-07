# Personas — Product

**Status:** Live (Phases 0–9). The Zavorth desktop, CLI, and channels share one canonical
`Persona` aggregate over the `/api/ws` ControlSocket.

## What a Persona is

- **id** (immutable slug) + **displayName** (human name) + **vocation** (what they do)
- **face** — deterministic `{ seed, archetype, palette }` from the id, lockable
- **home** — exactly one permanent conversation (`homeConversationId`); the public id
  is the persona, the durable conversation id lives on the record
- **habits** — recurring tasks owned by the persona (cron underneath)
- **circles** — 2–6 personas deliberating in serial rounds with hard caps
- **equipment** — `allowedTools` intersect surface capabilities (`null` inherits, `[]` none)
- **speak_to** — agent-to-agent message with attribution and loop guard (`maxHops = 4`)

## How people reach personas

| Surface | Entry | Underneath |
|---|---|---|
| Desktop | roster / home / habits / circle / forge panes | `personas.*` RPC over `/api/ws` |
| CLI | `bot.manage` | `PersonaService` via `createPersonasRuntime()` |
| Channels | `/bot`, `/circle`, `@persona` | same `PersonaService` |
| Thea | reads roster, delegates to a persona home | `personas.theaRoster/theaDelegate` |
| Swarm | personas work as `swarm-bot` peers | `personas.swarmWorker` |
| Forge | intent → LLM proposal → edit → create | `personas.forge` + `personas.bringIntoBeing` |

## Guarantees

- Isolation fails closed with a typed error — never silently downgrades to `direct`.
- Writes are idempotent (create/post/habit-place/speak-to) with durable ids.
- Unknown isolation and malformed bodies are rejected at the zod boundary.
- Locales are bundled (37+) with on-demand AI synthesis for dynamic tags via
  `/api/v2/localization/strings` (`src/i18n/remote-catalog.ts`); English is the source.
