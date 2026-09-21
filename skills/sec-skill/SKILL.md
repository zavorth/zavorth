---
name: sec-skill
description: Entry-point security triage that routes findings to the hardening audit.
version: 1.0.0
---

# Sec Skill

Entry-point triage for security questions. It classifies the concern and routes
deep work to the security-hardening-audit skill.

## When to Use

Use this skill when the user asks whether something is safe, reports a
suspicious finding, or needs a first-pass security opinion.

## Prerequisites

None. Triage is read-only; deep audits run under security-hardening-audit.

## How to Run

1. Classify the concern: secret exposure, injection, auth, dependency, or other.
2. For secrets in text, redact before continuing.
3. If the concern is concrete, hand off to security-hardening-audit.
4. If it is a general question, answer directly with documented reasoning.

## Quick Reference

- Triage here, audit there.
- Redact first, investigate second.

## Procedure

1. Restate the security question in one sentence.
2. Identify the asset at risk and the threat in one line each.
3. Decide: answer now or escalate to the audit skill.
4. On escalation, pass the asset, the threat, and the evidence collected.

## Pitfalls

- Never paste live secrets into the transcript.
- Never declare something safe without checking the relevant surface.
- Never duplicate the full audit; this skill only triages and routes.

## Verification

The run is correct when the concern is classified, secrets are redacted, and
the user knows whether a full audit was started.
