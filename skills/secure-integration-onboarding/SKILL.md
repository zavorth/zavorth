---
name: secure-integration-onboarding
description: Onboard a chat channel or model provider: vault-only secrets, confirmed writes, proof.
version: 1.0.0
---

# Secure Integration Onboarding

Connect one new integration — a chat channel or a model provider — and prove
it live. Two invariants hold in both lanes: secrets enter only through the
vault, and every write is confirmed by the operator before it is made. A
credential never crosses the transcript, a command line, or a config value.
Each run ends with a labeled, observed proof, or the exact reason no proof was
possible.

## When to Use

- Adding a chat channel account on a supported channel.
- Adding a model provider, whether API-key or login-based.
- Rotating or replacing the credential of an existing integration.

## Prerequisites

- An operator present to confirm writes and stage the secret.
- The owning package installed and enabled (zavorth package) before the run
  starts, not discovered missing mid-proof.
- The config schema for the surface being written, so exact key names come
  from the schema and never from memory.
- The auth contract for this integration, decided before any command runs.

## How to Run

1. Decide the auth contract first (Procedure step 1).
2. Gather current state and exact key names from the schema.
3. Verify the owning package.
4. Stage the secret into the vault with the operator.
5. Write config by vault reference, after operator confirmation.
6. Prove with one labeled live action (references/channel-lane.md or
   references/provider-lane.md).
7. Report names and paths, never values.

## Quick Reference

- Secrets: the vault only. The operator stages the value; config references
  the entry.
- Never pass a secret as a command-line argument: arguments land in process
  listings and logs.
- Confirm the exact write with the operator; preserve existing access rules;
  never widen an access policy for the sake of a probe.
- Key names differ per channel and per provider: read the schema each time.
- A saved config is not a proof; only a labeled live action is.

## Procedure

1. Decide the auth contract. API-key integrations take a vault reference on
   the credential field. Login-based integrations — subscription or
   OAuth-style — use the provider's login flow and get no API-key field at
   all.
   - Done when: the contract is written down and the operator agrees with it.
2. Gather current state: existing channel or provider lists, the current
   config block for that surface ("not found" is normal before first setup),
   and the schema that names the exact keys for this integration.
   - Done when: every key you intend to write is named from the schema, not
     from memory.
3. Verify prerequisites. Confirm the owning package is present and enabled
   through the corresponding zavorth package command.
   - Done when: package presence is confirmed, or its install is finished
     first.
4. Stage the secret. The operator places the credential in an environment
   variable or a file readable only by its owner on the host; register it as
   a vault entry; nothing else.
   - Done when: a vault entry exists, its name and source are recorded, and
     its value never appeared in the transcript.
5. Confirm the write. Show the operator the exact keys and reference values
   to be written, including access lists, and which existing entries are
   preserved.
   - Done when: the operator confirms the exact write and no access rule is
     widened.
6. Write by reference, through the validated config surface — never by
   hand-editing files. Put multi-field changes in one validated write, and
   use the surface's dry run first when it offers one.
   - Done when: config validation passes with the new vault reference in
     place.
7. Capture the pairing identity (channel lane only, when the channel pairs
   through a first message): have the operator open the conversation, read
   the verified numeric user identifier from the pairing reply or a bounded
   log watch, and add that identifier to the access list — never a username,
   phone number, bot identity, or a chat or group identifier.
   - Done when: the access list holds the verified identifier plus every
     previously approved entry.
8. Prove. Channel lane: send one test message that announces itself as a
   test, to a stated destination, and confirm the delivery result the command
   reports. Provider lane: run one completion probe that must return an exact
   marker string; record the model identifier and how long the probe took.
   Lane detail: references/channel-lane.md and references/provider-lane.md.
   - Done when: the observed proof result is recorded, or the exact blocker
     is.
9. Report. State what was connected, which config paths were written — names
   only, no values — the vault entry name used, the proof result, and any
   remaining operator actions.
   - Done when: the report contains all of these and zero secret values.

## Pitfalls

- Never let a credential value cross the transcript, argv, a URL, or a log
  line.
- Never hand-edit config files; writes go through the validated surface so
  they are checked and auditable.
- Never widen an access list or policy so a probe passes; if policy blocks
  the flow, use an already-verified identity or report the blocker.
- Never reopen the auth contract mid-run because a field is inconvenient.
- Never treat a dry run as the proof; it precedes the proof.
- Never leave a log watch running past the line it was opened for.

## Verification

The run is correct when the auth contract matches the integration type; the
secret exists only as a vault entry; every write was operator-confirmed and
validated; the proof was observed live; and the report names paths and entry
names, never values.
