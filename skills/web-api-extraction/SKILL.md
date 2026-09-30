---
name: web-api-extraction
description: Turn a recorded browser session into a replayable HTTP client.
version: 1.0.0
---

# Web API Extraction

Distills a browsing session into a shape report of the site's private JSON
API, so follow-up interactions can replay the endpoint directly instead of
driving a browser each time.

## When to Use

Use this skill when repeated programmatic access to a site is needed, the
site has no public API, and a one-off browser run can capture the traffic
that the site's own app uses.

## Prerequisites

A way to record HTTP traffic while interacting with the site (the agent's
browser tooling with capture enabled), and lawful-use authorization for
replaying the traffic.

## How to Run

1. Capture the session to a HAR file while exercising the feature once.
2. Distill the HAR: keep only data calls, group by endpoint, name params.
3. Write a replay client out of the distilled shapes, then test-replay.

## Quick Reference

- Distill only data requests; noise (images, fonts, analytics) is dropped.
- Never treat a missing response body as proof the request did nothing.
- Cookies and auth headers in a HAR are live secrets; redact them before
  sharing or versioning.

## Procedure

1. **Capture once, deliberately.** Run the feature in the browser, stop the
   capture immediately when done, and store the HAR where the vault gates
   it. Done when: a HAR file exists covering every user action whose effect
   you need to replay.
2. **Filter the data plane.** Read the HAR with the helper and keep only
   XHR/fetch/json entries; the rest (media, tracking pixels, preflights)
   belong to the noise group. Done when: the helper's filtered list is
   meaningfully smaller than the full HAR and no entry left carries an
   obvious secret header.
3. **Group by endpoint.** Distinct (method, path-template) pairs each name
   one operation the app performs; params, headers, and body shape get
   extracted per group. Done when: each group is documented by method,
   path, query params, headers, and body shape.
4. **Redact before replay.** Authorization headers, cookies, session tokens
   found in the report get replaced with vault placeholders; nothing that
   would re-identify the source session stays in the client. Done when:
   the secrets-check reports zero raw secrets in the replay client.
5. **Replay and verify.** Run the replay client against one endpoint the
   app actively uses; a fake-success (HTTP 200 with error-shaped body)
   counts as failure. Done when: replay returns the shape the report
   promised, verified by an assertion on response keys, not HTTP status.

## Pitfalls

- A browser User-Agent is the common reason a replay 403s; pin a modern
  Desktop user-agent and do not let the client claim to be "curl".
- Debounced typeahead tends to send multiple partial queries; replay
  against the final state, not intermediate ones.
- The HAR-adjacent session state (cookies, A/B buckets) biases what the
  replay shows; do not confuse "worked in captured mode" with "works for
  anyone".

## Verification

- [ ] The distilled report names every grouped endpoint and its shape.
- [ ] The replay client asserts on response shape, not status alone.
- [ ] The vault holds every secret the report would otherwise carry.
