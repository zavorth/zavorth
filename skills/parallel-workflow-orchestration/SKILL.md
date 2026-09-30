---
name: parallel-workflow-orchestration
description: Run large multi-unit work safely with deterministic and judged phases.
version: 1.0.0
---

# Parallel Workflow Orchestration

Splits large campaigns over many units into a deterministic collection phase
and a judged repair phase, with adversarial confirmation before anything
ships. Built for work that repeats over dozens or hundreds of artifacts.

## When to Use

Use this skill when many units (files, pages, records, sites) need the same
operation, and a single pass cannot be trusted to finish honestly.

## Prerequisites

A manifest of all units, a way to run the deterministic parts without a
model, and a subagent runtime for judged work.

## How to Run

1. Build the manifest: one row per unit, with a stable id and its inputs.
2. Run the deterministic layer (fetch, parse, render templates) in code.
3. Send judgment calls to judged workers in bounded batches.
4. Confirm results adversarially before merging into the deliverable.

## Quick Reference

- Deterministic work belongs to code, judgment to workers.
- A unit without a manifest row does not exist.
- Adversarial confirmation beats trust.

## Procedure

1. **Manifest the units.** Stable id, input location, expected output
   location, and completion signal per unit. Done when: counting manifest
   rows matches the observed work surface.
2. **Run the deterministic layer in code.** Scripts fetch, parse, and
   template; workers are reserved for judgment. Done when: all rows that do
   not need judgment produce their artifacts unattended.
3. **Fan out judgment in bounded batches.** A workers-per-round ceiling
   sized to the infrastructure (order: one to two dozen); each worker gets a
   manifest slice and writes its own results. Done when: every judged row
   carries a written outcome, not an assumed one.
4. **Confirm adversarially.** Rerun the work fresh for the units that claim
   changes; a second, independent attempt merges its verdicts, and a refuter
   pass drops anything that does not reproduce. Done when: every shipped row
   has at least two consistent outcomes recorded.
5. **Integrate per round.** Merge completed rows before opening the next
   round; a restart doc lists round state so crashing never loses context.
   Done when: the manifest's state column agrees with the integrated tree.

## Pitfalls

- Fanning out judgment work without a manifest loses rows to worker restarts.
- A second attempt that is instructed to agree finds reasons to agree; a
  refuter attempt that looks for contrary evidence keeps it honest.
- Crashing mid-campaign without a restart doc forces the whole plan to be
  re-derived from damaged state.

## Verification

- [ ] Manifests, per-unit outcomes, and confirmation verdicts all exist on
  disk.
- [ ] No unit appears in the deliverable that lacks a refuter-surviving
  verdict.
- [ ] The restart doc makes the campaign resumable from its current state.
