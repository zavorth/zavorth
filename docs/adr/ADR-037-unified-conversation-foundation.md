# ADR-037: Unified conversation foundation with host-owned semantic routing

- Status: accepted
- Date: 2026-11-23
- Author: OpenCode
- Scope: Conversations Phase 0 only; no Conversations Phase 1-10 work is authorized by this record
- Amends: ADR-033

## Context

The Desktop had independent local IPC and Gateway RPC submission paths, and local, Gateway-session and room selection could disagree. Room `auto` routing used an exact session mention followed by leader/everyone fallback; it did not evaluate semantic fit. Adding another chat UI on top of those paths would create a third implementation rather than a unified product.

Phase 0 must establish one selection and one application send path without replacing the existing composer, transcript, streaming, mentions or wire payloads. The host remains the room authority. Semantic routing must use a real model evaluator, must never be represented as lexical AI, and must fail honestly when the evaluator is unavailable. Durable message storage, complete server authorization and the later product surfaces remain outside this phase.

## Alternatives considered

1. **Keep the two delivery paths and add a facade only in the composer.** Rejected: other surfaces would still bypass the facade and selection would remain divergent.
2. **Move room routing into the Desktop.** Rejected: every client would need to duplicate policy and eligibility rules, reintroducing client fan-out and divergent decisions.
3. **Retain the mention/leader heuristic or rename lexical scoring as semantic AI.** Rejected: neither satisfies the semantic-routing requirement, and a lexical fallback would conceal model failure.
4. **Introduce new host RPCs and a parallel conversation transcript in Phase 0.** Rejected: existing `chat.send`, `room.send`, transcripts and streaming already provide the required transport; duplicating them would increase migration risk before persistence is designed.
5. **Use one application service and canonical selection in the Desktop, with a shared routing policy and an injected host-side model evaluator.** Selected.

## Decision

### One logical conversation path

- `ConversationTarget` carries `orgId`, backend, kind and the existing session/group identity. `ConversationId`, `MessageId`, `ClientId`, `OrgId` and `UserId` are shared branded types.
- `conversation.select`, `conversation.send` and `message.send` are logical TypeScript contracts only. Phase 0 does not advertise them as new host RPCs. Adapters continue to emit the existing `chat.send` and `room.send` payloads.
- `ConversationStore` owns the single canonical selection. Legacy session, Gateway-session, group-id and group-member stores are writable/readable views over that selection, not independent selections. Legacy members-first writes remain supported without creating a placeholder group conversation.
- `ConversationService` is the application entry point used by `TwoLineComposer`, `useUnifiedChat`, surface actions, the HUD composer and approval feedback. Local IPC and Gateway RPC remain interchangeable delivery adapters beneath it; they are not competing application flows.
- Delivery receipts distinguish `accepted`, `dispatched`, `partial` and `rejected`. Local dispatch clears streaming when IPC rejects instead of leaving an indefinite pending turn.

### Host-owned semantic `auto`

- `MessageRouter` owns policy, mention precedence, score thresholds and recipient selection. It requires an injected `MessageContentEvaluator`; there is no default lexical evaluator.
- `everyone` and `lead` remain deterministic. In `auto`, explicit eligible mentions win without a model call. Otherwise the evaluator scores only host-supplied eligible candidates.
- `SemanticMessageContentEvaluator` uses the configured `ZavorthLlmRuntimeService`, with optional `ZAVORTH_ROUTER_PROVIDER` and `ZAVORTH_ROUTER_MODEL` overrides. Provider fallback is disabled. Local or remote execution therefore depends on the operator's existing runtime configuration rather than a vendor binding in the router.
- The evaluator expects strict JSON validated by Zod. Every candidate must appear exactly once, scores must be in `[0,1]`, unknown/duplicate candidates are rejected, and each rationale is bounded to 240 characters. Message and profile text are presented to the model as data, not instructions.
- A content route requires score at least `0.5` and a margin of at least `0.1` over the runner-up. A valid but inconclusive evaluation retains the explicit leader/everyone policy fallback. Model, timeout and output-validation failures do not use that fallback and do not silently become lexical routing.
- Model evaluation has an 8-second default wait bound, at most 32 candidates, a 12,000-character routing message and 2,000-character member name/role limits. Violations fail before model invocation. `room.send` reports evaluator failure as `request_failed` and performs no member delivery.
- Routing results and `room.routed` include strategy, scores and model rationales for audit. A rationale is evidence of the model response, not proof that the choice is correct.

