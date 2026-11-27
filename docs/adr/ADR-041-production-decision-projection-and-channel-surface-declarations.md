# ADR-041: Production decision projection and plugin-owned surface declarations

- **Status:** Accepted
- **Date:** 2026-11-26
- **Amends:** ADR-040
- **Scope:** Independent audit and correction of decision/card unification Phases 1 and 2; preparation for Phase 3

## Context

ADR-040 established `DecisionRequest`, `DecisionCard`, `SemanticCard`, and `SurfaceResponse`, but the first implementation left four architectural gaps:

1. The decision projection had no production consumer.
2. `DecisionProjection` and `projectSemanticCard` independently constructed surface actions and responses, so their behavior could drift.
3. Desktop rendered fixed approval buttons without consulting a host `SurfaceProfile`.
4. Built-in channel profiles duplicated values owned by plugin declarations; Discord had already drifted from its declared text limit, and other capability differences existed.

The audit also found a lifecycle defect: synchronous `createAndPublish` could persist and publish a pending decision before rejecting an `auto_allow` policy that required asynchronous execution. That left an orphan decision and event despite the caller receiving an error.

## Decision

### 1. Plugin declarations are the only channel capability source

`ChannelSurfaceDeclarations` aggregates the declarations exported by Telegram, Discord, WhatsApp, Signal, iMessage, Slack, Teams, Email, and Instagram. It stores references to those declarations and copies no capability values.

`SurfaceProfileRegistry` consumes that catalog through `toSurfaceProfileRegistration`, the same conversion used during plugin boot. Host-owned surfaces (`cli`, `web`, `desktop`, `plain`, `api`, `chat`, `mobile`, and `system`) remain in the registry because no channel plugin owns them.

A2A, Twilio, and X remain boot-only registrations. Expanding the built-in set is a separate product decision, not part of this correction.

### 2. There is one semantic projection engine

The decision flow is:

`DecisionRequest -> DecisionCard -> SemanticCard -> projectSemanticCard(profile) -> SurfaceResponse -> renderer`

`DecisionProjection` creates declarative semantic controls and delegates action kinds, callback filtering, native/text mode selection, and `SurfaceResponse` construction to `projectSemanticCard`. It no longer contains a second response builder. Rich `DecisionCard.blocks` travel as optional declarative `SemanticCard.blocks`, so consolidation does not discard rich content; profiles without `rich_embed_card` still filter it before projection.

`projectSemanticCard` owns the `callback_action_payloads` boundary for every producer. A callback payload is emitted only when the target profile declares that affordance; otherwise the command fallback remains available and `callbackData` is `null`.

### 3. Projection uses the viewer surface, not an inferred conversation origin

`conversation.approval.list` accepts an optional `surface`. When present, the host derives a `DecisionCard` and `ProjectedSurfaceMessage` from each authoritative `DecisionRequest` and returns them as transient `presentations` alongside the legacy `approvals`.

Without `surface`, the response remains the legacy `{ approvals }` shape. Cards and projections are not persisted and do not become another source of truth. The conversation service is not modified to invent or store a source channel merely for presentation.

### 4. Desktop consumes the host projection through the production RPC with safe binary degradation

Desktop requests `surface: "desktop"` through the explicit `GatewayClient.listConversationApprovals` contract, implemented by `GatewayClientImpl` and forwarded by the Electron `GatewayRpcRouter` as `conversation.approval.list`. The host resolves the `desktop` profile (`rich-app`) and its declared `web` render target.

The renderer accepts only a complete serializable projection subset whose `profileId` is exactly `desktop`, with boolean `usedNativeButtons` and string `text`. A foreign, malformed, or non-native projection produces a localized degradation notice. A missing projection remains the compatibility path for older hosts and realtime records not yet reloaded.

