# Evidence Types

Both input branches feed the same discipline: split first, judge second,
and never let one type leak into another.

## Branch A — meeting notes

- **Decisions made** — the group settled something: "we're going with option
  B", "approved", "shipping it". Requires agreement language, not
  enthusiasm.
- **Proposals not decided** — someone floated it; nobody closed on it.
  "Maybe we could…", "I'd like to propose…". These stay proposals even if
  the room sounded positive.
- **Explicit commitments** — a named person took work: "I'll send the
  spec", "Dana owns the migration". First person and passive both count;
  "someone should" does not.
- **Questions and blockers** — open items that stop or slow the work,
  including the questions the meeting ran out of time for.
- **Risks and dependencies** — conditions that gate the work: "we can't
  start until legal clears it".
- **Context facts** — background with no follow-through attached. Useful
  for framing; excluded from the action list.

## Branch B — documents

- **Parties and defined terms** — who is bound, and the vocabulary the
  document defines for itself. A "Client" in a contract is a defined term,
  not necessarily the word "client".
- **Dates and deadlines** — every stated date, each with its trigger.
  "Within 30 days of signature" is a rule for computing a date, not a date.
- **Money and quantities** — amounts, currencies, volumes, and what they
  are contingent on.
- **Obligations and prohibitions** — what a party must do, and what a party
  must not do. Keep the two apart; they fail differently.
- **Approvals and signatures** — who signs, who approves, and which
  conditions precede them.
- **Exceptions and risks** — carve-outs, termination triggers, liability
  caps, escape clauses.
- **Ambiguous or unreadable passages** — anything the extraction could not
  resolve, carried with its confidence instead of being smoothed over.

## Modality ladder

"May" grants permission and creates no duty. "Should" recommends and binds
no one. "Must" obligates. When converting to items, only "must" and its
relatives — "shall", or "will" inside a commitment — yield an obligation;
"should" yields a recommendation marked as such; "may" yields context at
most. Never upgrade modality during extraction or summarization.

## What counts as explicit

- **Explicit owner** — a named person, or a role the source itself defines
  ("the data protection officer"). "The team", "we", "someone", and "TBD"
  are not owners; the field is `unresolved`.
- **Explicit deadline** — a calendar date, or a computable rule anchored to
  a stated event. "Within 30 days of signature" becomes computable once the
  signature date is known; until then the deadline is `unresolved` with the
  rule recorded in the item's notes.
- **Urgency is not a date** — "asap", "urgently", "by close of business if
  possible" never become deadlines.

## Contradictions

When two sources — or two passages inside one source — disagree, whether
on the deadline for the same obligation or on who owns it, carry both with
their citations and flag the conflict. Never average, never silently pick
the stricter value, never drop the loser.
