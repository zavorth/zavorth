# Memory — how Zavorth remembers

> The operator-facing description of the memory plane. What the system
> remembers, where it puts it, how you inspect it, and what it will never
> ask you to do.
>
> Implementation detail: `docs/adr/0002-session-context-and-memory-scope.md`
> (the decision), `docs/memory-isolation.md` (before/after),
> `docs/inspirations.md` (where the ideas came from),
> `docs/legacy-memory-inventory.md` (what was removed and why).
>
> This file lives in `docs/` on purpose: the repository reserves the root
> `MEMORY.md` for the runtime persona of an installation, which is
> generated per machine and is not versioned.

---

## The short version

Zavorth remembers things **per project**, automatically. You never choose a
workspace, never approve a memory, never configure a whitelist. The system
knows which project a conversation belongs to, puts the fact there, and can
show you — at any time — where everything lives.

The one command you need is the one that already existed:

```bash
zavorth doctor          # what does the memory plane look like right now?
zavorth doctor --fix    # repair what can be repaired, without asking
```

`--repair` is a synonym of `--fix`.

---

## Where a memory lives

Every memory belongs to exactly one **scope**. A scope is an *identity*, not
a folder name:

| Scope | What it is | Example |
|---|---|---|
| **anchor** | the project the session is in | `project:default/7f3a…` |
| **profile** | your own facts, shared across your projects | `profile:default` |
| **session** | the scratch space of one conversation | never persisted across sessions |

The **anchor** of a session is decided **once**, when the session starts, and
never moves. If you open a file from another folder during the conversation,
the memory of that conversation stays with your project — the file's path is
recorded as *provenance*, not as a new home.

The rule for reading is deliberately narrow:

> A recall reads **the anchor of the session + the personal profile of that
> same profile**. It never reads another profile.

The rule for writing is asymmetric:

> Without evidence, a fact stays in the **anchor**. It is promoted to the
> **personal profile** only when the evidence says it belongs to you in more
> than one project.

---

## What happens when the classification is wrong

Nothing is lost. That is the guarantee.

A misclassification can only put a fact in the wrong **scope**. The fact is
still stored, still readable, still counted, and still shows its provenance
(level, reason and confidence travel with it). From there it is corrected
automatically — by reuse across projects, or by the doctor.

**No write is ever rejected because of its scope.** A scope decision is a
placement decision, never a permission decision.

---

## What the doctor checks

`zavorth doctor` reads what the memory wrote and tells you what it found:

| Check | What it means when it fails |
|---|---|
| `scope-index-health` | the composite index or the scope columns are missing |
| `orphan-scope` | a fact belongs to a scope nobody can read back |
| `semantic-overlap` | the same fact exists in two scopes (a shadow) |
| `profile-project-fact` | a fact of one project sits in the personal profile |
| `low-confidence-classification` | a placement the system was not sure about |
| `missing-provenance` | a fact with no receipt behind it |
| `mnemos-scope-collection` | the vector vault has no collection for a scope |
| `scope-drift` | one session wrote to more than one scope |

`--fix` repairs what is repairable **without you**: it demotes a project fact
that sits in the personal profile back to its project, hides a shadow, gives
a fact without a receipt one, and re-homes a fact whose project moved.

**It never deletes a fact of yours.** The garbage collector only demotes too:
a personal fact nobody has hit in 90 days loses priority, it does not
disappear.

### `skipped` is not `ok`

A check whose facts could not be reached is reported as **skipped**, with its
name. That is different from "healthy": it means the system could not
verify, not that there is nothing to verify. If the gateway is down, the
checks that depend on project facts are skipped — not passed.

---

## Where the memory actually is

| Store | What lives there |
|---|---|
| `user_memory` | the facts (encrypted value, scope, layer, TTL, recall count) |
| `user_memory_history` | superseded versions, each keeping its scope |
| the vector vault | one collection per scope, plus a blind index for lexical recall |

There is exactly **one** memory store. The parallel learning table that used
to exist was removed; the learning loop writes through the same path as
everything else.

---

## What happened to the memory that used to be here

It was deleted. The product launches with an empty memory, and there is no
migration of old data and no compatibility mode.

This is deliberate: to migrate, the system would have to decide which scope
each old row belongs to — and that decision would be a **guess**, which is
the exact problem this work exists to remove. The old rows also carried the
old bug (61,5% of them had no scope at all, so they were visible everywhere).

Reversal, if ever needed: `git revert` the change and recreate the database.
No migration code exists to maintain.

---

## The rules the build enforces

The old behaviour cannot come back by accident. The build fails if any of it
reappears:

- a scope derived from the last path segment;
- a scope rewritten every turn ("the last scope seen");
- a workspace hint on a recall;
- a filter where a null scope means global;
- the legacy gateway workspace resolver;
- the single unscoped vector collection;
- the orphan `memory-repair` command;
- the parallel learning store (it may only be named by the line that drops
  it);
- and, inside the memory plane itself, the words `compat` / `legacy`, the
  `@deprecated` annotation and the `TODO-legacy` marker — including in the
  **name of a file**.

```bash
npm run memory:legacy-purge:check   # runs as part of npm run gate
```

---

## If you are reading this while writing code

- One decision, one place. The scope decision lives in
  `SessionAnchorResolver`; the classification decision in
  `MemoryWriteScopeResolver`; the governance in `zavorth doctor`.
- Absence is not permission. `scope_id` is `NOT NULL`; a recall without a
  scope is an invalid query, not "read everything".
- The identity never comes from a label or a path.
- The write gate reads the **raw** text. Redaction is what the store
  receives, never what the judge sees.
- A declared risk may raise the verdict, never lower it. A blocked write
  never persists, in any layer.
- The clock and the embedding capability are injected: the plane dates the
  fact, and the query vector and the fact vector come from the same space.
- The candidacy of a recall is **lexical**; the vector only reorders.
- No comments in the code that merely restate the code.
