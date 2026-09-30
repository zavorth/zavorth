---
name: api-integration-diagnostics
description: Isolate failing API calls layer by layer before touching code.
version: 1.0.0
---

# API Integration Diagnostics

Classifies a failing HTTP integration against six ordered layers so the next
edit lands on the failing layer, not on the symptoms that appear outside it.

## When to Use

Use this skill whenever a third-party or internal HTTP call fails, times out,
returns unexpected data, or behaves inconsistently under pressure.

## Prerequisites

A failing request you can replay with terminal access (curl or the agent's
fetch tool), and any credentials in use reachable through the vault.

## How to Run

1. Replay the exact failing request manually and capture status, timing, and
   correlation id.
2. Walk the six layers in order until the failing layer is named.
3. Only then modify request shape, credentials, retry policy, or parse code.

## Quick Reference

- Replay first: one manual request with timing output.
- Lowest failing layer wins; anything above is a symptom.
- Redact tokens out of every log and report you produce.

## Procedure

1. **Connect / timeout layer.** Separate connect-time from read-time with
   timing flags; connect failures before first byte differ from stalls
   mid-read. Done when: you can state which of DNS/TCP/TLS/handshake/read
   failed, in numbers.
2. **TLS layer.** Handshake errors, certificate dates, name mismatches. Done
   when: TLS evidence is captured with handshake-level flags.
3. **Auth layer.** Decode the token payload, check expiry in UTC, check
   scope/audience claims. A 401 from expired token is an auth-layer finding,
  even if the service then returns other statuses. Done when: the auth
   verdict stands even with a freshly minted token.
4. **Request format layer.** Body encoding traps (form body vs JSON body on
   the same endpoint), Content-Type and Accept headers, and parameter
   placement. Done when: the request replay matches a known-good one byte
   for byte at the application layer.
5. **Response parse layer.** Null handling, envelope vs data conventions,
   field pagination, numeric coercion, charset. Done when: the same bytes
   your code parses also parse correctly in a manual replay.
6. **Semantics layer.** The call succeeded and was parsed correctly; the
   meaning is wrong. Pagination missed, idempotency key reused, wrong
   entity variant. Done when: a documented contract claim decides whether
   the behavior is by design or by defect.
7. **Record a smoke entry.** Add the failing case to a regression smoke
   suite once fixed. Done when: the smoke suite replay flags a regression
   if the same layer fails again.

## Pitfalls

- Retrying a 401 is an auth smell, not a connectivity smell.
- A parsed 200 with wrong data still fails; do not stop at layer 5.
- Correlation ids belong in every report; vendor teams cannot debug without
  them.

## Verification

- [ ] The named failing layer produces a replayable reproduction.
- [ ] The fix lands exclusively on that layer's configuration or code.
- [ ] A smoke-suite entry exists for the regression you fixed.
