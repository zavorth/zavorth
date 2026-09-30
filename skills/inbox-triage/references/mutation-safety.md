# Mutation Safety

The default posture is read and draft. Every state change on a channel —
send, delete, archive, label, move — is a mutation, and every mutation passes
the same gate: explicit approval, one execution, verified read-back.

## What common requests authorize

| User said | Reads | Drafts | Mutates |
|---|---|---|---|
| "What needs my attention?" | yes | no | no |
| "Triage my inbox" | yes | yes | only via a further approval batch |
| "Draft replies" | yes | yes | no |
| "Send the approved replies" | only as needed | no | the approved sends, nothing else |
| "Clean this up" | yes | no | nothing — the word names a goal, not a scope |

Ambiguity always resolves toward the smaller permission. If it is unclear
whether a phrase authorizes a mutation, it does not; ask.

## The approval batch

Present one batch covering every proposed mutation before performing any.
Each row carries:

- account, plus the conversation or recipient
- action type: send, label, archive, move, or delete
- summary of the draft or the change, with the deadline if any
- risk in one line: what goes wrong if this row is wrong

Group outbound sends separately from organizing actions — labels, archive,
move, delete — so the user can approve one class and refuse the other. The
user may approve rows individually or as a defined batch; the executed scope
is whatever the user approved, quoted back the same way.

## Read-back verification

A mutation is not done because the command returned; it is done when the
channel's own state says so. After each approved action, read the state back:

- send: the message exists in the sent view with the right recipient
- draft: the draft exists and matches what was staged
- label: the flag or label sits on the right conversation
- move or archive: the conversation rests in the destination
- delete: the conversation is gone — and only that conversation

Report provider-confirmed state, never intentions.

## Ambiguous failures

Some failures lie in the safe direction: the operation reports an error after
the change already took. The classic case is a send that reached the
recipient while saving the copy into the sent folder failed — the recipient
holds the message, the error says otherwise, and a retry delivers it twice.

Rule: after any ambiguous failure — timeout, error after submission,
dropped connection — inspect the actual state through the channel
integration before retrying, and retry only what the state proves did not
happen. This applies to every mutation type, not just sends.

## Final report order

1. Verified completions
2. Drafts awaiting approval
3. Actions without replies
4. Conversations waiting on others
5. Reference and noise, summarized
6. Coverage and failures
