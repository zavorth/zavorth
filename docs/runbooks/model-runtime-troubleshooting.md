# Model Runtime Troubleshooting Runbook

All symptoms go through the same first step — the diagnostics command reads the
canonical runtime without secrets:

```bash
zavorth doctor model-runtime            # human report
zavorth doctor model-runtime --json     # machine-readable (CI smoke; exit 1 when route unresolvable)
zavorth doctor model-runtime --provider <id> [--model <m>]
```

## Reading the report

- `Route:` line — `provider / model via protocol @ endpoint` and
  `credential: env:VAR_NAME | tool-calling: native|emulated|unknown | streaming: ...`.
  Routes never contain secret values.
- `capabilities:` + `evidence:` — each value shows its source
  (`catalog` / `adapter` / `observed` / `probe`); observed evidence carries an
  expiry (`until <ISO>`), the behavioral learning TTL.
- `Circuit breakers:` — per provider `state` (CLOSED / OPEN / HALF_OPEN) and
  failure counts.
- `Surfaces:` — per-surface attempt/fallback connectivity (CLI, dashboard, ACP,
  Telegram, ...) from canonical telemetry.

## Failure classes → next step

Every canonical error message ends with `Next step: ...`. Classes:

| Class | Meaning | Typical next step |
|---|---|---|
| `authentication` | 401 / bad key | Fix the credential named by `credentialRef`; re-run `zavorth doctor model-runtime`. NEVER hops providers — the runtime will not switch vendors on auth errors. |
| `authorization` | 403 permission | Confirm the account/key allows this model. |
| `not_found` | 404 / unknown model | Pick an installed model or a provider that serves it (`zavorth providers switch`). |
| `rate_limited` | 429 / quota | Wait the reported retry-after (honored by bounded backoff, capped 8s) or switch model. |
| `invalid_request` | 400 / schema | Fix the payload/tool schema — deterministic, not retried. |
| `provider_unavailable` | 5xx / overloaded | Retry shortly; user-stack fallback advances automatically when allowed. |
| `network` | timeout/DNS/socket | Check connectivity/endpoint base URL. |
| `malformed_response` | unparsable reply | Inspect sanitized diagnostics + `routeReceiptId`. |
| `aborted` | caller cancellation | Not an error — re-issue if unintended (voice barge-in, live steering, cancellation). |
| `unknown` | unclassifiable | Route receipt + sanitized message; do not assume vendor failover. |

## Symptom quick table

| Symptom | First check | Likely cause / fix |
|---|---|---|
| `No provider selected` in any surface | `zavorth doctor model-runtime` shows route `unavailable` | No selection: `zavorth providers switch <id>` or `LLM_PROVIDER` env; then `--provider` check. |
| Model answers but no tools ever fire | Route `tool-calling: unknown` | Provider not observed yet — make one tool request once; observed evidence turns it `native`/`emulated`. Or a plugin declared `tools: false` (by design). |
| Tool call rejected: `unknown_tool` | Receipt diagnostics `toolCallValidation` | The name isn't in the declared set — expose/approve the tool in the run; the runtime never executes undeclared calls. |
| Tool args broken JSON | same, `repaired: true/false` | The centralized repair fixes common malformations; unrepairable args are rejected with reason, not executed. |
| Fallback "skips" a provider | `Circuit breakers:` shows OPEN | Hot-path breaker for that provider is open; wait the reset window or fix the provider; other providers advance per policy. |
| Credential error on fallback provider | Route `credential:` differs per provider | Working as designed — refs are per-provider; provider A's model/key never rides to provider B. |
| External agent degraded | Receipt `transportNotices` | Notice shows lost richer transport (`acp -> mcp`...), sanitized reason and class; re-probe via onboarding/certify flows. |
| Agent loop ends early | Run metadata `agentTurnState` (`rounds`, `maxRounds`, `aborted`, `approvalDeferred`) | Budget hit, cancellation or deferred side effects awaiting approval — check `agentRoundReceipts` for the exact outcome per round. |
| A surface behaves differently than another | `Surfaces:` lines should show the same route | By design impossible for route/policy: all surfaces share ONE engine via the composition root. If telemetry shows divergence, capture `--json` output and the failing `routeReceiptId`. |

## Receipt forensics

Every canonical call carries `metadata.routeReceipt` (id = route's
`routeReceiptId`): requested vs resolved provider, allowed/used fallback, and
per-attempt `{provider, model, status, durationMs, sanitized error}`. Grep logs
by `routeReceiptId` to reconstruct the exact route decisions. Receipts are
schema-validated at emission and free of secrets by contract.

## Safety rules that never relax

- `always-blocked` / destructive tools require explicit approval; failures are
  surfaced, never hidden behind retries.
- Authentication/authorization failures never hop providers.
- A textual answer without a validated tool call never becomes a tool call.
