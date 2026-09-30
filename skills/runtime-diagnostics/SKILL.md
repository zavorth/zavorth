---
name: runtime-diagnostics
description: Read-only diagnosis for gateway, config, vault secrets, and client connections.
version: 1.0.0
---

# Runtime Diagnostics

Find the first failing boundary in a running Zavorth setup and report it with
evidence. This skill is strictly read-only: no config writes, no restarts, no
migrations, and no stopping anything that listens. No secret value ever appears
in its output — when a secret is part of the picture, report the vault entry
that owns it and that entry's state. Every run ends with the smallest
read-only probe that exposes the condition, or a precise statement of what
blocked the proof.

## When to Use

- The gateway will not start, crashes repeatedly, or serves errors.
- A channel is silent, rejected, or reported as unauthorized.
- Config or the vault is suspected: validation errors, missing or unreadable
  secret owners.
- A client — dashboard browser, companion node, or paired device — cannot
  connect or keeps dropping.

## Prerequisites

- Access to the target host and permission to read its logs.
- The identity of the exact install under diagnosis: binary, version, config
  root, and service instance.
- No repair authority; this skill performs none.

## How to Run

1. Lock the target before observing anything (Procedure step 1).
2. Sweep the read-only surfaces: the zavorth doctor findings pass, the
   corresponding zavorth gateway command, the config validation surface, the
   corresponding zavorth channels command, and a bounded read of recent logs.
3. Match observed output against references/failure-signatures.md instead of
   guessing.
4. When connections are the complaint, classify the client and read the first
   failed transition (references/client-connection-transitions.md).
5. Correlate, name the first owner-boundary failure, and close with the
   smallest probe that exposes it.

## Quick Reference

- Read-only, always. Repair belongs to a separately approved step.
- A findings report that exits non-zero is data, not a dead end: read it,
   then keep going with the rest of the sweep.
- Report the owner of a secret, never its value or any fragment of it.
- Diagnose one install; never drift to a neighbor or a proof environment.
- One successful transition proves one transition, nothing more.

## Procedure

1. Lock the target. Record the binary, version, config root, host, port, and
   service instance, and run every observation through that target.
   - Done when: status, config, logs, and process identity all describe the
     same gateway.
2. Run the read-only sweep: the zavorth doctor findings pass, the
   corresponding zavorth gateway command, config validation, the
   corresponding zavorth channels command, and a bounded read of recent logs.
   - Done when: each surface has been read, or its exact blocker is recorded.
3. Match signatures, not guesses: check each anomaly against
   references/failure-signatures.md.
   - Done when: every observed anomaly is matched to a signature or recorded
     as unmatched.
4. Classify the client when connections are the complaint. Have the client
   retry once while logs are live, and read the first failed transition from
   references/client-connection-transitions.md.
   - Done when: one fresh retry has been observed and its first failed
     transition is named.
5. Correlate. Order findings by timestamp, then by boundary (config, vault,
   channel account, listener, gateway process, client handshake), and
   identify the first owner-boundary failure.
   - Done when: one first failure is named with the evidence line that shows
     it.
6. Close with the smallest probe. Rerun the narrowest read-only command that
   exposes the named condition and capture what it prints.
   - Done when: the probe output confirms or refutes the named failure, or
     the exact blocker to running it is stated.
7. Report. Order the findings by cause, each with its evidence; state the
   current gateway, config, vault, channel, and listener state; give one
   recommended next action and the skill that owns it; state explicitly that
   no writes, repairs, or restarts were performed.
   - Done when: the report names the first failure, the next owning skill,
     and the no-mutation statement.

## Pitfalls

- Do not run repair-oriented commands during diagnosis; recommend them as a
  separately approved step.
- Do not read a missing credential as a pairing problem: authentication fails
  before pairing, so an empty pending list is expected there.
- Do not approve, delete, or reconfigure anything to unblock diagnosis.
- Do not infer vault health from config alone; probe the owner state.
- When the gateway, the logs, or host access are missing, say exactly that
  instead of naming a cause.
- Do not chase the loudest error; the earliest failing boundary owns the
  repair.

## Verification

The run is correct when every observation came from the locked target; the
report names one first failing boundary with evidence; the closing probe was
the smallest one that exposes it; secrets appear only as vault entry names;
and the report states that no state was changed.
