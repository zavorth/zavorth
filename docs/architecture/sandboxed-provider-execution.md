# Sandboxed provider execution — decision record and plan

Status: **phases 1 to 4 implemented, plus the egress gatekeeper and the
gVisor runtime** (the manifest declares the sandbox profile and the
capabilities, they are validated at publication and surfaced in the status;
the plugin answers over a stdio protocol from a process of its own; the
platform decides whether it may run; the runtime behind it is a pluggable
executor; the plugin's own network calls can only reach what it declared).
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

#### The decisions phase 2 took

The decisions of phase 3 are in the same table: the credential out of the
effect, the plan in preview mode, the cached plan and the capabilities the
platform never gives.

| Decision | Alternatives | Why | Cost to reverse |
|---|---|---|---|
| The **host that speaks the protocol lives in the platform**, not in the artifact | the artifact ships its own host | one implementation, typechecked and unit-tested; the artifact stays a plain plugin module, so the in-process and the supervised mode load *the same file* and the parity is structural | Low: the artifact would need a generated host, and the plugin contract would change |
| The **protocol is newline-delimited JSON, validated with Zod on both sides** | a binary protocol, or JSON without validation | the pipe is already the boundary; JSON is inspectable when a plugin misbehaves; Zod keeps an unknown frame from being interpreted loosely | Low: the framing is one module |
| The streamed events are **batched per tick** into one frame | one frame per event | the pipe is the expensive part of the hop and a provider answers in bursts; the batching keeps the latency of the first token without paying the hop per chunk | Low: one more frame type in the protocol |
| The **credential crosses through the process environment**, under the env var names the manifest declares, and never through the protocol | the credential in the request payload | the authored plugin keeps reading the environment it already reads, so no plugin has to be rewritten; the protocol carries no secret at all | Medium: per-call delivery changes the plugin contract |
| The plugin process gets a **curated environment**, not the host one | the full environment | the credential of another provider must not be readable from inside the sandbox | Low: the allowlist is one list |
| A plugin that declares a profile is **never imported by the runtime** | importing it and then calling it supervised | the plugin's code must not enter the runtime process at all, not even to be discarded | Low: the discovery and the loader read the manifest instead of the module |
| The session is **one plugin process per provider instance**, started lazily | one process per call | the spawn is the expensive part; the hop, not the spawn, is what the measurement has to show | Low: the session lifetime is the adapter's business |
| The session **owns the spawn** instead of going through `executeSupervisedProcess` | the platform's one-shot process runner | the protocol needs a live session (writes on stdin, frames read as they arrive); the one-shot runner collects stdout at the end and cannot stream | Low: the session is the executor seam; the container adapter plugs into the same session |
| The **credential is not part of the effect** | reading the credential as a secret access | the platform delivers it inside the sandbox, to the endpoint the plugin was declared for; the generic "secret and egress" rule is about an agent exfiltrating a secret, which is not this shape | Medium: the delivery would have to become a per-call protocol field |
| The lifecycle plan is asked in **preview** mode | asking the plan to start the runtime | the provider path asks which runtime fits; the executor starts it, and the runtime-start approval belongs to the executor | Low: one flag |
| The plan's answer is **cached for a minute** | asking on every session | the probe of the runtimes costs half a second and the availability does not change by the call | Low: the cache is one field |
| The capabilities the platform **never** gives to a provider raise the risk to critical | denying them by name | the platform's posture refuses a critical operation; the capability list is the only provider-specific rule | Low: a set of kinds |
| The runtime behind the protocol is a **pluggable executor** behind `ProviderSandboxExecutor`, chosen by `ProviderSandboxExecutorRegistry` | the provider domain knowing the runtimes, or a runtime per provider type | the "mind" of the sandbox is the part that changes: a microvm, a private cluster, an enterprise sandbox or a brand new one is one more executor in the registry, and nothing in the protocol, the session or the domain changes | Low: the port is one interface |
| The container executor **reuses the platform's own hardening** instead of writing its own | a second set of container arguments | one place decides how a container is hardened, so a new executor cannot weaken the policy by accident | Low: the executor adds the plugin host, the credential and the network |
| The credential crosses into the container through an **environment file**, deleted right after the start | `-e NAME=value` in the command line | the command line is readable by every process of the host; the file is not | Low: one temporary file |
| The container's network is the **host's for a local endpoint** and the **bridge for a remote one** | `--network none` everywhere, or one policy for all | a local runtime lives on the host's loopback and is unreachable from the bridge; the platform's default (`none`) would break every provider | Medium: the egress allowlist is still declarative — an allowlist needs a proxy, which the platform does not have yet |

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
  streamed token crosses a boundary. The hop was measured (sub-millisecond for
  a plain call, ~1 ms for a streamed response of five events, with the
  batching of the protocol).
- The credential has to be handed to the sandbox instead of being read from
  the environment by the plugin. In phase 2 it is handed at the process
  boundary, under the declared env var names — the plugin still reads it from
  the environment, but it can no longer see anything else.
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
| The plugin host living in the platform | Low. The artifact would need to ship a host, and the plugin contract would change. |
| The credential crossing through the process environment | Medium. Per-call delivery changes the plugin contract and every authored plugin. |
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
**command** that answers over a small protocol on stdio:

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
  readonly name: string;
  chat(messages, tools?, options?): Promise<LlmResponse>;
  streamChat?(messages, tools?, options?): AsyncIterable<LlmStreamEvent>;
  describe(): { runtime; isolation; command; pluginDir };
}
```

with the in-process adapter (today's behaviour, for first-party providers) and
the supervised adapter (docker / process / wsl, for third-party and authored
plugins). The domain never learns which one is in use.

### The protocol (phase 2, implemented)

Newline-delimited JSON, one frame per line, both directions, correlated by the
frame id. The contract lives in
`src/contracts/providers/ProviderPluginProtocolContract.ts` and both sides
validate every frame with Zod.

| Frame | Direction | Carries |
|---|---|---|
| `init` | parent → plugin | the factory context (provider name, endpoint, credential env name, default model) |
| `chat` | parent → plugin | the messages, the tools and the chat options |
| `streamChat` | parent → plugin | the same payload, answered with events |
| `describe` | parent → plugin | the provider descriptor |
| `ready` | plugin → parent | the provider name and whether it streams |
| `chat.result` | plugin → parent | the provider response |
| `stream.event` | plugin → parent | one stream event, in order |
| `error` | plugin → parent | a typed code and message |

Two things never cross the wire:

- **The credential.** It reaches the plugin through the process environment,
  under the env var names the plugin manifest declares, and it is resolved by
  the platform (vault first, environment second). The plugin process gets a
  curated environment, not the host one: the credential of another provider is
  not readable from inside the sandbox.
- **The abort signal.** Cancellation is the parent's decision: it terminates
  the session, and the pending call fails with `aborted`.

The pieces:

| Piece | What it does |
|---|---|
| `ProviderPluginHostRunner` | the process side: loads the plugin module and serves the protocol |
| `ProviderPluginSession` | the parent side: spawns the command, frames the traffic, enforces the call timeout, produces the `ExecutionResult` receipt |
| `SupervisedProviderSandboxAdapter` | the port implementation on top of the session: starts the plugin on the first call, keeps it, replaces it when it dies |
| `InProcessProviderSandboxAdapter` | the port implementation for the providers that stay in-process |
| `ProviderSandboxRuntimePolicy` | the plan: in-process or supervised, and the isolation requirement the profile maps to |

A plugin that declares a sandbox profile is **never imported by the runtime**:
the discovery and the loader read its manifest and register a supervised
provider. The plugin's code only runs in its own process — the test proves it
by comparing the pid the plugin recorded with the pid of the runtime.

### The runtime is a pluggable executor (phase 4, implemented)

The protocol does not know what runs the plugin. That is the port:

```ts
export interface ProviderSandboxExecutor {
  readonly id: string;
  readonly isolation: ExecutionIsolationRequirement;
  isAvailable(): Promise<boolean>;
  spawn(request: ProviderSandboxSpawnRequest): Promise<ProviderSandboxProcess>;
}
```

- `ProviderSandboxExecutorRegistry` holds the runtimes in priority order and
  picks the **strongest available one that satisfies the declared
  requirement**. When nothing satisfies it, the platform degrades to the
  child process **and says so**: the requirement is then declared, not
  enforced, and the receipt records it.
- `SupervisedProcessProviderExecutor` — the child process. The isolation it
  provides is `none`, and it always works.
- `DockerProviderExecutor` — the container. It reuses the platform's own
  hardening (read-only filesystem, no capabilities, no new privileges, the
  resource limits), mounts the plugin host and the runtime read-only, hands
  the credential over through an environment file that is deleted right after
  the start, and picks the network the endpoint needs (the host's for a local
  endpoint, the bridge for a remote one).

A new runtime — a microvm, a private cluster, an enterprise sandbox — is one
more executor in the registry. The protocol, the session, the decision and
the provider domain do not change.

**One list, one truth (the follow-up, implemented).** The registry is not a
second opinion: it is **derived from the sandbox control plane**, the same
list the natural surfaces read (the lifecycle plan, the doctor, the
auto-knowledge). Every executor speaks the control plane's vocabulary
(`container`, `gvisor`, `process`), so when the user asks the agent — in any
language, through the existing meta-tools — to explain, enable or change a
sandbox runtime, the explanation and the execution cannot disagree: they read
the same source. Turning gVisor on is the platform's own configuration
(`ZAVORTH_DOCKER_SANDBOX_RUNTIME=runsc`), which the control plane reflects and
the registry derives; no bespoke tool, no parallel mechanism. The derivation
test proves the invariant: every runtime offered to a provider plugin is a
runtime the platform told the agent about, and the process fallback always
exists.

### The egress gatekeeper (the follow-up, implemented)

The plugin declares what it needs to reach; the proxy is the enforcement.
`ProviderEgressProxy` is a local HTTP proxy, bound to the loopback interface
on an ephemeral port, that lives as long as the plugin session. The plugin's
own `fetch` uses it through the environment (`HTTPS_PROXY` +
`NODE_USE_ENV_PROXY`), so **no plugin changes a line**: the allowlist is the
endpoint in its manifest and, when it asked for the local network, the local
hosts. Every call to a host it did not declare is refused with a 403.

- In the child process, the door is given by convention (the environment)
  and guarded by the gate (no raw sockets); in the container, the network is
  the host's and the proxy is the only door that answers.
- The cost is one local hop on a call that already crosses the internet
  (~1 ms on a 100-500 ms provider call), and the hop is measured with the
  rest.

The gVisor runtime is the same container executed by `runsc` — a user-space
kernel between the plugin and the host's kernel. It is offered only where
`runsc` is installed; when it is not, the registry degrades silently and the
operator never configures anything.

### The measured extra hop (phase 2 and 3)

The hop is measured, not assumed: the supervised test runs the same call
in-process and supervised, twenty times each, and reports the **median** of
the difference.

| Measurement | In-process | Supervised | Extra hop |
|---|---|---|---|
| a plain call | ~0.00 ms | ~0.00 ms | **sub-millisecond** |
| a streamed response (5 events) | ~0.00 ms | ~1.00 ms | **~1 ms** |

Measured on the development machine (Windows, Node 24). The number is a
measurement of *this* machine, not a promise: the cost of the hop is one JSON
round trip through a pipe.

**What the hop is.** The runtime writes the request frame to the pipe, the
plugin's process wakes up, does the work and writes the answer back, and the
runtime reads it. That is one round trip, and it is paid **per call**, not per
process: the plugin process is started once and kept, so the expensive part
(the spawn) is paid once per session, not once per call.

**Why it is not a problem for streaming.** The pipe is the expensive part, and
a provider answers in bursts. The host therefore batches the events that
arrive in the same tick into a single frame (`stream.batch`), so a burst
crosses the boundary once instead of once per chunk. Measured without the
batching, the same streamed response cost ~4 ms; with it, ~1 ms. The consumer
sees the same events in the same order either way — the batching is inside
the protocol, not in the caller's shape.


---

## 4. Not asking the operator every time

1. The declared capabilities become an `Effect` (the platform's model of what
   an action touches: the egress to the declared endpoint, the writes, the
   processes, the sends).
2. `inferEffectRisk` gives the level; `ApprovalPostureResolver` decides
   `allow` / `requires_approval` / `blocked` from the level, the profile and
   the operator's autonomy level.
3. `allow` → no prompt at all. This is the normal case: a plugin whose
   declared capabilities are all *ordinary* — the network kinds and the
   credential it was handed — needs no human, because the box is narrow.
4. `requires_approval` → one card, and the operator's standing grant (the
   lease the posture resolver already accepts) makes the answer durable. The
   operator can also say "always allow this provider" once.
5. `blocked` → the plugin never runs. A capability the platform never gives to
   a provider (the agent's memory, the session state, the screen) raises the
   risk to critical, and the platform's posture refuses a critical operation.

The credential is deliberately **not** part of the effect. The platform
delivers it to the sandbox, under the env var names the manifest declares, and
it goes to the endpoint the plugin was declared for. The generic effect rule
that forbids "read a secret and reach the network" is about an agent
exfiltrating a secret, which is not this shape; the delivery itself stays in
the receipt and in the effect metadata.

No new prompt, no new approval flow: the platform's own machinery, with a
narrower box making `allow` the common case.

### The decision, as it runs (phase 3, implemented)

| Step | System | What it decides |
|---|---|---|
| the capabilities become an effect | `Effect` / `inferEffectRisk` | what the plugin touches and how risky that is |
| the posture | `ApprovalPostureResolver` | `allow` / `requires_approval` / `blocked` |
| the standing grant | the grant vault (the platform's own leases) | whether the operator already answered for good |
| the runtime | `ZavorthSandboxLifecycleManager.plan` | which runtime the platform would use, and the operator-facing notices |
| the decision window | the unified approval harness | the card the operator decides on |

The plan is asked in **preview** mode: the provider path asks which runtime
fits the declared requirement, it does not ask the platform to start a heavy
runtime — the executor does that, and the runtime-start approval belongs to
it. The answer is cached for a minute, because the probe of the runtimes
costs half a second and the availability does not change by the call.

---

## 5. Phases

Each phase is one commit, independently reversible, with its own test strategy.

| Phase | Status | What | Tests | Risk |
|---|---|---|---|---|
| 1 | **done** | The manifest declares the **sandbox profile** and the **capabilities** (the platform's package vocabulary); both are validated at publication (Zod, on the promoted bytes) and surfaced in the status. The capability gate becomes the profile's specification: the source has to stay inside the declaration. | unit: profile derivation (hosted / local / private / unknown kind), the gate refusing an undeclared capability, the manifest round-trip through the package adapter, the publication refusing an invalid declaration | low — no runtime change |
| 2 | **done** | The plugin becomes a **command that answers over a stdio protocol** (newline-delimited JSON, validated on both sides). The session is executed through the platform's `ExecutionRequest` / `ExecutionResult` contract, and the provider domain talks to it through `ProviderSandboxPort` (in-process adapter and supervised adapter). A plugin that declares a profile is never imported by the runtime. | contract: the same provider answers identically in-process and supervised; the streaming events arrive in order; a plugin that crashes surfaces as a failed call and the next call starts a fresh plugin; the credential reaches the plugin through the environment and never through the protocol; the discovery proves the plugin code ran in another pid; the extra hop is measured | medium — the plugin contract gains the proxy form; the measurement is in the document |
| 3 | **done** | The **lifecycle manager owns the runtime**: the plan says which runtime the platform would use and produces the operator-facing notices, and the declared capabilities become an effect whose risk the posture reads. A narrow profile resolves `allow` and nobody is asked; a profile outside the ordinary asks once; the standing grant makes the answer durable; a capability the platform never gives blocks the plugin. | contract: a narrow profile resolves `allow` with no prompt; an out-of-profile one resolves `requires_approval` and opens the window; a granted standing grant removes the prompt; a forbidden capability resolves `blocked`; the adapter refuses to start the session while the decision is pending | low |
| 4 | **done** | The **runtime behind the protocol is a pluggable executor**: the provider domain knows only `ProviderSandboxExecutor`, and `ProviderSandboxExecutorRegistry` picks the strongest available runtime that satisfies the declared requirement. The child process and the container are two executors; a microvm, a private cluster or an enterprise sandbox is one more entry in the list. | contract: the registry picks the strongest available runtime; an unavailable runtime is skipped; a runtime that does not satisfy the requirement degrades to the child process **and says so**; a runtime the platform did not know about is accepted; the container invocation keeps the platform hardening, mounts the plugin host read-only, never puts the credential in the command line, and picks the network the endpoint needs | medium — the container needs Docker and a built runtime; the egress allowlist is still declarative |

Phase 2 measured the latency of the extra hop, and phase 3 measured the
streamed one and removed the per-event cost with the batching of the
protocol (see the measurement above). If the streaming cost still matters
for a provider that streams token by token, the supervised process stays the
default and the container is offered only to the plugins that need a real
box.


---

## 6. Honest limits

- The extra hop is measured for a **plain call** (sub-millisecond on the
  development machine) and for a **streamed response** (~1 ms for five events,
  with the batching of the protocol). The numbers are a measurement of this
  machine, not a promise: the hop is one round trip through a pipe, paid per
  call and amortized per burst in a stream.
- Phase 2 executes the plugin in a **child process**, not in a container. The
  declared isolation requirement (`container`) is recorded in the execution
  request, and the process is the boundary that exists today. The container
  runtime arrives with phase 4; until then the requirement is declared, not
  enforced. Phase 3 makes the platform *decide* which runtime it would use
  and record it, but the executor that satisfies it is still the process.
- The **container executor** needs Docker and a **built** runtime: the plugin
  host is mounted from the compiled tree, and a source checkout has no
  compiled host to mount. Without them the executor is not available and the
  child process serves the plugin, which the platform says out loud.
- The **egress of a containerized plugin is not allowlisted yet**: the
  container gets the host network (a local endpoint) or the bridge (a remote
  one), and the declared targets are not enforced inside the container. An
  allowlist needs an egress proxy, which the platform does not have.
  **Update:** the gatekeeper exists now — see "The egress gatekeeper". In the
  child process the door is given by convention (the environment points the
  plugin's `fetch` at the proxy, and the gate already forbids raw sockets); in
  the container it is the enforcement. A plugin that deliberately bypasses
  the proxy env inside a container without `--network none` would still have
  the host's network — the hard, network-level isolation is what a
  `--network none` + proxy-only topology would add.
- The `gvisor` runtime is **implemented** (the docker executor in the runsc
  mode) and offered only where runsc is installed; the registry degrades
  silently when it is not. The `firecracker` runtime is **not implemented**:
  it needs a microVM orchestrator (the rootfs, the kernel image, the stdio
  through the VM), which is a project of its own and cannot be born
  ready-configured on a normal machine.
- The credential reaches the plugin through the **process environment**, under
  the env var names the manifest declares, and the plugin process gets a
  curated environment. It is not delivered per call: the plugin still reads it
  from the environment, as it always did. The per-call delivery is a later
  phase, and it would change the authored plugin contract.
- A sandboxed provider cannot read a file the profile does not declare, and
  cannot reach `127.0.0.1` unless the profile declares `network.local`. The
  local case is expressible (`local-exec` + `network.local/local`), but until
  phase 3 an executor enforces it, the declaration is still advisory.
- The plugin's **own HTTP calls are not filtered by the platform's egress
  guard**: the guard belongs to the platform's own provider clients, and the
  authored plugin makes its calls with its own `fetch` (in-process or
  supervised). The declared capabilities describe what the plugin may reach;
  the enforcement is the executor's job, which phase 3 brings. The redaction
  guard, on the other hand, is preserved: the messages are sanitized in the
  runtime before they cross the wire.
- The phase 1 declaration is **a specification, not a sandbox**: the gate
  checks the source statically (no privileged module, no undeclared
  capability). What the plugin can actually reach at runtime is enforced by
  the executor, which phase 3 brings.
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
