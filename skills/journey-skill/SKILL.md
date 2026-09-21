---
name: journey-skill
description: Maps user journeys for features from trigger to done with acceptance.
version: 1.0.0
---

# Journey Skill

Maps the user journey of a feature from trigger to done, with actors, steps,
and acceptance per step.

## When to Use

Use this skill when shaping a feature, reviewing UX flow, or finding gaps
between what the user wants and what the system does.

## Prerequisites

Know the primary actor and the trigger that starts the journey.

## How to Run

1. Name the actor, the trigger, and the definition of done.
2. List each step with the actor action and the system response.
3. Mark error and edge branches on the relevant steps.
4. Attach one acceptance check per step.

## Quick Reference

- One actor per journey; split when actors diverge.
- Every step has a system response and an acceptance check.

## Procedure

1. Confirm actor, trigger, and done; ask when missing.
2. Draft the happy path first, then add branches.
3. Use read_file to ground steps in the real screens or commands.
4. Review for missing states: empty, loading, error, and recovery.
5. Output the journey as a numbered list with acceptance checks inline.

## Pitfalls

- Never mix two actors in one journey.
- Never leave a step without a system response.
- Never describe UI that does not exist without flagging it as proposed.

## Verification

The run is correct when every step has an acceptance check and the edge
branches are named explicitly.
