---
name: structured-channel-replies
description: Neutral structured replies rendered natively per channel, with mandatory plain fallback.
version: 1.0.0
---

# Structured Channel Replies

Present a result as a platform-neutral structure — a decision, a report, a
plan, a comparison — and let each channel's plugin render it in that channel's
native look. The structure travels; the styling stays with the plugin. Every
structured reply carries a plain-text fallback that delivers the same meaning
with no layout at all, and every interactive control carries its own context,
so the next turn can act on the choice without rereading history.

## When to Use

Use a structured reply when the content has at least one of these shapes:

- a decision, confirmation, or next action that belongs on buttons or a
  chooser;
- a status, comparison, report, or plan that scans better as titled sections,
  a table, or a chart;
- important context that should sit visually apart from the primary result.

Use plain text for short answers and casual conversation where structure adds
nothing. Do not wait to be asked: when structure improves the outcome, send
it.

## Prerequisites

- The messaging tool's current hints for the destination channel: they define
  the exact field names and the element types supported there.
- The outcome stated first: what the user should see or decide, in one line.
- A fallback sentence drafted before any layout work.

## How to Run

1. Decide plain or structured; structure must earn its place.
2. Draft the outcome line and the fallback before composing elements.
3. Compose the neutral structure from the element types the hints list
   (references/presentation-elements.md).
4. Give every control a purpose: a conversational choice or an external link.
5. Attach the plain fallback.
6. Send once, and do not repeat the content afterward.

## Quick Reference

- The structure is neutral; the channel plugin renders it natively.
- Outcome first; short titles and labels.
- Controls are typed: a conversational choice returns to the agent; a link
  leaves the conversation. Avoid a generic command-style control — channels
  that lack a native equivalent render it as plain text, not a control.
- The plain fallback is mandatory and must carry the meaning alone.
- A control is complete only when its value stands alone in the next turn.
- Do not pass a channel's native layout payload through the neutral field;
  the plugin owns that conversion.
- Once the send is visible in the channel, close without restating the
  content.

## Procedure

1. Choose the surface: structured only if the content matches a shape above.
   - Done when: the choice is made and, if structured, the matched shape is
     named.
2. Draft the outcome line and the fallback sentence before any element.
   - Done when: both exist and the fallback alone still delivers the outcome.
3. Compose the structure from the element types the current hints list, using
   the exact field names the hints expose.
   - Done when: every element used appears in the hints for the destination
     channel.
4. Type every control: a control that continues the conversation carries
   conversational semantics and a self-contained value; a control that leaves
   carries a real, complete destination.
   - Done when: each control's type and its standalone value are stated.
5. Attach the plain fallback.
   - Done when: removing every element leaves a message that still delivers
     the outcome and the options, in order.
6. Send through the messaging tool's send path, with the structure in the
   field the hints designate for it.
   - Done when: the visible send succeeded on the destination channel.
7. Handle the return: when a control's result arrives, show that the choice
   was received and resume the workflow it belongs to.
   - Done when: the user's choice is acknowledged and the workflow resumed
     in the same run.

## Pitfalls

- Never send structure for a two-line answer; structure is not decoration.
- Never ship a control whose value needs the previous message to be
  interpretable.
- Never use a control to fake a command; where the channel lacks the type,
  present the options in the fallback instead.
- Never omit the fallback because the channel "always" renders richly;
  clients downgrade.
- Never duplicate the structured content as a follow-up plain message.
- Never hand-build one channel's native layout format in the neutral field.

## Verification

The run is correct when the structure is justified by a content shape; every
element and field name came from the live hints; every control is typed and
self-contained; the fallback alone preserves the outcome; and nothing was
repeated after the send.
