# Item Schema and Output

## Tracked item fields

| Field | Rule |
|---|---|
| id | Stable within the run; reused when the item matches an existing record |
| evidence type | Decision, proposal, commitment, obligation, prohibition, question, or risk |
| outcome | A concrete, verifiable result — "send the spec to Dana", not "spec stuff" |
| owner | Named person or source-defined role, else `unresolved` |
| deadline | Stated date or computable rule, else `unresolved` with the rule in notes |
| dependency | What must happen first, when the source says so |
| acceptance | How an observer would know it is done |
| source quote | Verbatim words from the source, exactly as written |
| location | File plus page, section, timestamp, or note heading |
| confidence | High, or low with the reason: poor scan, ambiguous wording |

`unresolved` is a value, not a failure. An item with unresolved fields is a
correct extraction of an incomplete source; an item with invented fields is
a corrupt one.

## Output list format

Present the tracked list grouped by evidence type, in this order:

1. Decisions made
2. Commitments and obligations — the action items proper
3. Prohibitions
4. Proposals not decided
5. Questions and blockers
6. Risks and dependencies
7. Context facts, summarized

Under the list, add: the source inventory with dates and versions, the
contradictions found, and the low-confidence passages. Nothing in the list
may lack a quote; nothing outside the list may silently do the quoting.

## Filing proposal

For each proposed filing, show:

- destination — the tickets/notes surface, named
- operation — create, or update with the matched record linked
- the item id it corresponds to
- field mapping — which item fields land in which destination fields
- what stays behind — source quotes abbreviated where the destination does
  not need the full text, and sensitive bulk text not copied at all

After the user approves, write only the approved rows, attach provenance —
source name, date, location — to each created or updated record, and read
every record back from the destination (assignee, dates, links) before
reporting success. On an ambiguous write failure, search the destination
for the record before retrying, so nothing is filed twice.
