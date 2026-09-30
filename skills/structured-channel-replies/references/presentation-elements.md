# Presentation Elements

Element vocabulary for the neutral structure. Exact field names,
availability, and limits come from the messaging tool's hints for the
destination channel; this file names the semantics.

## Element semantics

- Heading: one short line naming the block — the outcome, not the topic.
- Context: small print such as timestamps, counts, or sources, kept apart
  from the body.
- Separator: a visual break between stages of a report.
- Section: a titled block carrying one idea with its supporting detail.
- Table: rows a reader scans in columns; for comparisons, not prose.
- Chart: a trend a table cannot show; only where the channel renders it.
- Buttons: two to four one-click choices, each with conversational
  semantics.
- Chooser: a compact menu for five or more options, with conversational
  semantics.

## Control semantics

- Conversational control: the choice returns to the agent as a typed value on
  the next turn. Its value must be self-contained — label plus meaning — so
  the next turn can act without rereading history.
- Link control: the choice opens an external destination; the destination
  must be real and complete.
- Generic command control: avoid it. Where a channel has no native
  equivalent, it degrades to text. Present the options in the fallback
  instead.

## Fallback rules

- Mandatory on every structured send.
- Plain text only; no layout markup.
- Carries the outcome and the options in order, so a plain client loses
  styling, not meaning.
- Written before the elements, never scraped from them afterward.

## Composition order

1. Outcome line.
2. Fallback sentence.
3. Elements, most important first.
4. Controls — the fewest that cover the decision.