Pending binary decisions always retain localized approve/reject controls backed by `conversation.approval.decide`; projected `/decide` text is not presented as a working Desktop action in this phase. Submission has a synchronous in-flight guard and uses the canonical `approval:{orgId}:{approvalId}` idempotency key. Session-permission requests remain in their own executor flow rather than being converted into conversation cards with fabricated identities.

Operator copy derives from canonical `status` and `executionStatus`, not the host's English `stateLabel`. Raw RPC and execution errors stay out of the UI and are logged for diagnostics; the operator receives localized recovery copy. Approval/rejection commands for multi-question and write-in cards remain Phase 3 work.

### 5. Invalid synchronous publication leaves no persisted artifact

`DecisionService.createAndPublish` completes synchronous policy validation before saving the request or publishing events. The gateway facade rejects an already-used decision ID before mutating executable metadata, removes in-memory execution metadata only when the corresponding decision was never persisted, and retains metadata needed for retry and reconciliation after a decision reaches the store. A rejected duplicate therefore cannot replace the original action payload.

## Alternatives considered

1. **Keep the legacy projection as the production stack.** Rejected: it would preserve two action/response implementations and make future channel drift likely.
2. **Infer the presentation channel from the conversation.** Rejected: a conversation can be viewed from another surface, and the current conversation service does not own a reliable origin-channel field.
3. **Return a new presentation-only RPC and remove the old list.** Rejected: it would add a parallel API and break existing clients instead of making the existing production path evolve compatibly.
4. **Let every semantic-card producer filter callbacks.** Rejected: producers would still drift; the shared projection engine is the correct capability boundary.
5. **Expand every channel into the built-in registry while removing duplication.** Rejected as out of scope: it would change adoption behavior beyond the four audit findings.

## Consequences

### Positive

- Plugin boot and built-in resolution produce equal profiles for all nine unified channels.
- Decision actions and responses have one implementation and one callback-capability policy.
- Desktop has a real production path through the explicit client contract, Electron router, host surface profile, and localized binary renderer.
- Older RPC clients keep their response contract, and older host responses retain Desktop binary rendering; invalid viewer projections degrade visibly without removing the safe action path.
- Duplicate clicks cannot issue concurrent decisions, raw internal errors do not leak into operator copy, and session permissions are not misidentified as conversation decisions.
- Rejected synchronous publication no longer leaves a pending request or event behind.

### Negative and limitations

- The optional presentation response is larger than the legacy approval list because it includes derived cards and projections.
- Approval events trigger a host list refresh to obtain the viewer-specific projection; this favors correctness over minimal RPC traffic.
- Multi-question interaction, arbitrary option execution, and write-in submission on Desktop are not implemented in this phase. Before introducing `ask_user`, Phase 3 must route non-approval purposes away from the binary card; all current producers are approval-purpose.
- `/decide` commands and `decide:*` callback payloads are projection contracts, not a claim of completed text/callback ingestion. Their typed multi-question absorption is Phase 3; the Phase 2 production Desktop path keeps using `conversation.approval.decide` through its localized binary controls.
- Exact `profileId === "desktop"` is intentional for the current contract, and any future custom Desktop profile must declare its accepted identity rather than weakening foreign-profile rejection.
- A2A, Twilio, and X are not built-in surface profiles.

## Verification path

- Compare built-in and boot-adopted profiles for every unified plugin, including reference identity with the plugin declaration.
- Exercise `DecisionProjection` across web, Telegram, CLI, plain, and desktop profiles, including multi-question IDs and callback behavior.
- Exercise `projectSemanticCard` directly to prove that callbacks are removed when the profile lacks `callback_action_payloads` and that deny/command fallbacks survive.
- Call the real control-socket dispatcher with and without `surface`, using both `desktop` and `plain` viewer profiles.
- Render the Desktop card with valid, foreign, malformed, and non-native projections; verify that binary controls remain available, projected `/decide` text is not shown as an action, and raw host details do not enter operator copy.
- Exercise two clicks in the same render cycle, assert one canonical idempotent RPC, and verify that session permissions never become synthetic conversation cards.
- Run the real Host/control-socket/`WsTransport`/`GatewayClientImpl` round-trip with `surface: "desktop"`, followed by focused Jest and Vitest suites, Desktop renderer/Electron typechecks, and ESLint on changed files. Record unrelated repository-wide baseline failures separately rather than attributing them to this change.

