---
name: subagent-driven-development
description: Ship work through small delegated tasks with mandatory staged review.
version: 1.0.0
---

# Subagent-Driven Development

Splits implementation into small delegated tasks, each executed by a fresh
worker and gated by two independent reviewers: one against the spec, one
against overall quality, then a final integration review.

## When to Use

Use this skill when a change is too large for one bounded edit, or when
independent lanes can proceed in parallel without conflicting writes.

## Prerequisites

A plan decomposed into small tasks (each completable in minutes) and the
ability to require that no implementer approves its own work.

## How to Run

1. Decompose the change into small tasks with explicit acceptance criteria.
2. Delegate each task to a fresh worker with only that task's context.
3. Gate results: spec review first, quality review second, integration last.
Done when: each task carries a spec PASS/PASS-able record and an integration
report naming every conflict resolved.

## Quick Reference

- Fresh worker per task; implementers never self-review.
- Spec review precedes quality review.
- Every result ends with a named gate: preflight, revision, escalation, or
  abort.

## Procedure

1. **Plan into minute-sized tasks.** Each task has one deliverable, one
   acceptance criterion, and a declared write-scope. Done when: each task can
   start from a one-paragraph prompt alone.
2. **Assign one fresh worker per task.** Pass only that task's scope; keep a
   running manifest of what was attempted per unit. Done when: the worker's
   reply states the deliverable and the evidence it ran.
3. **Spec review first.** A reviewer that only applies the acceptance
   criteria — no style opinions. Done when: each task is either PASS or back
   in queue with a named failing criterion.
4. **Quality review second.** A reviewer that only looks at shape, clarity,
   and hidden traps, not intent. Done when: quality issues are either
   resolved or escalated with a specific change request.
5. **Integrate.** Merge the passing results; resolve overlaps; run the
   integration verification. Done when: the merged state passes the full
   verification and every task's evidence is attached.

## Pitfalls

- A worker that reviews its own output converges on its own blind spots.
- Quality review before spec review rejects correct work for style reasons.
- Tasks sized in hours, not minutes, re-create the monolith inside the
  process.

## Verification

- [ ] Each task record shows spec PASS before quality PASS.
- [ ] The integration report lists every write conflict and its resolution.
- [ ] The final verification covers the merged result, not the pieces.
