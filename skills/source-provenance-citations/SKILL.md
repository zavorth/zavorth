---
name: source-provenance-citations
description: Cite only what the ledger recorded; never cite from memory.
version: 1.0.0
---

# Source Provenance Citations

Keeps a local ledger of every source the agent has actually fetched, so the
numbers that appear in an answer are ledger indexes, not things the model
remembers.

## When to Use

Use this skill whenever an answer cites sources, references, or evidence —
research briefs, comparison docs, literature summaries, compliance answers.

## Prerequisites

A way to fetch sources (the agent's fetch tool) and write access to a
workspace directory for the ledger file.

## How to Run

1. Fetch a source, add it to the ledger with a stable integer id.
2. Cite only ids the ledger has returned; never invent one.
3. Render the citation block from the ledger at the end.

## Quick Reference

- Number comes from retrieval, not memory.
- Evidence beats impression: verbatim quote in the ledger before the claim.
- `[unverified]` for anything you claim but did not fetch.
- retract: never present a fetch you did not run as a source.

## Procedure

1. **Open the ledger.** Start from the workspace ledger file; initialize it
   if missing. Done when: the ledger path exists and parses.
2. **Register every fetch.** For each source fetched, run the ledger add
   command and record the assigned integer id in your working notes. Done
   when: every claim the final answer will make has a ledger row.
3. **Attach verbatim evidence for claims that need it.** For central claims,
   add an evidence note containing the exact quote backing the claim. Claims
   without evidence are marked unverified before drafting. Done when:
   running the assertion mode with the count of expected supported claims
   exits zero.
4. **Draft using only ids.** Citation numbers in text are the ledger ids
   for the rows created this session; no other numbers. Done when: every
   `[n]` in the draft maps to a row in the ledger.
5. **Render the block.** Use the ledger render command to emit the sources
   block, then append it below the draft. Done when: rendered block matches
   the ledger rows and no rendering claims a source the ledger lacks.
6. **Flag the rest.** Any desired claim that lacks a fetched source keeps
   an `[unverified]` marker on its sentence. Done when: the draft contains
   no unmarked unsupported claims.

## Pitfalls

- A citation id introduced without a ledger add is indistinguishable from
  fabricated evidence.
- Verbatim evidence gate rejects claims that paraphrase beyond the fetched
  text; re-fetch or mark unverified, never weaken the gate.
- Reusing an old ledger from a prior run confuses old evidence with new
  retrieval; each answer needs its own stamped ledger context.

## Verification

- [ ] Every `[n]` in the output resolves to a ledger row.
- [ ] The render block was produced by the ledger, not edited by hand.
- [ ] Claims without unverified markers have verbatim evidence rows.
