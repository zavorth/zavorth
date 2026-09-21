---
name: demo-skill
description: Safe showcase skill that demonstrates skill mechanics without side effects.
version: 1.0.0
---

# Demo Skill

Reference skill that demonstrates skill mechanics end to end without side effects.

## When to Use

Use this skill when learning how skills load, when smoke-testing the skill
pipeline, or when needing a guaranteed side-effect-free example.

## Prerequisites

None. This skill reads files only and never writes, executes, or calls tools
with side effects.

## How to Run

1. Confirm the request is a demonstration, not real work.
2. Use read_file on the referenced path when needed.
3. Narrate what a real skill would do instead of doing it.

## Quick Reference

- Read-only by design.
- No configuration, no secrets, no network.

## Procedure

1. Restate the demo goal in one sentence.
2. Show the skill file that would handle the real task.
3. Explain each step the real skill would take.
4. End with pointers to real skills for the actual job.

## Pitfalls

- Never perform real writes or executions while demonstrating.
- Never present demo output as real results.

## Verification

The run is correct when nothing changed on disk and the user can name the
real skill for their task.