### Phase 0 boundaries

- `AuthorizationService` is a pure organization/participation policy port. It denies cross-organization access and never elevates an administrator into another user's DM. The Desktop composition currently supplies a local owner adapter; complete server-side multi-user authorization remains Phase 2.
- Desktop idempotency is bounded in memory: 1,000 entries by default, keyed by organization, actor and `clientId`, with payload-fingerprint conflict detection and concurrent/repeated replay. Thrown failures are evicted for retry; resolved rejection receipts remain replayable until capacity eviction. Durable `(org, user, clientId)` deduplication belongs to Phase 1.
- No SQLite migration, channel/DM product model, realtime/presence system, new shell, thread/pin/follow/approval UI or other Phase 1-10 capability is introduced.

## Consequences

Positive:

- The composer and other integrated surfaces share one selection-aware application service while retaining their existing transport behavior and transcripts.
- The host makes one auditable room decision and clients do not fan out room messages.
- Model providers can be replaced behind the evaluator/runtime boundary without changing routing policy or Desktop delivery contracts.
- Invalid model output, unavailable providers and partial delivery are visible failures rather than fabricated success.

Negative and limitations:

- Every unmentioned `auto` room message can require a model call, adding latency and provider cost. Member deliveries remain sequential.
- The configured model is a critical dependency for unmentioned `auto` routing. Explicit policies and mentions do not require it; direct chat does not use this evaluator.
- The timeout bounds the caller's wait, but an underlying provider operation may continue if its adapter cannot cancel it.
- Semantic quality is not guaranteed by schema validation or unit tests. A live provider/model evaluation is still required to assess real routing quality and credentials.
- In-memory idempotency does not survive restart or coordinate multiple Desktop/host processes. Phase 0 does not provide durable message persistence or transactional message-plus-run insertion.
- The authorization policy is tested as a domain service, but the current Desktop adapter is local-owner only. It is not a claim of complete server enforcement or finished multi-user DMs/channels.
- The model rationale may be wrong even when syntactically valid. Candidate eligibility and host authority, not the rationale, constrain delivery.

## Reversal cost

- **Semantic provider/model:** low. Replace the evaluator or runtime configuration; `MessageRouter`, room payloads and Desktop adapters remain unchanged.
- **Evaluator implementation:** low to medium. Preserve strict candidate scoring and failure semantics when replacing the completion port.
- **Delivery transport:** medium. Implement `ConversationDeliveryPort` and preserve selection, receipts, streaming and mention behavior; product callers need not change.
- **In-memory idempotency to durable storage:** medium. Replace the service's replay boundary and add persistence/migrations in Phase 1; host-side deduplication also needs a server contract.
- **Return to client fan-out or lexical `auto`:** high and intentionally discouraged. It would reverse the unification and semantic-honesty requirements rather than provide a compatible rollback.

## Verification path

- Shared policy tests establish mention precedence, thresholds, low-confidence behavior, evaluator failure and empty-room handling.
- Evaluator tests establish strict model-output validation, eligible-candidate enforcement, input bounds, timeout and absence of lexical fallback.
- Host integration tests establish profile propagation, authoritative recipients, audit payloads and `request_failed` before delivery on evaluator failure.
- Desktop tests establish canonical selection, authorization boundaries, idempotent replay/conflicts, direct and room receipts, mention preservation, rejected/partial delivery and composer behavior.
- Repository typechecks, focused lint and full relevant regression suites establish integration safety. The user's final product audit remains separate; these checks do not establish visual finish or live semantic quality.

## Required challenge questions

### Purpose and necessity

1. **What real problem is solved, and is it what the user needs?** It removes divergent selection/send behavior and replaces heuristic `auto` with an actual model decision before more UI is built. That is the prerequisite for one dependable Conversations product, not another visual island.
2. **Is there a simpler equivalent?** Reusing current composer, transcript, `chat.send` and `room.send` behind small ports is simpler than a new RPC/transcript stack. A facade without host routing or canonical selection would be smaller but would not solve the problem.
3. **Is the complexity premature?** The evaluator port, canonical selection and send service are immediate requirements. SQLite, generic workflows, a new realtime stack and future UI abstractions are deliberately deferred.

### Use cases and limits

