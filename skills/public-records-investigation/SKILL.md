---
name: public-records-investigation
description: Trace entities through public registries with confidence-typed resolution.
version: 1.0.0
---

# Public Records Investigation

Follows an entity trail across public registries (corporate, government
spending, court, sanctions, archived web, news) with three-tier identity
resolution and explicit confidence on every linkage.

## When to Use

Use this skill when the question is which legal entities own, owed, were
sanctioned, litigated, employed, or moved — money, control, or evidence of
association.

## Prerequisites

Fetch access to the target registry endpoints; a file the agent can treat as
the evidence chain for this run.

## How to Run

1. Define the entity perimeter: legal names, known aliases, jurisdiction.
2. Pull each applicable registry with the helper; normalize to a shared row
   shape.
3. Resolve candidates across sources with a named confidence tier before
   drawing conclusions.

## Quick Reference

- Candidates are not conclusions; entity resolution names the probability
  tier.
- Source heterogeneity is the product; do not collapse different entity
  shapes into one.
- Confidence must travel with the claim.
- Lawful-use only; private data, paid leaks, or credential-stuffed lists
  are out of scope.

## Procedure

1. **Anchor the seed identifiers.** Legal name, jurisdiction, known
   associated persons, registration identifiers if already present. Done
   when: the investigation plan lists anchor values and the open question
   each anchors to.
2. **Pull per registry.** Run the helper against each relevant source with
   author, jurisdiction, and time window explicit; keep raw envelopes for
   audit. Done when: each source used leaves a per-run artifact with numbers
   (rows fetched, curl/status line, endpoint).
3. **Normalize.** Align rows to a common shape: name, identifier, date,
   amount, source label. Do not coalesce variants of the identifier. Done
   when: a single normalized file can be sorted by date to read the trail.
4. **Resolve with confidence.** For each new candidate identity, compute
   its tier: exact (identifiers numerically identical), fuzzy (name token
   overlap above threshold), or token-overlap (the weak baseline); attach a
   confidence value to every step of the trail that uses it. Done when: no
   claim crosses tier boundaries without an explicit justification.
5. **Build the evidence chain.** Each conclusion links the rows that led
   there; a report sentence is written only after the chain has a path
   through normalized rows. Done when: every conclusion cites row ids and
   the chain replay reproduces it.

## Pitfalls

- A name that looks identical across sources still may be different people;
  exact-tier linkage needs a durable identifier.
- Treating a sanction-list entry that only partially matches as a hit is a
  legal and factual error, not just a bad practice.
- An entity-resolution score is evidence about linkage, not about truth;
  confidence must survive in the prose.

## Verification

- [ ] Every claim in the report names its chain rows and their tier.
- [ ] The evidence chain replays to the same conclusions from the raw
  artifacts.
- [ ] Lawful-use statement included; no private, leaked, or paid-source
  data in the run.
