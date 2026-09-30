---
name: channel-send-operations
description: Send and verify messages on WhatsApp, Slack, Telegram, or Discord via the messaging tool.
version: 1.0.0
---

# Channel Send Operations

Operating guidance for sending and managing messages through the messaging
tool on WhatsApp, Slack, Telegram, and Discord. This skill is deliberately
thin: the actions available to the current account are listed by the messaging
tool's own hints, and those hints are the live catalog. Use this skill for
judgment — targets, threads, confirmation, verification — and the tool
schema for what is possible.

## When to Use

- Sending a message to a stated recipient on a connected channel.
- Working in threads; editing, deleting, pinning, or reacting to messages.
- Contacting a third party at the user's explicit request.
- Syncing or searching channel history when the surface supports it.

## Prerequisites

- The channel is connected and its account is active.
- The exact recipient and message text, or a way to resolve them.
- The messaging tool's current hints for that channel, read before acting.

## How to Run

1. Read the tool hints; use only actions they list for this account.
2. Resolve stable identifiers before acting.
3. Answer inside the current thread; top level only on request.
4. Confirm the exact target before any destructive action.
5. Verify the stored message when exactness matters.

## Quick Reference

- The tool hints are the catalog; never assume an action they do not list.
- Stable platform identifiers beat names; a name is display, an identifier
  is an address.
- Thread by default.
- Read the conversation before acting on an ambiguous message.
- Several accounts configured: pass the account explicitly, never guess.
- Once the send is visible in the channel, close without restating the
  content.

## Procedure

1. Read the current hints for the target channel.
   - Done when: every action you intend to use appears in the hints for the
     current account.
2. Resolve the target. Prefer stable identifiers already in context. Sends
   outside the current conversation use the target form the hints document;
   for WhatsApp, read direct and group addresses from the directory listing
   rather than assembling them (references/channel-notes.md).
   - Done when: the target is a stable identifier you can state back exactly.
3. Confirm intent for third-party sends. Require an explicit recipient and
   message text from the user; when the recipient, account, or content leaves
   room for doubt, ask before sending.
   - Done when: recipient and text are both explicit and unambiguous.
4. Send with the channel's thread discipline: answer inside the current
   thread unless the user asks for a top-level post; join another thread by
   its thread identifier; use a message's own identifier for message-specific
   actions.
   - Done when: the send carries exactly the identifiers you resolved.
5. Confirm the exact target before a destructive action. Read the thread
   first and pin down the exact message identifier before editing, deleting,
   pinning, or reacting — especially when the target is ambiguous — and have
   the user confirm when the target or the intent leaves room for doubt.
   - Done when: the action names one exact message identifier and the user
     confirmed it.
6. Verify when exactness matters. After sending formatted or multiline
   content, read the stored message back when the surface supports it;
   history sync can be best-effort and can require the source device online.
   - Done when: the stored message matches the intended content, or the
     surface offers no read-back and the send result is the only evidence.
7. Close in one or two lines: what was sent, where, and the verification
   result.
   - Done when: the closing reply does not duplicate the sent content.

## Pitfalls

- Do not assume an action exists because the channel is known for it; the
  current account's hints decide.
- Do not reach for a send surface for a conversation the gateway already
  routes to you; use it for third-party contact or history work the user
  explicitly requested.
- Do not put an identifier in the wrong field: chat identifiers belong in the
  chat field, message identifiers in the message field.
- Do not send on a name match alone; resolve the identifier.
- Do not treat "sent" as "delivered as intended" for formatted content without
  read-back.
- Do not resend after a timeout without checking whether the first copy
  already landed.

## Verification

The run is correct when only hint-listed actions were used; every target was
a stable, stated identifier; destructive actions were confirmed against an
exact message; and formatted sends were read back where the surface allows.
