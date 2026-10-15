# ADR F: Contained mode requires Secret Masking / DLP on reads

- Status: Accepted (recorded; not implemented — deferred by design)
- Date: 2026-10-15
- Scope: read tools, context assembly, contained/sandboxed execution modes

## Context

Write and egress paths are governed (mandates, approval cards, egress
proxies, surrogate tokens). Read paths are comparatively open: file reads
and workspace inspection feed model context with no data-loss-prevention
stage. A contained execution mode that is considered "safe" because it
cannot mutate anything can still exfiltrate: secrets read from local files
can travel out through any later authorized egress, model memory, or simply
into transcripts and receipts.

## Decision

Before any "contained mode" (read-only / sandboxed posture) is advertised as
a safe execution tier, its read path must include a Secret Masking / DLP
stage:

- every read that enters model context passes a deterministic
  secret-detection and masking stage (credential patterns, key material,
  token formats) before the content joins the context window;
- masked tokens are replaced by surrogate references resolvable only through
  the existing SurrogateTokenService flow, never inline;
- the DLP stage is deterministic (rule-driven), not model-driven, and its
  decisions are auditable;
- contained mode without an active DLP stage must be declared unsafe for
  secret-adjacent workspaces rather than silently degraded.

## Consequences

- Read-only ceases to be a blind spot in the data-loss story.
- Surrogate tokens become the single path for secret material to reach a
  governed use.
- Deterministic masking keeps the stage itself out of the
  prompt-injection trust zone (aligns with ADR E).
- Requires a shared detection rule pack plus read-tool plumbing; recorded
  now so "contained mode" is never shipped as a safety claim without it.

## Relations

- Extends the existing SurrogateTokenService and SecretSanitizer seams.
- Pairs with ADR E (deterministic layer discipline) and the Sentinel taint
  quarantine (CORRECTION A).