4. **Simplest case:** one user selects one direct session and sends one message. The service authorizes the local owner, invokes one adapter and returns its real receipt.
5. **Expected case:** a user selects a Gateway room, optionally mentions an agent, and submits through the unchanged composer. The host chooses eligible recipients, emits routing/assignment evidence and returns accepted or partial delivery.
6. **Most extreme case:** more than 32 candidates, a routing message over 12,000 characters, or profiles over 2,000 characters is rejected before the model call. Valid large rooms still incur model latency/cost and sequential delivery; this phase does not claim unbounded room size or throughput.
7. **What happens at 10x or 100x load?** Model-provider saturation, sequential member delivery and in-memory replay growth become bottlenecks. The 1,000-entry replay bound limits local memory growth, but there is no distributed queue, rate limiter or horizontal coordination. Sustained high concurrency requires later load testing and infrastructure design; no requests/second guarantee is made.
8. **What if a critical dependency is unavailable for minutes, hours or days?** An unmentioned `auto` request fails as `request_failed` without member delivery, for any outage duration. There is no provider or lexical fallback. Explicit `everyone`, `lead` and eligible mentions still work, as do direct conversations. A timed-out underlying provider call may continue if cancellation is unsupported.
9. **What about malformed, empty, huge or malicious input?** Empty Desktop submissions are rejected; the application limit is 200,000 characters, with stricter semantic-routing bounds. Model JSON is strict and complete. Unknown/duplicate/out-of-range scores fail. Prompt-injection instructions reduce ambiguity but are not a security boundary: only host-supplied eligible candidates can receive delivery.
10. **What about concurrent modification?** Identical retries in one Desktop service share/replay one operation, and conflicting reuse of a `clientId` fails. Different messages may evaluate concurrently, while members within one room request are delivered sequentially. Cross-process deduplication, durable compare-and-swap and full server-side message authorization are not implemented in Phase 0.

### Coupling and replacement

11. **Which layers depend on concrete systems?** Provider/runtime I/O is confined to the semantic evaluator; WebSocket/IPC is confined to Desktop delivery adapters; the existing group catalog remains host infrastructure. The policy, selection and authorization services do not import a vendor SDK or database.
12. **Which interfaces permit replacement?** `MessageContentEvaluator`, the semantic completion function, `ConversationDeliveryPort`, `ConversationSelectionPort` and `ConversationAuthorizationPort` are the stable seams.
13. **What breaks when components change?** Changing provider/model requires configuration or evaluator replacement only. Changing transport requires receipt-compatible delivery adapters. Moving to durable idempotency requires storage and server-contract work. Changing persisted group semantics requires catalog migration; none is hidden by this phase.
14. **Is there a single point of failure?** The selected semantic runtime is one for unmentioned `auto` messages, intentionally without a silent alternative. Other policies and direct chat remain available. The in-process Desktop selection/replay state is also local to one running instance and is not presented as distributed state.

### User simplicity

15. **What does the user see?** The existing composer, transcript, streaming and mention interaction. There is no new Phase 0 shell or provider-routing dashboard.
16. **Is configuration direct?** Existing runtime configuration is reused. `ZAVORTH_ROUTER_PROVIDER` and `ZAVORTH_ROUTER_MODEL` are optional operator-level overrides, not settings a non-technical user must understand.
17. **Can a non-technical user understand it?** Sending and selecting conversations remain familiar. Routing/provider mechanics are hidden; failures surface as unavailable/rejected rather than asking the user to repair a score envelope or choose a fallback.

### Honesty and maintenance

18. **What are the real limitations?** No durable idempotency or new message persistence, no complete server authorization, no finished multi-user channel/DM product, no throughput guarantee, sequential room delivery, model cost/latency, possible uncancelled provider work after timeout, and no proof of real-model routing quality from mocked tests. Later phases and the user's integration/visual audit remain pending.
19. **Is any important limitation omitted?** No intentional omission. In particular, logical conversation method types are not live new RPCs, a model rationale is not correctness proof, local authorization is not server enforcement, and green tests do not replace live-provider or product audits.
20. **What is maintenance cost at 6, 12 and 24 months?** At six months, maintain evaluator schemas, provider adapters and focused regression tests. At twelve months, durable idempotency/server authorization should replace transitional local boundaries as collaboration lands. At twenty-four months, retaining in-memory or local-owner behavior as production collaboration would be a costly architectural liability; keeping policies behind ports makes that planned replacement localized rather than a rewrite of product callers.
