# Voice Sensitive Authorization

`voice.sensitive-authorization` is the governed voice confirmation flow for a
sensitive action. It is not a generic "yes" switch and it does not execute a
payment by itself.

## Flow

1. Prepare an exact action with category, summary, target and optional amount.
2. Zavorth checks the unified `RiskPolicyEngine` posture.
3. If the posture is blocked, no challenge is created.
4. If the posture allows approval, Zavorth speaks or displays a challenge tied
   to an action digest and a short expiry window.
5. The operator answers in natural language. English and Portuguese examples
   are supported, but no single confirmation word is required.
6. Ambiguous answers do not authorize anything.
7. An accepted answer issues a one-use authorization token for the exact
   challenge. The real executor must still consume that token and apply its
   own capability-specific checks.
8. Preparation, acceptance, rejection and expiry are written to the
   tamper-evident risk policy audit ledger.

## Action

The Action Harness exposes the flow as `voice.sensitive-authorization` on all
surfaces. `action.preview` prepares the challenge; `action.apply` confirms it.
The gateway does not convert the spoken response into a generic trusted
operator flag. The challenge service validates the id, expiry, action digest
and confirmation semantics itself.

This keeps payments, account changes and other sensitive operations
provider-agnostic: the authorization layer issues scoped evidence, while the
actual connector or executor remains responsible for executing the action.
