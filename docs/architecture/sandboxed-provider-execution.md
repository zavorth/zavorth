# Sandboxed provider execution — decision record and plan

Status: **phase 1 implemented** (the manifest declares the sandbox profile and
the capabilities; they are validated at publication and surfaced in the
status). Phases 2–4 are still proposed.
Scope: how a third-party or agent-authored provider plugin executes, given the
platform already owns sandboxes, effects, posture and approvals.

This document is the decision record (context, alternatives, decision,
consequences, reversal cost) and the implementation plan. It is not an ADR
file: an ADR would duplicate it.

---

## 1. Decision record

### Context

A provider plugin runs code inside the Zavorth process. The platform already
guarantees a lot around that code — the effect model, the egress guard, the
capability gate the authoring loop applies, the approval system, the remote
mesh sandbox, the container runtime the platform manages — but the plugin
itself executes with the authority of the process.

The platform already has the vocabulary this needs, in two mirrored forms:

| Concern | Local form | Remote form |
|---|---|---|
| What an action touches | `Effect` (reads, writes, deletes, `networkEgress`, `secretAccess`, `processSpawn`, `persistence`) | `RemoteMeshSideEffect` (filesystem-read/write, network-call, container-start, process-start) |
| How risky it is | `EffectRiskLevel` (`safe`/`attention`/`danger`/`forbidden`) | `RemoteMeshRiskTier` (`level-0-readonly` … `level-4-prohibited`) |
| Whether to ask the operator | `ApprovalPostureResolver` → `allow` / `requires_approval` / `blocked` | `RemoteMeshApprovalMode` (`not-required` … `blocked`) |
| What the operator grants once | standing grant + lease (`activeLease` in the posture input) | `RemoteActionPolicyDecision` (`allowed` / `requires-approval` / `denied`) |
| Where it runs | this process | a node with an `authorityBoundary` (no sudo, no freeform shell, no wide home access) |

Two consequences matter for the plan:

- **The operator does not have to be asked repeatedly.** The posture resolver
  already answers `allow` (no prompt) from the risk level, the profile and the
  autonomy level, and a standing grant turns that into a durable answer.
  Isolation is what makes `allow` defensible: the narrower the box, the
  smaller the risk that needs a human.
- **The sandbox is not one mechanism.** The platform can run a thing in this
  process, in a child process, in a container, or on a remote node. A provider
  plugin must not be welded to one of them.

### Alternatives considered

1. **Keep the plugin in-process and rely on the capability gate.** Rejected as
   the only guarantee: the gate is a source scan, and a bypass in the runtime
   (or in a dependency the plugin reaches) would grant process authority. It
   stays, but it becomes the *specification* of the sandbox, not the sandbox.
2. **Container-first** (every plugin in Docker). Rejected as the first step:
   the plugin contract returns a live object, so isolation requires an RPC
   proxy for every call and every streamed token; the latency and the
   credential-injection story are the expensive parts, and they should be paid
   once, after the cheaper isolation is measured.
3. **Remote-mesh-first** (the plugin runs on another node). Rejected as the
   default: a provider is on the request hot path; a network hop per token is
   the wrong default for a local-first runtime. It stays as the answer for a
   provider that must reach a private network or a machine with special
   hardware.
4. **Child-process first, then the others behind one port.** Chosen.

### Decision

Provider plugins execute behind a **`ProviderSandboxPort`**, with the
isolation requirement and the capability profile declared by the plugin, the
runtime chosen by the platform, and the approval produced by the platform's own
posture machinery.

- The plugin manifest declares the **sandbox profile**
  (`ZAVORTH_PACKAGE_SANDBOX_PROFILES`: `metadata-only` / `restricted` /
  `networked` / `local-exec`) and the **capabilities** it needs (the package
  permission kinds and scopes). It is the platform's package vocabulary, not a
  new one.
- The **isolation requirement** (`ExecutionIsolationRequirement`: `none` /
  `container` / `microvm`) is the executor's vocabulary and is **derived by the
  platform** from the declared profile when the runtime is chosen (phase 3).
  The manifest carries one declaration; the platform owns the mapping. Two
  isolation vocabularies in one manifest would be exactly the collision this
  plan avoids.
