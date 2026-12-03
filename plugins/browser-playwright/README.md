# browser-playwright

First-party Plugin OS surface for the single shared browser runtime. It never
launches a competing browser: navigation, sessions, capacity, and eviction are
owned by the shared runtime used by Meeting, automation, extraction, and QA.

## Capabilities

- `browser.status` — runtime readiness and sanitized configuration.
- `browser.open` — `{ url }`; opens one page on the shared runtime.
- `browser.runtime` — `{ action }` with `status`, `list`, `ensure`, `release`,
  `release_idle`.

The plugin also registers the specialized `browser` provider
`shared-runtime` so Plugin OS hosts can resolve the runtime without a second
Playwright owner.

## Enable

```bash
zavorth plugins enable browser-playwright --yes
```

Provisioning and configuration stay under `system_config` subsystem `browser`
and require approval in balanced posture.
