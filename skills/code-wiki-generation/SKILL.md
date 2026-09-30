---
name: code-wiki-generation
description: Produce a file-anchored living wiki for a repository.
version: 1.0.0
---

# Code Wiki Generation

Generates a repository wiki that cannot drift silently: every claim points at
a file and line, structural diagrams redraw from the name the anchor carries,
and a content fingerprint decides whether a rerun is needed.

## When to Use

Use this skill when a repo needs durable navigation docs that survive code
movement — onboarding, architecture review, change planning.

## Prerequisites

Read access to the repository and a place to write the generated page tree.

## How to Run

1. Inventory the tree and hash the relevant files.
2. Write pages that cite file:line anchors for every structural claim.
3. Re-generate anchors only where content hashes moved.

## Quick Reference

- A claim without an anchor is an unverified claim.
- Diagrams redraw from anchors, never from memory.
- Rag only the pages whose hashes moved.

## Procedure

1. **Fingerprint first.** Hash the source files that will anchor claims;
   skip regeneration for files whose hashes match the previous snapshot.
   Done when: the run report lists files checked, files moved, files skipped.
2. **Anchor every claim.** A structural statement must cite file:line ranges
   it was verified against. Diagrams (Mermaid, dependency trees) redraw from
   those anchors, so a rename breaks the diagram until rerendered — visible
   breakage, never silent drift. Done when: a sample of claims spot-check
   against the anchors.
3. **Read the tree honestly.** Do not infer motivation from naming alone;
   cite the behavior evidence. Done when: design-intent sentences all carry
   both an anchor and the observed behavior that justifies them.
4. **Publish a delta.** The rerun output names exact pages changed, exact
   anchors updated, and any anchor whose content changed in a way the page
   did not notice. Done when: the delta report is stamped with run time and
   counts.

## Pitfalls

- A wiki paragraph that reads smoothly but anchors nothing is worse than a
  missing paragraph.
- Content-hash skipping saves cost but makes property changes invisible if
  the fingerprint forgets metadata you later depend on; keep the hash
  inputs explicit.
- Architecture intent is not in the code; a wiki must mark intent as
  authored context, not derived fact.

## Verification

- [ ] Sampled claims spot-check against their anchors.
- [ ] The rerun delta names only pages with moved hashes.
- [ ] Every diagram carries at least one citation a reader can open.
