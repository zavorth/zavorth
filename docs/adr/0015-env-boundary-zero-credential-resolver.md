# ADR 0015: Zero Env Boundary — Single Credential Resolver Layer

## Status
Accepted

## Context
The `env-boundary-ratchet` gate currently fails on the `secret` category: 94 files outside `src/shared/config/**` read `process.env` directly for secrets (API keys, tokens, certificates). The gate's `boundaryPaths` incorrectly exempts `src/domain/providers/**` (16 files, 41 secret vars) and references a phantom `src/config/**` that doesn't exist. The ratchet is monotonic (ceilings only decrease).

Root cause: no single credential resolution layer exists. Code uses `config?.x ?? process.env.X` fallbacks, ignores `zavorth.yml`/vault, and duplicates secret reads (e.g., `ZAVORTH_AUDIT_HASH_KEY` read in 6 files).

## Decision
Implement a **single credential resolver** in `src/shared/config/` (the actual config layer) that:
1. Defines `SecretRef` type and `resolveSecret(ref)` accessor
2. Implements precedence: `argv > process.env > .env > zavorth.yml > vault`
3. Exposes domain-grouped accessors: `providerKeys`, `auditKey`, `surfaceTokens`, `toolKeys`, `connectorCredentials`, `vaultKey`
4. Replaces all 94 direct reads via 6 ordered layers

### Layer 1 — Credential Resolver (foundation)
Create `src/shared/config/credentials.ts` with typed accessors. No behavioral change elsewhere yet.

### Layer 2 — Connector fallbacks (mechanical, ~20 files)
Remove `?? process.env.X` from connector clients; require credential via injected config or resolver.

### Layer 3 — Service/tool injection by variable family (~55 files, 6 groups)
- Provider keys (GEMINI/OPENAI/ANTHROPIC/GROQ/DEEPSEEK) → `providerKeys`
- Audit HMAC key (`ZAVORTH_AUDIT_HASH_KEY` ×6) → `auditKey`
- Surface tokens (`ZAVORTH_WEB_AUTH_TOKEN`, `ZAVORTH_PLATFORM_PUBLISH_TOKEN`, `ZAVORTH_OPERATOR_APPROVAL_TOKEN`, etc.) → `surfaceTokens`
- Tool credentials (EXA, FIRECRAWL, ELEVENLABS, SPOTIFY, HOME_ASSISTANT, MAILGUN, FAL, RUNWAY) → `toolKeys`
- Channel credentials (TELEGRAM, SLACK, DISCORD, ZULIP, WHATSAPP) → reuse channel config
- Vault/master key (`ZAVORTH_CREDENTIAL_MASTER_KEY`, `ZAVORTH_VAULT_KEY`) → `vaultKey`

### Layer 4 — Existence checks by state (~8 files)
Replace `Boolean(process.env.X)` with `credentials.isConfigured('gemini')` etc.

### Layer 5 — Remove anti-patterns
- `DesktopConfigBridgeService`: delete `process.env` writes; receive config/`SecretRef` in constructor
- `ZavorthDailyUseScenarioTestService`: fix fixture string literal (not a real env read)

### Layer 6 — Close the gate
- Update ceilings to actual counts (secret: 0)
- Remove `src/domain/providers/**` from `boundaryPaths` (adapters receive, don't read)
- Fix phantom `src/config/**` → `src/shared/config/**`
- Extend gate scan to `packages/` (currently skipped)

## Alternatives Considered
1. **Add paths to `boundaryPaths`** — Rejected: masks wrong architecture, ratchet becomes fiction.
2. **Partial fix (Layer 2+3 only)** — Rejected: leaves ~30 reads, gate still fails, debt returns.
3. **Per-file wrapper functions** — Rejected: duplicates resolver logic, no single source of truth.

## Consequences
### Positive
- Single source of truth for all credentials
- `zavorth.yml`/vault finally respected everywhere
- `doctor`/status accurately reflects configuration state
- Provider adapters become pure (receive keys, never read env)
- Gate becomes meaningful architectural invariant

### Negative
- ~90 files touched across 6 commits
- Requires DI propagation to ~55 services/tools (mitigated: resolver is importable singleton)
- `DesktopConfigBridgeService` deletion may affect desktop integration (mitigated: it only wrote env for child processes; replacement uses explicit config)

## Reversibility Cost
Low. Resolver is a pure module; revert = delete file + restore `process.env` reads (git history). No schema migrations.

## Implementation Notes
- Resolver uses existing `src/shared/config/env.ts` Zod schema as source of truth
- `SecretRef` = `{ name: string; domain?: 'provider'|'audit'|'surface'|'tool'|'connector'|'vault' }`
- `MissingCredentialError` thrown at *use* time, not import time (lazy)
- All layers verified by `npm run verify:fast` + `verify:packages-code` after each commit

## References
- `config/env-boundary-ratchet.json` (gate config)
- `scripts/env-boundary-ratchet.mjs` (gate implementation)
- `src/shared/config/env.ts` (existing Zod schema)
- Phase 4 migration (already moved adapters to DDD locations)