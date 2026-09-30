# Recovery Ladder and Failure Taxonomy

Depth for `harness-runtime-operations`. The ladder enforces one rule: the
supported ACP runtime path is repaired and retried exactly once before any
fallback is offered.

## The ladder, step by step

1. Capture and classify. Record the runtime's exact error text and the failed
   operation (spawn, prompt, approval, cancel). Match it to one taxonomy
   class from SKILL.md. Exit when: one class is recorded with the raw error.
2. Repair the pinned driver. The runtime carries a pinned session driver.
   Verify it exists and matches the pinned version using the corresponding
   version check, and repair it through the environment's package mechanism
   when missing or mismatched. Exit when: the version check matches the pin.
3. Restart the runtime. Any repair that touched runtime artifacts invalidates
   running state. Restart the ACP runtime and offer to run the restart for
   the user. Exit when: the runtime reports healthy.
4. Retry exactly once. Repeat the failed operation — same session name, same
   task, same arguments — a single time. Exit when: the operation succeeds or
   fails again with fresh evidence.
5. Offer fallback. Report the concrete error, the taxonomy class, and the
   ladder steps already taken. Offer, in order: one more runtime retry, then
   the direct relay mode for this single task. Exit when: the user picks an
   option.

## What the direct relay mode gives up

The relay mode forwards prompts to a harness by hand, without the runtime.
It loses the approval relay to the user, in-flight cancel, deterministic
session lifecycle, and runtime-owned diagnostics. Treat it as a stopgap for
one conversation and return to the runtime path on the next session.

## Taxonomy notes

- `driver-missing` and `driver-mismatch` are repair classes: the turn ends
  only after the pinned driver is restored and the runtime restarted.
- `adapter-unavailable` usually means a broken local override of the
  registered agent's launch settings. Restoring defaults is the first
  repair; one retry follows.
- `no-such-session` means the name was never created or was closed. Create
  the session under the deterministic name and resend the prompt once.
- `queue-busy` is not a failure. Wait for the running turn unless the user
  explicitly asks for async behavior.
- `approval-stalled` is a user-attention problem, not a runtime problem.
  Re-surface the prompt once, then cancel cleanly rather than leave a turn
  hanging.
- `session-dropped` loses agent context. Recreate, resend the task once,
  and tell the user what context was lost.
- `policy-rejected` has no repair path. Quote the policy error, ask for an
  allowed agent id, and stop. Never try to step around policy.

## Worked example

Request: "start the reviewer agent on this branch." The runtime reports that
its pinned driver binary is missing. Ladder: classify as `driver-missing`;
reinstall the pinned driver through the package mechanism; restart the ACP
runtime; retry the spawn once. If the retry fails too, report both errors
verbatim and offer a fresh retry or the direct relay mode. The user chooses;
the next session goes back through the runtime.
