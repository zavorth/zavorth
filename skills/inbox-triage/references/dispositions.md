# Dispositions

One disposition per conversation. When a conversation spans several topics,
either split it by topic and classify each part, or give it the
highest-severity disposition its content supports — and say which happened.

## The six dispositions

### urgent reply

Something breaks, costs, or burns if the user does not respond promptly.

Signals: a stated deadline inside the window; a blocker on someone else's
work; customer or vendor risk; a security incident; money at stake —
invoices, refunds, disputes; requests from people with authority over the
user.

Boundary: the consequence makes it urgent, not the sender's tone. An angry
message with nothing at stake is a reply, not an emergency.

### reply

A direct question or request addressed to the user that expects an answer
and nothing else.

Signals: a question aimed at the user, a request for information, a "please
confirm", with no external deadline or risk attached.

Boundary: if answering requires doing work in another system first —
schedule, pay, file — classify the conversation as action and note that the
reply rides on it.

### action

Work that lives outside the mailbox. The user must do something rather than
say something.

Signals: calendar invitations, payment requests, review requests, documents
to file, records to update elsewhere.

Boundary: only classify as action when the doing belongs to the user. If the
sender keeps the next move, it is waiting; if nobody owes anything, it is
reference.

### waiting

The user has already answered, and the next move belongs to the other party.

Signals: the user's reply sits later in the thread than the sender's last
question, or the sender acknowledged and promised to come back.

Boundary: a stale waiting conversation may deserve a polite nudge — that is a
proposal for the approval batch, never a send performed on your own
initiative. Track how long it has waited and surface the aged ones.

### reference

Information worth keeping with nothing owed by anyone.

Signals: FYI-style updates, links to shared resources, confirmations of
completed work, announcements addressed to a group.

Boundary: reference versus noise is about future value, not sender identity.
A newsletter the user actually reads is reference.

### noise

Automated or irrelevant material, safe to move aside only under the approved
policy.

Signals: marketing the user never engaged with, automated status blasts,
duplicate notifications, machine-generated reports nobody reads.

Boundary: noise never authorizes deletion by itself. Moving or deleting it
still has to appear in the approval batch, unless the user explicitly
pre-approved a rule for that sender or class in this run.

## Channel-specific notes

- Email: threads carry history — read upthread before classifying, because
  the newest message rarely contains the full ask.
- Chat: presence pings, reactions, and join or leave events are noise by
  default; a chat that asks a question is a reply even when it is short.
- Notification feeds: collapse duplicates from the same underlying event
  before classifying, and record the collapse so coverage stays honest.
