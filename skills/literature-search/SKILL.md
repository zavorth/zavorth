---
name: literature-search
description: Search academic literature keylessly with versioned, verified results.
version: 1.0.0
---

# Literature Search

Finds academic papers through keyless public APIs, keeps the version of what
was read separate from what was cited, and never upgrades abstract-reading
into full knowledge.

## When to Use

Use this skill when a question needs primary literature evidence or when a
research answer must cite papers by exact version.

## Prerequisites

Network access from the fetch tool (HTTPS to public endpoints) and a place
to record the search session.

## How to Run

1. Query the catalog with a focused term; capture the result set as JSON.
2. Enrich candidates (read abstract, check withdrawal/retraction signals).
3. Cite the version actually read, not the latest.

## Quick Reference

- Keyless: do not start with "get an API key"; the whole flow must work
  without one.
- Version pinning matters: a claim is about the copy you read.
- Withdrawn/retracted beats cited: if a paper was withdrawn, say so ahead
  of the argument.

## Procedure

1. **Run the keyless search.** Use the helper against the public index with
   your focused query and a small result cap. Done when: a JSON result list
   exists with fields you can re-inspect later.
2. **Rank by fit, then freshness.** Pick papers whose abstract actually
   addresses the question; prefer stable ids over link titles. Done when:
   the top few candidates carry a reason recorded next to each.
3. **Check version and withdrawal signals.** The served copy's version id
   is the one you cite; detect known withdrawal flags and treat a withdrawn
   candidate as unusable even if its abstract reads well. Done when: every
   surviving candidate has an explicit version key, and any withdrawn one
   has been dropped or has been quoted only as "withdrawn" evidence.
4. **Enrich selectively.** For survivors, run the enrichment lookup to pull
   citation counts, author footprint, and adjacent work. Done when: each
   surviving candidate carries the additional data you will cite.
5. **Write, citing only fetched versions.** Claims quote only what survived
   steps 2–4, by version id. Comments about reputation ("highly cited") come
   from the enrichment fields, not from memory. Done when: every numeric
   claim maps to a fetched field.

## Pitfalls

- Abstract-level access is the common case; full text claims require the
  full text to have been fetched, not assumed.
- Old papers with big citation counts are not current evidence; pick a
  claim window explicitly.
- Aggregator metadata (title fragment, author truncation) differs across
  mirrors; pin the catalog that produced the data in the session log.

## Verification

- [ ] The session log names every endpoint hit and the result-set size.
- [ ] Every cited paper has a version id present in the fetched record.
- [ ] Withdrawn/retracted candidates are absent from the forward narrative,
  or called out as such.