## Verification evidence

- Final Host regression: **12 suites, 85/85 tests passed**. An earlier pre-red-team run covered a different set of 12 suites and passed 90/90; the counts are recorded separately.
- Final Desktop regression: **6 files, 25/25 tests passed**, including the previously stale workspace specification that had encoded raw errors, session-queue merging, and missing idempotency. The earlier focused router/UI run passed **2 files, 12/12 tests**.
- The real Host/`WsTransport`/`GatewayClientImpl` E2E listed the pending backlog with a `desktop` native projection before deciding it. Router tests prove the production IPC forwarding.
- Desktop renderer and Electron typechecks passed with zero errors; ESLint on the changed client, router, UI, tests, and localization files passed with zero errors or warnings.
- The full i18n gate, all 67 CLI command checks, DDD/public-surface/test-ratchet/shared-core checks, and `git diff --check` passed.
- Closeout keyboard regression: the shared dispatcher test first reproduced native `Enter` cancellation (`1 failed, 6 passed`) and passed **7/7** after preserving activation on interactive controls; the package typecheck passed with a 2 GB heap.
- Closeout realtime regression: the main-process ticket helper was added red-first and passed **3/3**; it uses only the active profile credential and derived/configured HTTP base, never a renderer-supplied token or URL. Electron typecheck passed with a 2 GB heap.
- The independent closeout review found one realtime MAJOR: ticket failure was invisible and fell back to an unauthenticated socket. Focused regressions reproduced both the missing reconnecting banner and the missing fail-closed transport behavior (**2 failed, 11 passed**), then passed **13/13** after wiring the existing banner and rejecting ticket IPC failures without constructing a socket. Conversation E2E/router/ticket regressions passed **11/11**. The Vite production build completed with a 2 GB heap.
- Final Desktop renderer and Electron typechecks passed with 2 GB heaps. Focused ESLint reported **0 errors** and 26 existing unused-import warnings in `GatewayIpcBridge.ts`; `git diff --check` passed.
- The real Host smoke exposed five approvals and returned `status: approved` with `executionStatus: succeeded`. The final non-NVDA Electron run exited 0 with all five states, `en`/`pt`/Arabic RTL, keyboard focus, eight screenshots, **0 console errors**, **0 page errors**, 2,730 AX nodes and zero residual Electron processes. Independent visual inspection found no layout, clipping or overlap defect in the eight screenshots; exact localized text is established by DOM/ARIA assertions rather than OCR transcription.
- **OS-level NVDA approval is not verified.** Attempts 08-15 did not produce the required focused Approve speech, physical Enter approval and announced resulting status on the main window. The user approved stopping without more harness patches. `nvda-blocked.json` records the evidence and the closeout remains blocked; no `nvda-release.json` was created.
- Independent static design review reported 1 BLOCKER, 4 MAJOR, and 3 MINOR in the first pass. After corrections and a second pass, one stale-test MAJOR was fixed and the closure check reported **no remaining BLOCKER or MAJOR**. Three bounded MINOR debts from that review are recorded in `.slim/deepwork/decision-projection-phase12-audit.md`. The later keyboard/realtime closeout review also reached **0 BLOCKER / 0 MAJOR** after its realtime correction; its open MINOR/NIT findings are explicitly recorded in `.slim/deepwork/decision-phase12-complete-closeout/red-team.md`.
- The repository-wide Host typecheck remains limited by the pre-existing OAuth, Cockpit, MCP/ops config, and `conversation.send` baseline. Repeating the focused typecheck with a 4 GB heap reproduced only that baseline and no diagnostics in this front's tests. Default-heap Jest and focused-typecheck attempts ended in OOM before reporting results; the recorded runs used a 4 GB heap.

