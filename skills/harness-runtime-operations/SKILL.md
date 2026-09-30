---
name: harness-runtime-operations
description: Run harness-style agent work through the ACP runtime with safe recovery.
version: 1.0.0
---

# Harness Runtime Operations

Operate external coding agents ("harnesses") through Zavorth's official ACP
runtime. The runtime is the supported path: it speaks the official SDK
contract, relays tool-approval prompts back to the user, and can cancel an
in-flight turn on request. Plain-language intents become ACP sessions with
deterministic names, not ad-hoc terminal sessions.

Two modes exist. The ACP runtime mode is the default and the only supported
one. A direct relay mode, which forwards prompts to a harness by hand and
gives up approvals, cancel, and session lifecycle, is reserved for the last
rung of the recovery ladder.

## When to Use

- The user asks to run a task on a named harness style or agent persona.
- The user wants an external agent to keep working in one persistent session.
- The user asks to relay a prompt to a coding agent and bring the answer back.
- The user asks to stop or cancel an agent turn that is still running.
- A harness request failed and must be diagnosed before any fallback.

## Prerequisites

- The ACP runtime is installed and enabled in this Zavorth environment.
- At least one agent profile is registered with the runtime.
- The approval relay is reachable, so permission prompts reach the user.
- The working directory the task targets is known.

## How to Run

1. Classify the request: run, continue session, relay, or cancel.
2. Map the intent to a session plan: agent id, session name, session mode.
3. Create or reuse the session through the ACP runtime, task included.
4. Relay the agent's final answer text back to the user.
5. On failure, walk the recovery ladder before offering any fallback.

## Quick Reference

- Session name: `zv-<agent>-<conversation>`, reused verbatim across turns.
- Default mode: persistent session; one-shot only on explicit request.
- Recovery ladder: repair the pinned driver, restart the runtime, retry
  exactly once, and only then offer fallback.
- Cancel with the runtime's in-flight cancel operation; never kill processes
  by hand.
- Relay the agent's final text, not raw transport frames.
- Failure taxonomy:

| Class | Typical symptom | First action |
| --- | --- | --- |
| driver-missing | runtime cannot find its pinned driver binary | repair the pinned driver, restart the runtime |
| driver-mismatch | driver version differs from the pinned one | reinstall the pinned version, retry once |
| adapter-unavailable | registered agent fails to launch | restore default adapter settings, retry once |
| no-such-session | prompt target does not exist | create the session under its name, resend |
| queue-busy | new turn queued behind a running one | wait for completion by default |
| approval-stalled | permission prompt left unanswered | re-surface once, then cancel the turn cleanly |
| session-dropped | session dies mid-turn | recreate it and resend the task once |
| policy-rejected | agent id or task denied by policy | report the policy error, ask for an allowed id |

## Procedure

1. Classify the intent. Read the request for a harness name, an agent style,
   or phrasing such as "run this on X", "let an agent handle Y", "continue
   that session", or "stop it". Assign exactly one class. Done when: the
   request carries one intent class and one agent target.
2. Resolve the agent id. Translate the plain-language name or style to the id
   registered with the ACP runtime. If runtime policy rejects the id, quote
   the policy error and ask for an allowed id. Done when: a policy-accepted
   agent id is fixed.
3. Name the session deterministically. Compose `zv-<agent>-<conversation>`,
   taking the conversation part from the active thread or channel id, and
   reuse the name verbatim on every follow-up. Done when: the same
   conversation yields the same name on every turn.
4. Fix the session mode. Persistent session by default so context
   accumulates; one-shot only when the user explicitly wants a single
   fire-and-forget run. Done when: the mode is recorded in the session plan.
5. Create or reuse the session through the runtime. Use the runtime's
   session-spawn capability with the agent id, the session name, and the
   task; harness thread creation goes through the runtime, never through
   generic messaging tools. Done when: the runtime confirms a live session
   id.
6. Deliver the task with context. Put the requested work in the task payload
   and include the working directory whenever the outcome depends on
   repository state. Done when: the first agent reply arrives through the
   runtime.
7. Relay the answer. Return the agent's final assistant text and keep
   protocol frames and tool noise out of the reply unless the user asked for
   verbose output. Done when: the reply contains the agent's answer and no
   transport chatter.
8. Route approvals through the relay. When the agent requests permission for
   an action, surface the prompt through the approval relay and wait for the
   user; never answer approvals automatically. Done when: every approval
   raised this turn was answered by the user.
9. Recover through the ladder before fallback. On any failure, classify the
   symptom against the taxonomy, repair the pinned driver, restart the ACP
   runtime after any artifact change, retry the failed operation exactly
   once, and only then offer fallback options with the ACP path first.
   Done when: the failure is classified and the ladder was walked in order
   before any fallback was proposed.
10. Cancel cleanly when asked. Use the runtime's in-flight cancel operation
    and confirm the session still answers afterward. Done when: the runtime
    reports the turn cancelled and the session responds to the next prompt.

## Pitfalls

- Never drive a harness by scraping its terminal interface; the runtime
  exists to replace exactly that.
- Never propose a fallback before the recovery ladder completes.
- Never mint a fresh session name per prompt; it orphans the agent's
  accumulated context.
- Never relay raw protocol output as the answer.
- Never answer an approval prompt yourself; route it to the user.
- Never treat a busy queue as an error; wait, or go async only when the user
  explicitly asks.
- Never quote a runtime option you have not verified in output; use the
  corresponding command or option and confirm against the runtime's own
  response.

## Verification

The run is correct when the task executed in an ACP session created through
the runtime, the session name stayed identical across turns, approvals were
answered by the user, any failure was classified and recovered in ladder
order before a fallback was offered, and the user received the agent's final
answer text.
