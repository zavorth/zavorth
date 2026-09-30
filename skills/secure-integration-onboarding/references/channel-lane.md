# Channel Lane

Order of work for connecting one chat channel account.

1. Read current state: list all configured channels through the corresponding
   zavorth channels command, read channel status, and read the channel block
   of config ("not found" is normal before first setup).
2. Read the schema for that channel before writing. Credential and policy key
   names differ per channel; take both from the schema.
3. Stage the credential: the operator puts the token in an environment
   variable or a file readable only by its owner; register it as a vault
   entry; point the channel's credential field at the entry.
4. Confirm the write with the operator: exact keys, exact references, and
   which existing access entries are preserved. Never widen DM or group
   policy for the sake of a later probe.
5. Capture the pairing identity when the channel pairs through a first
   message:
   - With the account connected and DM policy set to pairing, have the
     operator send it a message.
   - Read the verified numeric user identifier from the pairing reply, or
     from that sender's pairing entry in a bounded log watch; end the watch
     the moment the line is captured, and keep unrelated log lines out of
     the report.
   - Add the numeric identifier — never a username, phone number, bot
     identity, or a chat or group identifier — and keep every other
     approved entry.
   - If current policy blocks this flow, use an already-verified identifier
     or report the discovery blocker.
6. Enable the channel in one validated write; multi-field changes go
   together.
7. Prove with a labeled send: one test message that announces itself as a
   test, to a stated destination, with the delivery result confirmed from the
   command output. When the surface offers a dry run, inspect the payload
   that way first.
8. On failure, report the exact account, permission, destination, or network
   blocker without exposing credentials.