## Required challenge questions

1. **What real problem does this solve?** It connects the unified decision model to actual production rendering and removes capability/projection drift instead of leaving contracts and tests isolated from runtime behavior.
2. **What simpler solution would be equivalent?** Passing the existing viewer surface through the existing approval-list RPC is smaller than adding a channel-origin model or a parallel presentation API.
3. **What complexity was deferred?** Generic multi-question controls, arbitrary action dispatch, a new presentation store, and expansion of all boot-only channels were deferred.
4. **What is the simplest case?** One pending binary approval viewed on Desktop: the host projects with `desktop`, and the existing approve/reject controls remain visible.
5. **What is the expected case?** The same conversation viewed through Desktop and a text-only profile receives different transient presentations from the same `DecisionRequest`.
6. **What is the extreme case?** Fifty authored options remain complete in text while the card respects the interactive button budget; multiple questions retain unique action and callback IDs.
7. **What happens at 10x or 100x load?** Presentation derivation and approval-event refreshes increase CPU and RPC volume. Caching would need `(decisionId, revision, surface, profileRevision)` invalidation and is deliberately not introduced without measurements.
8. **What happens when a plugin or capability is unavailable?** Built-in resolution still uses the shipped declaration; text and slash-command fallbacks preserve every option. Boot-only channels keep their existing adoption path.
9. **How is malformed or malicious input handled?** The server uses authenticated organization context and only accepts a surface hint for presentation. Desktop rejects malformed or foreign projection payloads, shows localized degradation, and keeps the safe binary controls.
10. **What happens under concurrent modification?** Projection reads the current authoritative request and includes its revision in semantic metadata/callback payloads. It does not save a stale derived card or change decision state.
11. **What are the concrete dependencies?** Plugin surface declaration modules, `SurfaceProfileRegistry`, `projectSemanticCard`, the control-socket dispatcher, and the Desktop approval view.
12. **Which interfaces permit replacement?** `ChannelSurfaceDeclarationEntry`, `SurfaceProfile`, `DecisionSurfaceProjectionResult`, `ConversationApprovalPresentation`, and the small Desktop `ApprovalSurfaceProjection` wire subset.
13. **What breaks if an implementation is swapped?** A renderer or transport can change behind the profile/projection contracts. Changing semantic action IDs or the RPC presentation shape requires consumer migration and compatibility tests.
14. **Is there a single point of failure?** `projectSemanticCard` is intentionally the single projection policy point; focused cross-surface tests guard it. The decision store remains the only lifecycle authority.
15. **Is the operator experience simple?** In the Phase 2 production path, Desktop operators keep familiar native controls with no profile or projection terminology. Text-only typed interaction is explicitly deferred rather than presented as completed.
16. **What configuration is required?** None. Desktop declares its viewer surface, and channels declare their own capabilities.
17. **Can a non-technical user understand failures and limitations?** Native Desktop controls preserve localized labels and uncertain execution states keep explicit reconciliation wording. Text-only projections remain readable, but their `/decide` ingestion is Phase 3 work.
18. **What real limitations remain?** Phase 3 interactions and text/callback ingestion are absent, approval refreshes add RPC work, and three boot-only channels are not built-in profiles.
19. **Were limitations omitted or hidden?** No. Repository-wide typecheck, lint-parser, and broad unrelated test failures are reported as baseline limitations, not converted into claims of a fully green repository.
20. **What is the maintenance cost after 6, 12, or 24 months?** Adding a capability should require changing only its plugin declaration and shared projection tests. Cost rises if producers bypass `projectSemanticCard`, if clients duplicate profile logic, or if Phase 3 adds another decision interaction path.