- The profile is validated at publication (the capability gate becomes the
  profile's specification) and enforced at runtime by the executor.
- The runtime is chosen by `ZavorthSandboxLifecycleManager` with `auto`: the
  platform picks what is available (docker, gvisor, firecracker, process) for
  the declared requirement. The provider domain never chooses a runtime.
- The profile maps to an `Effect` → `inferEffectRisk` → `ApprovalPostureResolver`,
  so a narrow profile at the operator's autonomy level resolves to `allow`:
  **no prompt**. Only a profile outside the ordinary (writes, processes,
  secrets) asks once, and a standing grant makes that answer durable.
- The plugin becomes a command with a stdio protocol, executed through the
  existing `ExecutionRequest` / `ExecutionResult` contract, so the isolation,
  the paths, the commands, the timeout and the receipt are the platform's.

### Consequences

**Positive**

- A published plugin stops being able to touch the host: it is a narrow box,
  chosen by the platform.
- The operator is asked less, not more: isolation replaces approval as the
  primary security mechanism.
- The executor is swappable without touching the provider domain: the runtime
  id is the platform's mutable head (`auto`), and the adapters already exist.

**Negative**

- A sandboxed provider is reached through a proxy: every call and every
  streamed token crosses a boundary. The latency cost must be measured, not
  assumed.
- The credential has to be handed to the sandbox instead of being read from
  the environment by the plugin.
- A local provider (`ollama`, LM Studio) talks to `127.0.0.1`: a strict
  egress profile breaks it unless loopback is allowed for that profile.
- The plugin contract gains a proxy form. First-party providers keep the
  in-process form; only third-party and authored plugins go through the
  proxy.

### Cost to reverse

| Decision | Cost |
|---|---|
| The sandbox profile and the capabilities in the manifest | Low. Two manifest fields, in the platform's package vocabulary; advisory until an executor enforces them. |
| `ProviderSandboxPort` | Low. One port; the in-process adapter is the previous behaviour. |
| The plugin as a command with a stdio protocol | Medium. The proxy form stays available; reverting is one adapter swap, but the authored plugins keep the proxy shape. |
| The runtime chosen by the lifecycle manager (`auto`) | Low. The runtime id is the platform's head; a provider can pin it. |
| The supervisor adapters (docker, gvisor, firecracker) | Medium per adapter: the credential injection and the egress scope must be solved for each. |

---

## 2. The capability profile

Declared by the plugin, validated at publication, enforced at runtime.

The profile is **not a new vocabulary**. It is the platform's own *package*
vocabulary, which already describes what a package may touch and how it runs:

| Field | Vocabulary | Values |
|---|---|---|
| `sandboxProfile` | `ZAVORTH_PACKAGE_SANDBOX_PROFILES` | `metadata-only`, `restricted`, `networked`, `local-exec` |
| `permissions[].kind` | `ZAVORTH_PACKAGE_PERMISSION_KINDS` | `network.http`, `network.local`, `network.external`, `secret.read`, `filesystem.read`, … |
| `permissions[].scope` | `ZAVORTH_PACKAGE_PERMISSION_SCOPES` | `none`, `local`, `workspace`, `external`, `system` |

The manifest of a provider plugin therefore reads like the manifest of any
other package — the same fields, the same kinds, the same scopes:

```json
{
  "id": "my-api",
  "sandboxProfile": "networked",
  "permissions": [
    { "kind": "network.http", "scope": "external", "reason": "reaches the model endpoint", "required": true },
    { "kind": "secret.read", "scope": "external", "reason": "reads its own credential", "required": true }
  ]
}
```

### The derivation is agnostic to the kind of model

The authoring flow derives the profile from **what the plugin needs** (one
endpoint, one credential), not from what kind of model it talks to. A hosted
API, a local runtime, a private cluster and a provider that does not exist yet
all resolve to the same shape:

| Endpoint | Profile | Permissions |
|---|---|---|
| `https://api.example.com` (hosted API) | `networked` | `network.http/external`, `secret.read/external` |
| `http://127.0.0.1:11434` (local runtime) | `local-exec` | `network.local/local`, `secret.read/local` |
| `http://10.0.0.5:8000` (private cluster) | `local-exec` | `network.local/local`, `secret.read/local` |
| `https://api.brand-new-model.dev` (a kind that does not exist yet) | `networked` | `network.http/external`, `secret.read/external` |

The local case is therefore expressible, not a special case: `network.local` is
a platform permission, and a local runtime is declared as one. The plugin never
names a runtime — the platform resolves the runtime from the profile and the
available backends (phase 3).

### The gate is the profile's specification

The capability gate checks the source against the declaration: a plugin that
reaches the network without a declared network permission, or that reads the
environment without a declared `secret.read`, is refused before it is compiled
or loaded. The declaration is what the reviewer approves, and the code has to
stay inside it.

The profile is validated at publication (Zod, on the bytes that get promoted)
and surfaced in the status: `zavorth providers author list` shows the profile
and the declared capabilities of every candidate, and the approval card shows
them to the operator who decides the publication — the decision is about the
code *and* about what the plugin is allowed to touch.

---

## 3. The platform seams this plugs into (no new mechanism)

The platform already runs arbitrary code with isolation, and already knows how
to choose a runtime and whether to ask the operator. The plan uses those seams
instead of adding a parallel one.

| Seam | What it gives |
|---|---|
| `ZavorthSandboxLifecycleManager.plan({ text, live, actorId, sourceSurface, approvalId, ownedResourceIds })` | the selected runtime (`auto` → docker / gvisor / firecracker), the status, the approval requirement and its id, the actions (`start_runtime`, `execute_in_sandbox`, `cleanup_owned_resources`), the user-facing notices, the ownership and safety invariants |
| `ExecutionRequest` / `ExecutionResult` | the execution itself: `isolation.requirement` (`none` / `container` / `microvm`, absent = unknown = fail closed), allowed and blocked paths and commands, timeout, dry run, the receipt with rollback availability |
| `SupervisedDockerExecAdapter`, `SupervisedProcessExecution`, `SupervisedWslExecAdapter` | the executors behind that contract |
| `ExecutionIsolationRequirement` | the producer-declared requirement — exactly the vocabulary a provider plugin needs |
| `ApprovalPostureResolver` + standing grant | whether the operator is asked, and whether the answer is durable |

### How a provider plugin becomes an isolated execution

A provider plugin stops being a live object returned in-process and becomes a
**command** (`node index.cjs`) with a small protocol on stdio:

```
parent ──(ExecutionRequest: isolation + allowed paths/commands)──> sandbox
parent <──(chat result / stream events over stdio)──────────────  plugin
```

- The parent talks to the plugin through the proxy the stdio protocol gives.
- The sandbox is chosen by the lifecycle manager (`auto`), not by the plugin.
- The approval comes from the plan; a standing grant makes it durable.
- The notices in the plan are the operator-facing copy, already localized by
  the platform.

The provider domain keeps a single port:

```ts
export interface ProviderSandboxPort {
  chat(request: ProviderChatRequest): Promise<ProviderChatResponse>;
  stream(request: ProviderChatRequest): AsyncIterable<ProviderStreamEvent>;
  describe(): { isolation: ExecutionIsolationRequirement; runtime: string };
}
```

with the in-process adapter (today's behaviour, for first-party providers) and
the supervised adapter (docker / process / wsl, for third-party and authored
plugins). The domain never learns which one is in use.


---

## 4. Not asking the operator every time

1. The profile is translated into an `Effect` (network egress to the declared
   hosts, plus the reads/writes the profile allows).
2. `inferEffectRisk` gives the level; `ApprovalPostureResolver` decides
   `allow` / `requires_approval` / `blocked` from the level, the profile and
   the operator's autonomy level.
3. `allow` → no prompt at all. This is the normal case for a `network-only`
   provider: a narrow box does not need a human.
4. `requires_approval` → one card, and the operator's standing grant (the
   lease the posture resolver already accepts) makes the answer durable. The
   operator can also say "always allow this provider" once.

No new prompt, no new approval flow: the platform's own machinery, with a
narrower box making `allow` the common case.

---

## 5. Phases

Each phase is one commit, independently reversible, with its own test strategy.

| Phase | Status | What | Tests | Risk |
|---|---|---|---|---|
| 1 | **done** | The manifest declares the **sandbox profile** and the **capabilities** (the platform's package vocabulary); both are validated at publication (Zod, on the promoted bytes) and surfaced in the status. The capability gate becomes the profile's specification: the source has to stay inside the declaration. | unit: profile derivation (hosted / local / private / unknown kind), the gate refusing an undeclared capability, the manifest round-trip through the package adapter, the publication refusing an invalid declaration | low — no runtime change |
| 2 | proposed | The plugin becomes a **command with a stdio protocol**, executed through `ExecutionRequest` / `ExecutionResult` (`SupervisedProcessExecution` first, then the container adapter). The provider domain talks to it through `ProviderSandboxPort`. | contract: the same provider answers identically in-process and supervised; the streaming events arrive in order; a plugin that crashes surfaces as a failed call, not a broken runtime | medium — the plugin contract gains the proxy form; the latency must be measured here |
| 3 | proposed | The **lifecycle manager** owns the runtime: the plan selects it (`auto`), produces the approval and the notices; the profile maps to the effect and the risk, so a narrow profile resolves `allow` and the standing grant makes it durable. | contract: a narrow profile resolves `allow` with no prompt; an out-of-profile one resolves `requires_approval`; a granted standing grant removes the prompt | low |
| 4 (on demand) | proposed | The `gvisor` / `firecracker` adapters for the `microvm` requirement | contract: the same port, the same behaviour, a different executor | high — credential injection and egress per adapter |

Phase 2 carries the one unknown that must be measured, not assumed: **the
latency of the extra hop**, for a plain call and for a streamed response. If
the streaming cost is unacceptable, the supervised process stays the default
and the container is offered only to the plugins that need a real box.


---

## 6. Honest limits

- The latency of the extra hop is **not measured yet**. Everything above says
  "measure it" on purpose: a number here would be a guess.
- A sandboxed provider cannot read a file the profile does not declare, and
  cannot reach `127.0.0.1` unless the profile declares `network.local`. The
  local case is expressible (`local-exec` + `network.local/local`), but until
  phase 3 an executor enforces it, the declaration is still advisory.
- Phase 1 is a **declaration, not an enforcement**: the gate checks the source
  statically (no privileged module, no undeclared capability), and the runtime
  still runs the plugin in-process. The enforcement is phase 2/3.
- The credential moves from "the plugin reads an environment variable" to "the
  platform hands it to the sandbox". The plugin can no longer read it at
  leisure; it receives it per call. The supervised execution contract carries
  paths and commands, not secrets — the credential injection is a real design
  point of phase 2, not a detail.
- A sandboxed provider cannot be a first-party provider without work: the
  first-party providers are in-process by design and stay that way.
- The `gvisor` and `firecracker` adapters are the platform's head, but the
  credential and the egress scope have to be solved per adapter; until then
  only the supervised process and the container are offered.
- The lifecycle manager plans and decides; it does not itself execute. The
  execution still goes through the supervised adapters, and the plan's actions
  (`start_runtime`, `execute_in_sandbox`, `cleanup_owned_resources`) are what
  the caller follows.
- The platform still carries **parallel vocabularies** for the same axes (four
  risk ladders, three backend lists, two side-effect models). Phase 1 did not
  add a fifth: the capability profile reuses the package vocabulary. The
  remaining duplication is real and is not resolved by this plan.

---

## 7. The challenge questions

**A. Purpose** — 1) The real problem: a plugin is code with the authority of
the process, and the operator is asked to approve things that a narrow box
would make safe. 2) The requirement is questioned: the ask was "safety", and
the naive answer (ask more) is wrong; the answer is "ask less, because the box
is narrow". 3) The complexity is not premature: the port is one interface, and
phase 1 is useful alone.
**B. Extremes** — 4) One provider, one call. 5) A hosted API with streaming.
6) A plugin that tries to escape: the child process dies, the report fails, the
operator sees a failure, not a compromise. 7) 10x the calls: the hop is per
call, so the latency scales linearly and the cost is the same as any other
provider. 8) The container host is down: the fallback is the child-process
executor, and the plugin degrades to that or fails loudly — never silently
runs in-process. 9) A malformed profile: rejected at publication (Zod).
10) Two calls to one sandboxed provider: the sandbox is per-plugin, not
per-call; the executor serialises per plugin the way the publication lock does.
**C. Coupling** — 11) Concrete dependencies: the container runtime and the
remote node, both behind the port. 12) The port is the seam. 13) Swapping the
executor changes one line at the composition root. 14) No single point of
failure: the in-process executor still exists for trusted plugins.
**D. Simplicity** — 15) The operator sees "Provider X — network only". 16) No
configuration. 17) A non-technical user never sees the machinery.
**E. Honesty** — 18) The limits are in section 6. 19) Nothing is hidden
there. 20) One port, one manifest field, one decision mapping: the
maintenance cost is the platform's existing vocabulary, not a new subsystem.
