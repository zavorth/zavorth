# Contributing to Zavorth

Thanks for helping make Zavorth better.

## Ground rules

1. **No secrets** — never commit keys, tokens, `.env`, or private workspaces.
2. **Small PRs** — focused changes review faster and land safer.
3. **Honest status** — don’t claim a channel/provider is live unless it is.
4. **Trust model** — preserve preview / approval / receipt paths for risky work.

## Dev setup

```bash
git clone https://github.com/zavorth/zavorth.git
cd zavorth
npm install
```

Useful checks:

```bash
npm run runtime:check          # TypeScript noEmit
npm run test:ci:security       # security CI group
npm run test:ci:channels       # channels CI group
```

## Running tests

The Jest suite is split into groups (`scripts/run-jest-ci-groups.mjs`). Groups are
classified as **fast** (light, parallel) or **slow** (boot real HTTP/SQLite, run
in-band). Use the lane that matches your feedback loop:

```bash
npm run test:fast              # all fast groups — the default local loop
npm run test:slow              # heavy groups (runtime-agent, platform, domain-services, ...)
npm run test:changed           # only tests touching files you modified
npm run test:groups            # list every group with its fast/slow lane
npm run test:group security    # run a single group by id
npm run test:group fast        # same as test:fast
npm run test:group slow        # same as test:slow
```

`npm test` still runs every group sequentially (the full CI matrix). Prefer
`test:fast` during development and let CI run the slow lane on pull requests.

Apps under `apps/` use Vitest with their own configs and are not part of these
Jest groups.

Desktop app (optional):

```bash
cd apps/zavorth-desktop
npm install
npm run dev
```

## Pull requests

- Describe **what** changed and **why**
- Link related issues
- Note how you verified (commands + results)
- Update docs when public CLI / security / UX contracts change

## Issue reports

Use the issue templates when possible:

- Bug report
- Feature request
- Security hardening (non-sensitive suggestions only)

For real vulnerabilities, see [SECURITY.md](SECURITY.md).

## Code style

- TypeScript-first in `src/`
- Prefer clear names over clever abstractions
- Keep public CLI surface documented (`zavorth product commands`)

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
