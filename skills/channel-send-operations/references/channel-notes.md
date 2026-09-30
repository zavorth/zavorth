# Channel Notes

Per-channel facts for resolving targets and verifying sends. Availability of
any action still comes from the messaging tool's hints.

## WhatsApp

- Direct chats are addressed by phone number in international format; group
  chats carry a distinct group address. Read both forms from the directory
  listing; do not assemble an address by hand.
- Files travel with a path and an optional short caption.
- Read the stored message back whenever the exact layout matters — multiline
  text above all.
- History sync and backfill are best-effort and need the source device
  online.

## Slack

- Targets outside the current conversation use the workspace's channel or user
  identifiers, not display names.
- Answers stay in the current thread; another thread is addressed by its
  thread identifier, and message-specific actions use that message's
  identifier.
- Resolve a message's exact identifier by reading the conversation before
  editing, deleting, pinning, or reacting.
- With several workspaces configured, pass the account explicitly.

## Telegram

- Destinations are numeric chat identifiers; resolve them from context or a
  directory surface rather than from usernames.
- An account cannot open a conversation with a user who has never messaged
  it first; report that blocker rather than working around it.

## Discord

- Targets are channel or user identifiers from context; a server can hold
  many similarly named channels, so never send on a name match alone.
- Threads live inside channels and are addressed by their own identifiers.

## Cross-channel rules

- Confirm recipient and text before any third-party send; ask a clarifying
  question when anything is ambiguous.
- Label test messages clearly so a human recipient can ignore them.
- Prefer a machine-readable output mode, where a surface offers one, for
  anything you will parse.
