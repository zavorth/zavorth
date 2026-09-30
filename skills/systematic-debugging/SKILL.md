---
name: systematic-debugging
description: Isolate and fix defects through a four-phase root-cause method.
version: 1.0.0
---

# Systematic Debugging

Finds the true cause of a defect before any edit, and proves the fix with the
smallest reliable signal. No symptom chasing, no speculative patches.

## When to Use

Use this skill when something fails or behaves unexpectedly and the cause is
not yet proven by evidence.

## Prerequisites

A failing behavior you can observe with the agent's tools: an error message,
a test failure, a wrong output, or a reproducible user report.

## How to Run

1. Reproduce the failure with one command you can run repeatedly.
2. Isolate the failing region until only one suspect remains plausible.
3. Form a falsifiable hypothesis that explains every observation.
4. Apply the minimal change and re-run the reproduction.

## Quick Reference

- Reproduce first, theorize second.
- Minimize before you generalize.
- Three real instances before questioning an architecture.

## Procedure

1. **Build the fastest possible reproduction.** Prefer, in this order: a
   failing unit test, a scripted request against a running service, a recorded
   browser trace replayed offline, a differential loop against a known-good
   artifact, a fuzz loop that hits the failure often. Done when: one command
   turns red in seconds and stays red on repeats.
2. **Cut the search space.** Disable, stub, or bisect subsystems until the
   failure survives only in one layer. Done when: the failure reproduces with
   at least half of the original surface disabled, and the removed surface is
   recorded.
3. **Write one falsifiable hypothesis.** It must explain every observed
   symptom, and propose an observation that would disprove it. Done when: the
   hypothesis names the layer and state involved, and lists the disproving
   observation.
4. **Probe the hypothesis.** Change one variable at a time and read the
   reproduction's signal. Done when: the signal flips exactly with the named
   variable and not with neighbors.
5. **Apply the minimal fix.** Touch only what the hypothesis requires. Done
   when: the reproduction turns green, and every previous observation still
   holds.
6. **Prove and record.** Re-run the reproduction, then the normal path. Write
   the one-line cause and the one-line fix in the commit or report. Done when:
   both runs pass and the report states cause and fix separately.

## Pitfalls

- A green run without a recorded failing baseline proves nothing.
- "It works on my machine" means phase 2 never finished.
- Do not reorder steps; skipping reproduction makes later evidence
  untrustworthy.

## Verification

- [ ] One repeatable red→green command exists and is recorded.
- [ ] The minimal fix touches only the proven layer.
- [ ] The report states the cause and the fix as separate sentences.
