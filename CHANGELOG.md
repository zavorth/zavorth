# Changelog

All notable changes to Zavorth will be documented in this file.

## [Unreleased]

### meeting-plugin-os

- Added first-party Google Meet, Zoom Meetings, Microsoft Teams, and Slack Huddles adapters through the canonical Plugin OS runtime, including natural-language lifecycle/setup capabilities, persistent browser profiles, provider-caption transcripts, final persistence, and guided Desktop setup.
- Added provider-neutral, explicitly selected realtime participation through Plugin OS. The bundled OpenAI bindings provide bidi realtime voice, agent-mode streaming STT, and PCM16 TTS around canonical-agent reasoning; transcribe mode remains independent of realtime cloud credentials. Isolated remote PCM16 capture and synthetic-microphone output are bounded and fail closed when configuration, media, or provider readiness is absent.
- Added response-generation and interruption fencing for stale realtime audio, active canonical consultations, and TTS. Natural Meeting end, external page close, explicit leave, and runtime shutdown now stop participation, clear realtime health, preserve final captions, release owned pages, and retry unfinished page cleanup.
- Added provider-caption speaker attribution, including Google Meet's leading speaker line and Zoom's caption-author selector, while keeping mixed realtime audio honestly labelled as `Meeting audio`. Slack confirmation/multi-device prompts and pre-existing active calls fail closed; owned prejoin binds the requested channel/workspace, cross-channel navigation loses authority, and asynchronous Join/Leave probes revalidate ownership. Browser audio capture, attachment, output, captions, and synthetic-clone cleanup follow the same session/page ownership. Honest transcription/realtime verification states remain separate; provider navigation, deterministic protocol tests, controlled DOM checks, and controlled Chromium audio checks do not claim external Meeting acceptance.

### conversations-phase-1

- Added durable organization-scoped SQLite channels, messages, channel/thread read cursors and presence in Electron main, with transactional legacy group import and saved-session compatibility. Personal conversations use `org-personal`.
- Conversation submissions now reserve `(orgId, userId, clientId)` and the user message atomically before delivery. Completed receipts replay after restart; conflicting, pending and unresolved attempts do not blindly resend.
- Local and Gateway transcript updates are mirrored through the existing unified conversation path and restored on reload. `chat.send`, `room.send`, streaming, mentions and host-owned room routing remain unchanged; synchronization and later-phase realtime surfaces are not included.

### desktop-native-f2

- Added device-global native notifications for successful active-turn completion while the window is away and for approval requests in the background or another session. Activation focuses the owning session, and approval actions resolve the registered server request exactly once.
- Native unsupported and delivery failures return structured, retryable results instead of being counted as shown; notification preferences no longer write fictitious Gateway configuration.
- Terminal shell preferences persist only after the host confirms the exact requested backend is ready and active. Unsupported local session auto-save and retention controls remain disabled rather than promising a second persistence system or deleting Gateway history.
- Island search cancellation now waits for the authoritative Gateway interruption and preserves the searching state on failure. Inactive upload cancellation and mail dismissal without a stable identifier return structured failures instead of synthetic success.
- Chat reasoning visibility now follows the active profile preference in the real message stream without hiding answers or tool execution, and the preference is restored on startup and profile switches.
- Settings provider deep links now expose only the four legacy destinations with real provider content, synchronize subview changes with the URL, preserve unrelated query/hash state, clean up on close, and handle post-mount navigation. Legacy Connections opens Gateway with the native Connections Registry still available. Decorative provider/toolset subview controls were removed; categorized Keys and moved MCP/plugin selection remain explicitly incomplete.

### unified-onboarding-phase-1

- Added one canonical, scoped and resumable onboarding journey for installation, profile, provider/model intent, security, channels, conversational personalization and the first mission. Legacy wizard completion remains compatible but no longer proves that the unified journey is ready.
- Added persisted state v2 with lazy in-memory v1 migration, subject/workspace isolation, revisions, non-secret drafts, defer/skip intent, first-mission receipt references and bounded idempotency receipts. The first successful mutation writes v2; there is no dual-write. Historically valid scoped files migrate through exact-name read fallbacks without resetting mixed-case IDs, and legacy completion no longer invents a profile selection.
- Added typed onboarding actions with optimistic concurrency, owner-token filesystem locking, atomic persistence and replay-before-revision behavior. HTTP mutations wait asynchronously; synchronous compatibility writes fail fast under contention. Corrupt or unsupported state fails explicitly, foreign stale locks are never taken over, and the legacy human-onboarding writer can no longer downgrade v2 state.
- Added authenticated `GET` and `POST /api/onboarding/unified` with strict payloads, canonical locales, provider-catalog validation and conflict responses. Secret-shaped values are rejected at persisted text boundaries; channel and mission evidence references are compact hashes.
- Provider, security and personalization readiness are projected from real evidence applicable to the requested scope. Host-global evidence applies only to `local-user/default`; other scopes require scoped adapters. Provider/channel mutations, visual surfaces, credential persistence and mission execution remain outside Phase 1.
### test-governance-evolution

- Grouped Jest execution now emits validated v2 checkpoints with expected scope, attempt-aware identity and sanitized per-file metrics. Portable filesystem and read-only GitHub adapters produce bounded cross-run history, agent-readable findings and deterministic JSON/Markdown analysis.
- Baseline and LPT shard recommendations are advisory and require explicit trusted evidence. `--update-baseline` no longer modifies `config/test-time-ratchet.json`; use `--suggestion-output` to review the analysis and apply any accepted budget in a separate human-reviewed change.
- Desktop testing now has a separate Jest inventory and one advisory canary with visible failure outcomes. The remaining desktop tests stay excluded until the configured evidence and ownership criteria are met.
- CI waits for the monorepo suite before aggregating its metrics, uses least-privilege nightly history access and publishes curated governance artifacts without raw logs, downloaded history or persisted checkout credentials.

### voice-flow-dictation-audit

- The microphone is now released when the **capture** ends, not when the transcription does. The runtime announces the end of the capture, the host publishes it, and the renderer lets go of the microphone at that moment. Before this, the browser kept recording through the whole transcription -- the room the operator never asked to dictate
- The island now actually shows the dictation. It had a note view with a waveform in it, and nothing ever selected that view: the level and the transcript were drawn where nobody could see them, and the outcome of the dictation was dropped on the floor
- The island owns what it draws. A pure module turns the phases into the two facts the surface needs -- the level of the voice being heard and what the operator is told -- and the copy stays in the surface, because a surface that speaks many languages cannot show an English sentence the runtime happened to write. The error is the exception: it carries the recipe, and rewriting it here would throw the recipe away
- The dictation selects the view that holds the waveform, and it does **not** open the island by itself: the presence of a surface stays the operator's choice
- The operator can now grant the permission the dictation is waiting for. The desktop asks the runtime owner and shows the answer; the capabilities the island offers are the ones the runtime itself recorded as missing in the receipt, so the surface never guesses which permission is owed, and a grant of one capability is never a grant of another
- The doctor stopped sending the operator to a door that does not exist: the remedy for a pending voice grant now names the island, which is where the grant happens. The voice readiness read-model is injected into the doctor, so the two can be proven without a machine that owns a microphone, a recognizer and an operating system
- The audit decisions are recorded in `docs/adr/0005-voice-dictation-host-binding.md` (D22, D23 and D24), with the options that were discarded and the questions that were answered before the implementation

### voice-flow-dictation-desktop

- The dictation is now reachable from the desktop. The island gained a named shortcut action (`island.dictate`, default `Ctrl+Shift+D`), registered in the shortcut registry that already exists, with the same persisted override and the same "this key is taken" truth as the other island actions. The shortcut alternates: the first press opens the capture, the second one ends it
- The island captures the microphone with an `AudioWorklet` and hands the samples to the main process as raw PCM. The browser is the only place a microphone can be opened, and the main process is where the decision lives, so the island captures what the operator says and never decides what it means
- The island shows the level of the voice being heard and the transcript, and drops both when the dictation ends, so a frozen bar never lies about a capture that already finished
- The capture follows the intended state instead of the order of the messages: a dictation that ends while the microphone is still opening closes the microphone instead of leaving it open
- The consent grants and the receipts now land in the same place the runtime keeps its own state, resolved by one written-down ladder. Before this, the desktop wrote the proof of a dictation where the doctor did not look, and the operator would see "consent pending" right after dictating
- The host binding decision is recorded in `docs/adr/0005-voice-dictation-host-binding.md`, with the desktop decisions in the same document

### voice-flow-dictation-host

- The dictation now has a place where it meets the machine. The audio arrives as raw PCM and the transcription adapter wraps it in a WAV container before the recognizer sees it, because the transcription service compares the declared audio type against the bytes it detects and refuses the transcription when they disagree
- The level of a frame is measured from the samples instead of being asked from the host, and the noise floor follows the quiet frames of the room, so a loud room does not make every frame look like speech
- The receipt is now an append-only log of events in the runtime data of the machine, beside the consent grants: a receipt is written one line at a time, so a proof is never half-written and an event is never rewritten
- Writing into another application is now a real paste: the text goes to the clipboard and the keystroke is delivered by the operating system (Windows, macOS and Linux), and when the foreground application refuses the keystroke the failure is honest — the text stays in the clipboard and the receipt says `copied` instead of `written`
- The doctor stopped guessing. It now reports the three consent capabilities one by one, the recognizer that was actually resolved and where that choice came from, the real readiness of the local recognizer (the binary and the model have to be on the disk, a configured path is not a recognizer), where the receipts live and how many exist, and whether this platform has a way to deliver the paste keystroke
- The doctor and the voice readiness read from one source of truth, so the two answers cannot drift apart
- The host binding decision is recorded in `docs/adr/0005-voice-dictation-host-binding.md`, with the options that were discarded and the questions that were answered before the implementation

### voice-flow-dictation-composition

- The dictation core now has real implementations for four of its six ports. Each port has an adapter over the service that already owns that capability: the transcription belongs to the canonical transcription service, the grants belong to the voice consent service, the scope belongs to the memory plane and the words of the project belong to the project configuration
- The dictation never reaches for a provider on its own: the legacy cascade is switched off, so the provider comes from the preference the operator chose. When nothing can listen, the failure names the model that is missing and the recipe of the owner of that preference, said once instead of twice
- The detected language now travels in the canonical transcription result, so a receipt can prove the language of the text that was written instead of only the language that was asked for
- The voice grants are now stored per capability: capturing the microphone, writing into another application and muting other applications are three separate permissions, and revoking one of them no longer takes the others with it. The grants survive the process in the runtime data of the machine, and the doctor reads and writes that same file, so the repair it reports is a repair that happened
- The project vocabulary lives in the voice section of the configuration the project already has (`voice.vocabulary`), instead of a new file of its own. It is bound to the scope of that project, so the words of one project never reach the transcription of another
- The voice surface became a session anchor: a dictation triggered while the operator is inside another application degrades to the active project of the profile instead of being rejected as an unknown surface
- The composition decision is recorded in `docs/adr/0004-voice-dictation-composition.md`, with the options that were discarded and the questions that were answered before the implementation

### voice-flow-dictation-core

- The voice dictation now has a domain core that speaks only through ports: audio, transcription, surface, target, consent and receipt. The host implements the ports; the core decides. It is testable without a microphone, without an operating system and without a network
- Consent is scoped instead of boolean: capturing the microphone locally, writing into another application and muting other applications are three separate grants, each one checked before the action it authorizes
- The capture ends on sustained silence, on an initial silence window or at a hard duration cap, and the reason it ended is recorded
- The project vocabulary reaches the recognizer through the `prompt` field the transcription contract already had, comes from the unified session anchor, and carries the project scope in the receipt so one project dictionary can never reach another project transcription
- Every dictation leaves a receipt proving the consent that was checked, the provider and model that listened, the detected language, the project scope, why the capture ended and where the text landed. Raw audio never reaches the receipt
- The local model is the default and the cloud is never reached on its own: when no provider can listen, the dictation fails with the configuration hint instead of silently escalating to a remote provider

### runtime-provider-selection-integrity

- The shared config proxy now writes through to the underlying configuration, so runtime provider/model mutations are no longer silently dropped and provider selection stops falling back to the wrong provider
- Provider catalog construction treats a provider without a configured conversational model as “no current model”, instead of failing every provider listing with a model-resolution error
- Provider control plane mutations and missing-model resolution are covered by tests: 41/41 green across provider config, model resolution, universal provider defaults, Experience Core, and provider control plane

### review-council-verification

- Conversational provider selection now honors the explicit operator pair (`ZAVORTH_LLM_PROVIDER` with `ZAVORTH_MODEL_ID`), falls back to the provider manifest default for the requested provider, and fails closed with `ProviderModelRequiredError` instead of returning the legacy `auto` sentinel — a Gemini request no longer resolves to a media model and burns the real model quota
- Universal provider construction now reads a missing configured model as “no default” through `findModelForProvider`, so provider bootstrap degrades to its own loud “has no default model” failure instead of surfacing a model-resolution error for unrelated providers
- The agent-callable `review_council` is exposed in every built-in profile manifest, so the council can run from natural language without being hidden by a profile allow-list; a test locks the exposure contract across the built-in profiles
- The Council E2E matrix is resumable and now persists each full response (including transport failure cause), closes its HTTP connection per prompt, and treats an engine `ok:false` response as a failure instead of a false-positive pass

### review-council-widget-report

- The `review_council` tool ends its output with the council control snapshot as a JSON block, so the widget path receives the full report losslessly instead of re-authoring it from the text summary
- The control snapshot carries the dismissals with their reasons next to the verdict, roster, findings, and challenges, completing the skill's output contract on the visual path
- The skill's Presentation section names the snapshot as the single source for the macro-template reports (`data-table` for findings and dismissals, `metric-card` for counters, `timeline-view` for fix rounds)

### review-council-registry

- The council roster is data, not code: reviewers are registry entries in `config/review-council.json` (product default) overridable and extendable in `.agents/review-council.json`, merged by id with workspace precedence — add, edit, reorder, or retire reviewers by editing the file or asking the assistant, which edits it through the governed self-modification path
- Registry entries declare id, name, objective (the lens prompt), kind, blind, and a free-text model preference; the planner compiles whatever the registry declares, so a new reviewer needs no engine change
- The engine no longer matches models at all: the assistant resolves each free-text preference into a concrete { providerId, modelId } and the engine reports the resolution source (llm-resolved, operator-pinned, default, unresolved); regex/id/substring matching was removed as fragile
- The directive reader only answers "was the council requested"; model and provider wording stays in the message for the assistant

### review-council

- Native skill `review-council`: multi-reviewer governed review with isolated specialist lenses (correctness, security, regression, policy), a blind robustness reviewer without intent briefing, cross-verification against real code, refutation round on disagreement, and an approval-gated fix loop bounded to five rounds
- Council engine rides on the governed review runtime: `ReviewCouncilPlanner` compiles five read-only reviewer roles and feeds them through the existing agent orchestrator, verifier, policy gate, and receipts; `ReviewCouncilModelPolicy` resolves one model per lens without ever forcing a provider; `ReviewCouncilReconciler` merges independent flags with raised confidence, queues refutation challenges with counter-evidence, keeps every dismissal with its reason, and returns approve/revise
- Finding dedupe is per reviewer: two reviewers flagging the same defect stay distinct so the reconciler can count the agreement instead of losing it
- Governed review requests accept an explicit agent plan, so councils and single reviewers share one pipeline
- Model preferences are human input: a hint is a model name with or without the provider, matched against ids and display names, or "auto" for automatic selection; automatic selection prefers reasoning-capable models and spreads lenses across distinct models when the catalog offers them
- The council is reachable everywhere: `zavorth review --council`, the `zavorth review-council` / `zavorth conselho` aliases, `--model <name>`, and natural language on any surface ("revise isso com o conselho usando opus") parsed by a pure bilingual directive reader
- `ZavorthAgentReviewService` runs the council end to end: five read-only reviewers (one blind), reconciliation, verdict, council panel in the text surface, and the council snapshot for `/control/reviews`; live review agents receive the council's resolved models
- Reviewers' indirect prompt: `ReviewCouncilResult` carries the underlying governed review so every existing surface works unchanged

### review-council-loop

- A bare model hint served by several providers (the same model on two routers) spreads the lenses across those providers in catalog order and reports the resolution; a qualified hint (`provider/model`) stays exact — no ambiguity is ever hidden
- The council carries a fix loop: `decideCouncilFixRound` requests approval-gated fixes while severity declines, stops when a round repeats prior critical findings (the fix missed the cause), stops at the five-round budget, and never applies fixes without operator approval; the round and the decision ride in the council result, the agent-review text surface, and the control snapshot
- Auto-learned skills stage in `skill-library/imported` with a contract-compliant manifest instead of landing in the curated native pack, closing the source of contract violations that the pack gate flagged; drafts keep their data under `data/runtime/auto-skill`

### council-worker-models

- Model hint matching is generic and regex-aware: every model and provider in the catalog is eligible, a qualified hint narrows to one provider, then exact id, exact display name, a regex the operator typed, and substring — always in that order, never a hardcoded list, and an invalid or unsafe regex degrades instead of throwing
- A bare hint served by several providers no longer rotates: the first catalog provider is used deterministically and the alternatives are reported with the exact qualified hint that would pick another
- Live review workers run with their own model: the council's per-reviewer resolution flows through the subagent invocation into `executeTeam`, which resolves a per-worker override keyed by worker id and hands each worker its provider and model at the central LLM runtime call; the worker result records the model that ran

### council-worker-identity

- Live subagent workers accept a declared identity: `dynamicRoles` spawns one worker per role (id, label, objective, governing preset profile), the worker prompt and result use that identity, and six-preset generation stays the generic fallback — plan and execution now say the same count
- The review council spawns one worker per registry reviewer with its own prompt and model, so a reviewer added to the registry becomes a real parallel worker with no runtime contract change

### council-surfaces

- The council is agent-callable: the `review_council` tool (registered in the coding tool runtime and the security manifest, plus a `review.council` capability action) accepts the assistant's resolved model references, confirms them against the catalog, degrades what it cannot confirm with a note, and returns the verdict, the reviewer roster with models, the reconciled findings, the queued challenges, and optionally the fix brief — so it works identically from CLI, TUI, chat, channels, and any future surface that speaks the tool protocol
- The council carries a structured fix brief (reviewer, file, line, severity, recommendation per surviving finding) so whoever applies fixes — operator or agent — knows exactly what to change
- Pull request review runs the council: the GitHub governed review accepts the council's agent plan, and the agent-review service reconciles the PR findings into a council verdict and control snapshot

### council-fix-loop

- The fix loop is closed: `runCouncilFixLoop` drives rounds — council, fix brief to the applier, approved patches through the governed executor, re-review with previous severities — stopping on approval, on severity that stops declining, on policy block, or when no patches are produced; `zavorth review --council --fix --approval=<id> --patch-file <patch>` runs it from the terminal
- Council request detection tolerates how people actually write: filler words ("revisão bem completa"), common misspellings ("revisção"), and open phrasings a non-technical operator uses ("antes de commitar quero uma revisão completa", "quero um time de revisores")
- The `review_council` tool description states when to use it (deep or second-opinion review before finishing, committing, or merging), so the assistant reaches for it from an open request instead of a keyword

### council-swarm-unification

- The council escalates through the central swarm scale plane instead of a parallel dispatch path: the plane accepts an explicit agent roster (`SwarmScaleAgentSpec`) with per-agent instruction, identity, and model, bypassing the planner, and it now passes `providerName`/`modelName` to the LLM runtime per agent — every swarm flow gains per-worker models, not just the council
- `ReviewActionExecutor` launches the council roster through the plane (read-only, approval-gated, per-reviewer model at the central LLM runtime) and keeps the governed subagent gateway as the fallback when no plane is wired; the agent-review service, tool, and CLI receive the plane through the composition root

### channel-delivery-completed

- The last meter of channel delivery is closed: the generated surface's degraded text form now rides the run's own reply — the path every channel already delivers — instead of an event nobody consumed. The bridge records each run's forms in a transcript and the executor appends them to the reply, so a channel that cannot paint the frame receives the answer, and an interactive surface mounts the frame on its own path carrying nothing extra
- Projection through the central projector registry is now degradation-safe: a projector that cannot shape a response falls back to the response's text blocks instead of failing the delivery
- End-to-end test: render event → decision → translation → record → run reply, plus the skipped path for surfaces that paint the frame themselves. Bateria: 151/151 in 22 suites

### channel-delivery-and-tool-teaching

- Generated surfaces now reach every channel: the render decision is translated into the response vocabulary channels already speak (text plus a receipt carrying the reason), the bridge skips surfaces that paint the frame themselves and never guesses an unknown channel, and the composition root delivers through the shared surface reply path — so a channel that cannot render receives the text form instead of nothing, and a future channel inherits it by registering a profile
- The surface the run executes on now travels with every painted chunk (executor stream state carries the channel and session into the painter), so the render mile decides per surface from real evidence instead of guessing
- Live rehearsal against the real provider (nvidia2) showed a model that could not discover mod authoring from the tool alone: the system_config description now teaches create_mod with hooks and rules and with prismTemplates, the change schema documents every declaration field (id rules, channels, field contract, bodyHtml, motion), and a test locks the teaching. The rehearsal also confirmed the loop's honesty (the model refuses to invent findings when the engine is absent) and that malformed tool calls and empty replies are handled by the existing repair and guard paths
- New tests: the channel translator (capability decision, text form with reason, markup degradation, preview versus final receipt) and the bridge (delivery, skips, unknown channel, failure isolation, bus attach/detach)

### generated-surface-painting

- The generated surface now reaches a screen: the render mile publishes renderable payloads carrying the session id, the chat stream bridge translates `agent.widget.render` into a `widget_render` event on the chat stream (previews and final, with motion, external scripts, and CSP), and the control chat surface mounts the frames
- New pure frame builder (`buildGeneratedWidgetFrame`) shared by engine and browser: a complete sandboxed document with the CSP meta, the widget content, the universal motion vocabulary rendered as CSS with policy variables and stagger, an always-on `prefers-reduced-motion` guard, https-only external scripts, and title escaping. Zero dependencies, so the same bytes are testable in node and painted in the browser
- `HtmlWidgetSandboxAdapter` finally implements the widget sandbox port (registered in the surface runtime composition), so the contract has a real implementation instead of zero
- The control chat renders generated surfaces: interactive surfaces mount a sandboxed iframe with the frame, and degraded surfaces show the text form with the reason. Streamed events merge without losing earlier channels, and the final payload reconciles the preview
- Repaired the relocated links on the render path: the effect rehearsal envelope (shared runtime), the sentinel harness consumers, the shared surface response senders, product observability, workflow run config, artifact tree, canvas preview, premium CLI panels, home and hatch projections, and the memory graph tools

### widget-render-mile-and-housekeeping

- New `WidgetStreamRenderService`: streamed widget chunks are assembled into a complete, renderable payload and announced as `agent.widget.render` (html, css, scripts, height, motion policy, CSP), with progressive previews published while the model writes and the tool's final emission authoritative. Channels that cannot render get the text form through the channel degradation engine, which the composition root now actually invokes. The service is wired beside the state bridge in the surface runtime composition and subscribes to the run event bus
- `zavorth_show_widget` marks its emission `progressive: false`, so the render mile can tell a live preview from the final payload
- Housekeeping: the duplicated prompt service and canvas preview server are now single-source with forwarder barrels at their old paths (the channel gateway registry already had one home); the prohibited wave/phase markers (P7.x) are swept from 17 test files, keeping their descriptive text
- Repaired more module-relocation chains on the render path (artifact tree, canvas bridge, premium CLI panels, home and hatch projections, memory graph tools, subagent factories, semantic card contract, action gateway, payment connectors, remote middleware relay, self-repair pipeline, command registry, workspace registry, workspace tools)

### progressive-widget-painting

- A generated surface now paints while the model is still writing it: the providers already stream tool-call fragments, and a new incremental parser (`ProgressiveToolCallParser`) reads the complete-so-far value of each top-level string field from the partial JSON, never throwing on a cut anywhere
- `ProgressiveWidgetPainter` turns those fragments into the canonical widget stream: the placeholder is announced as soon as the title is readable, then CSS, HTML, and script channels are emitted as they become readable, with a growth threshold so a burst of fragments is not a burst of events. Sessions are keyed per run and tool call, and painting never fails the stream
- The agent runtime wires it at the one seam that sees both the fragments and the run bus: on every `tool_call_delta` the executor feeds the painter, which announces and paints only registered paint tools; every other tool costs nothing
- The tool's own final emission stays authoritative and reconciles the preview. Providers without argument streaming keep today's behavior: the surface paints complete when the tool executes
- Repaired the module-relocation chains blocking the agent runtime, native tool loop, and CLI namespaces (effect governance, sentinel supervisor, command registry, persona roster, doctor and hatch commands, provider factory, satellite nodes, voice telemetry, provider proof and readiness stores, artifact tree renderers, canvas bridge, privacy path, skill source registry, and the native pack gate path)

### central-capability-motion

- Motion and interactive widgets no longer branch on channel names. The capability is declared centrally: a new `animated_entrance` affordance in the surface catalog, enabled by the rich-app preset, with `supportsAnimatedEntrance` and `resolveSurfaceAnimationCapability` answering from the profile registry (fail-closed when the surface is unknown)
- `PrismUIChannelDegradationService.supportsInteractive` now derives from central affordances instead of a name list: any surface, present or future, is answered by registering a profile, so a new channel opts in with data and no engine change
- `resolveMotionIntent` takes the capability answer instead of channel names, so the motion contract itself is name-free; the dynamic prompt teaches the motion vocabulary only on surfaces that declare it
- The review council skill now presents its report through the light visual path (macro-templates with the report data) as an offer, degrading to the same text sections on surfaces that cannot render
- Repaired the module-relocation import chains that blocked the prompt runtime and channel bridge (surface response renderers, interaction barrel, privacy forwarder removed in favor of the real path, provider runtime config port in two channel services)

### mod-authoring-and-motion

- New native skill `mod-authoring`: turns operator requests into governed mods and extensions of any kind (runtime hooks and rules, visual templates, MCP servers, plugins, tool and skill toggles) through the central self-config path, with an authoring checklist, refusal handling, and post-apply verification. Registered in the native pack (developer, ops, power-user presets; approval-required)
- New motion contract: a universal vocabulary of entrance tokens (reveal, reveal-stagger, grow, fade-up, slide-in, pulse) with house duration and easing policy, published as data. `resolveMotionIntent` never animates on channels that cannot paint nor for operators who prefer reduced motion, and degrades unknown tokens to no motion with a reason
- `zavorth_show_widget` accepts a `motion` token, announces the resolved intent as the first stream chunk, and stamps the token as a data attribute on the generated markup so any renderer honors it its own way
- Declarative templates accept a `motion` field; the dynamic prompt teaches the vocabulary as data instead of animation code
- Repaired the self-config, provider selection, effect policy, privacy forwarder, channel gateway, and plugin contract import chains left by the module relocation; the prompt runtime, native pack, and mods load again

### dynamic-prism-templates

- Mods can now declare visual templates as pure data (`prismTemplates` on the dynamic mod record): a declaration carries a field contract, a template body, and surface metadata, never executable code
- New declarative template pipeline: `PrismTemplateDeclarationContract` validates declarations at the boundary, `DeclarativePrismTemplateFactory` compiles them into live catalog templates (escaped `{{key}}` substitution, repeatable `{{#each}}` blocks, generated text degradation), and `PrismTemplateRegistrationService` reconciles the catalog against the central extension subsystem — registering under the `mod.<modId>.<templateId>` namespace, refusing invalid declarations with their reasons without blocking the mod, and removing templates when a mod is disabled, updated, or deleted
- The catalog gained `unregister` for namespace-protected dynamic templates (core ids are never removable), and the composition root syncs templates on boot and on every mod roster change (`mod:roster_changed` lifecycle event)
- `zavorth_show_widget` now accepts runtime-registered template ids and answers an unknown template with a structured `TEMPLATE_UNKNOWN` error listing the available templates instead of rendering nothing
- Repaired dangling imports left by the module relocation across the self-config, provider selection, channel gateway, introspection, and composition chains (mods, the council tool, and the prompt runtime could not load without them)

### generative-ui-honesty

- `zavorth_show_widget` no longer reports success when nothing reached the user: without a live surface it returns an explicit `NO_LIVE_SURFACE` degraded envelope with a recovery hint to answer in text, and the failure is recorded in the generative UI reliability ledger (new `no_live_surface` failure type)
- The dynamic system prompt now carries a deterministic generative widget affordance: interactive surfaces receive offer-first guidance (never force, prefer the light macro-template path, answer in text when the user asked for text), while surfaces that cannot render are told the visual path is unavailable so the agent never calls a renderer that cannot paint
- Removed external project citations from the widget streaming service and its tests; the canonical channel contract is described in its own terms
- Repaired two dangling imports left by the module relocation: the introspection digest service and the plugin catalog service

### council-closure

- Generative UI guidance now suggests instead of forces: the system prompt offers the `zavorth_show_widget` visual path to the user as a choice and prefers the light macro-template path (structured JSON report) over bespoke widget code, keeping prose as the default for simple answers
- Agent-loop integration proven end to end: the `review_council` tool is exposed in the coding tool registry and the bootstrap security manifest, the tool resolves the swarm plane from the runtime composition root by itself, and the automatic skill invocation selects and bridges the council skill from an operator request with a governed receipt
- Finished the PromoteSkillUseCase relocation: the module barrel points at its new home and its test imports the new path
- SecurityCatalogDeep now validates the decomposed security definitions (core, coding, ecosystem, surface suites) instead of the removed monolith



### skill-system

- Skill frontmatter names are human input, not slugs: `SkillNameNormalizer` derives the canonical slug (unicode-aware accent folding, separator collapsing, symbol/emoji removal, idempotent) and preserves the declared text as `displayName` — writing `name: Code Review` just works
- Replaced the reject-on-non-slug schema with normalize-then-validate: only structurally unusable names fail, with an explicit reason; aliases normalize to unique slugs
- Loaders and the skill catalog carry `displayName` and search matches declared names; pack matching reuses the canonical normalizer instead of a local duplicate
- Removed the legacy `SkillLoader` bridge class and its forwarders: the two universal-skill bridge scripts now construct `CanonicalSkillLoader`, closing the F4-3b unification invariant
- Removed 356 auto-generated `auto_*` skill folders from the curated native library (duplicate generated output of `AutoSkillGeneratorService`, zero unique content; the generator remains in code)

### skill-sources

- Unified the skill drawers into one connected system: one loader, one catalog, one behavior; drawers differ only by trust and precedence
- Source precedence is explicit and trust-ordered (trusted > review > blocked, declared order breaks ties); on a name collision the higher-precedence drawer wins, identical copies deduplicate silently, and a conflicting shadow is logged with both paths instead of silently overriding
- Removed the dead `nexus-core` source entry (empty drawer, blocked by the allowlist, zero contribution) and documented the unified model in `config/skill-sources.json`

### native-intelligence-pack

- Registered `review-council` in the native pack definitions and the developer preset; aligned 12 curated skill manifests with the pack contract (`requiresPolicyBroker`, `receiptsRequired`) and refreshed the pack test contract version

### learned-knowledge

- Learned Knowledge Plane flags, glossary, continuum inventory
- Conversation continuum capture on ConversationalAgent + AgentRun; tool `conversation_recall`
- CLI `zavorth knowledge status|recall|glossary|workflows`; health provider `conversation-continuum`
- Aliases `session_search` / `zavorth_session_search` retained; prefer `conversation_recall`
- Knowledge pillar — tool `knowledge_recall`, CLI `facts`/`consolidate` (preview-only), `/api/knowledge/*`, Control Knowledge card
- Health provider `knowledge-wiki`; promotion gate never silent-applies
- About you — `AboutYouService` snapshot, draft→approve store, CLI/API/Control, inject via `ZAVORTH_USER_MODEL=1`
- `LearnedKnowledgePlaneService` ranked pack + budgeted inject; CLI `knowledge pack`; API `/api/knowledge/pack`
- Learned Knowledge hub (4 cards) Control + Desktop; slash `/knowledge`; API `/api/knowledge/hub`; pt-BR i18n
- tenant path matrix, pillar forget, untrusted inject wrap, no-PII telemetry (`knowledge.*`)

### learning-loop

- Experience skill learning loop: multi-tool success → local skill drafts, reuse improves drafts, optional LLM procedure compact
- Feature flag `ZAVORTH_SKILL_LEARN_LOOP=0` disables drafts/nudges/inject without removing code
- CLI `zavorth learn` / `zavorth learning-loop`; chat `/learn`; smoke `npm run learning-loop:smoke`
- Isolated entry `src/services/experience-skill-learning/` for fast PR iteration
- learning-loop: i18n nudges (en/pt), reuse “N times” copy, rich status (promoted/top tools/last trigger), telemetry events, UI badge “N workflows learned”
- learning-loop: conservative defaults — no auto-install; `promote --dry-run` / `previewPromote` show destinations + SKILL.md preview without writing
- learning-loop: nudge cooldown on status (`ZAVORTH_SKILL_LEARN_NUDGE_COOLDOWN_MS`, default 15 min); home/status separates experience skill drafts (light plane) from preference/spine learning
- learning-loop: CLI/slash help + tips for forget, dry-run promote, and light-plane UX
- learning-loop: runtime recall — reuse score (`useCount`, `successCount`, `lastUsedAt`), score-sorted inject, full Procedure for similar goals
- learning-loop: promote writes `manifest.json` + optional `promoted-catalog.json` for SkillLoader discovery
- learning-loop: weekly metrics (draftsCreated / promotes / reuses) on status; `/learn run <id>` and CLI `run` surface governed procedure without tool execution
- learning-loop: cross-draft `search` (token FTS over title/tools/body) + light `buildUserLearningProfile` for agent inject

### model-runtime

- Canonical runtime unification: `CanonicalModelRuntime` contract; late-bound route resolution (provider/model/protocol/endpoint + `credentialRef`), single route receipt, failure taxonomy with actionable next steps
- Unified tool calling: capability policy (observed > catalog, confidence + TTL), validation boundary (declared names only, JSON repair, no fabrication), native/emulated identical normalized shape
- Official agent loop: per-round receipts + normalized `AgentTurnState` metrics; executor surfaces canonical route; `AgentLLMRuntime` is a facade (legacy cascade only via injected registries, usage-metriced)
- `RuntimeCompositionRoot`: one engine per process shared by CLI/desktop/dashboard/ACP/channels/bootstrap/services
- Gateway AI + external agents: `canonicalRoute` on certification, `TransportNegotiationPolicy` with visible `transportNotices` and canonical failure classification
- Resilience: bounded abort-aware backoff honoring Retry-After; per-provider circuit isolation; auth failures never hop providers
- Provider plugin seam (metadata + own client/protocol, capability declarations honored, credential refs only) — no new behavior env vars
- Diagnostics: `zavorth doctor model-runtime [--json]`, `ModelRuntimeDiagnosticsService` (route/capabilities/breakers/telemetry/per-surface metrics); docs: architecture + capabilities index + provider/troubleshooting runbooks + production checklist
- Native token streaming in the universal adapter (SSE for OpenAI-compatible, NDJSON for Ollama; reasoning deltas surfaced as stream metadata, visible failure on non-OK upstream) and canonical `responseFormat` enforcement via the structured-output boundary (JSON repair + schema validation, `malformed_response` on unrepairable output)
- Limitation close-out pass: live-canary `probe` capability evidence (resolver merges it over adapter/catalog guesses), bespoke non-HTTP transports routed canonically through the plugin seam (`protocol: bespoke`, URL-less route; Claude Agent SDK registered), `FallbackRouter` broken require fixed via static import, and E2E split into its own slow CI lane (`npm run test:ci:e2e`)
- Capability-plane integration pass: `execution.effort-route` now executes governed routes through `EffortRouteExecutorService` on `action.apply`; `SubagentDepthGate` is the single depth owner used by the subagent runtime; group channel turns carry participant attribution (`[Name]:` tags + roster metadata) through `CoreOrchestrator`; context-pressure telemetry recorded on every canonical runtime turn and surfaced in `zavorth doctor model-runtime`; revocable share links served by `GET /api/share/[token]`; wave-tagged `Onda4Tools` renamed to `CollaborationOpsTools` (English-first)

### Fixes

- Restored `isLatestSubagentReference` (stubbed to `false`, breaking the `latest`/`last` session shortcuts) and removed PT alias `ultimo` per language-agnostic doctrine
- Repaired systematically mojibake-corrupted `TelegramZavorthBridgeController` suite (committed `b`→`o` find-replace damage) and the `buildToolRegistry` import dropped by an orphan-cleanup commit
- `CompanionCore` mascot pose factory now rejects non-finite inputs (NaN leaked into renderer); stale suite re-targeted to the current animator API
- Telegram command bindings use a static import (runtime `await import` broke the CJS test lane); classification added for the new `cli.discover`/`cli.execute` node-host capabilities
- Stale expectations synced with intentional `c8030542b` dynamic-model behavior (Google GenAI model listing, Gemini TTS model id) and governed plugin unload confirmation; shared-state test pollution disabled via existing flags

## [2.0.0] - 2026-06-22

### Added — Agent Configuration (P0-P12)

- **Knowledge Injection** (`KNOWLEDGE.md` + `KnowledgeInjectionService`) — attach reference materials to agent context
- **Behavioral Rules** (`RULES.md` + `BehavioralRulesService`) — pattern-matched rules with severity levels (strict/prefer/suggest)
- **Tool Usage Policies** (`TOOL-POLICY.md` + `ToolPolicyService`) — fine-grained permissions (allow/ask/deny)
- **Domain Specialization** (`DOMAIN.md` + `DomainSpecializationService`) — 11 domains with intent-based resolution
- **Proactivity Policies** (`PROACTIVITY.md` + `ProactivityPolicyService`) — proactive behavior with quiet hours and severity
- **Error Handling Strategies** (`ERROR-HANDLING.md` + `ErrorHandlingService`) — per-category error recovery
- **Output Format Preferences** (`OUTPUT-FORMAT.md` + `OutputFormatService`) — response formatting per context
- **Workflow Templates** (`WORKFLOWS.md` + `WorkflowTemplateService`) — recurring task templates
- **Multi-Modal Preferences** (`MULTI-MODAL.md` + `MultiModalPreferencesService`) — modality usage preferences
- **Team Context** (`TEAM-CONTEXT.md` + `TeamContextService`) — team collaboration settings
- **Learning Style** (`LEARNING-STYLE.md` + `LearningStyleService`) — learning and explanation preferences
- **Time/Automation** (`TIME-AUTOMATION.md` + `TimeAutomationService`) — working hours and schedule

### Added — Setup Flow Improvements

- 4 new conditional setup questions (domain, learning-style, timezone, weekend-policy)
- Questions visibility-gated by experience profile (personal/creator see 8, developer sees 11, business/power see 12)
- CLI flags: `--domain`, `--learning-style`, `--timezone`, `--weekend-policy`

### Added — Trajectory Generation

- `ZavorthTrajectoryCaptureService` — real-time turn capture with tool stats and reasoning coverage
- `ZavorthBatchRunnerService` — parallel prompt processing with configurable concurrency
- Enhanced `ZavorthTrajectoryExportContract` with capture types
- CLI: `scripts/zavorth-trajectory.ts` with `--format`, `--batch`, `--stats`, `--export-path`
- Supports jsonl, sharegpt, alpaca formats with secret redaction

### Added — Skill Marketplace

- `ZavorthSkillMarketplaceService` — search, install, rate skills from `skill-library/native/`
- `config/marketplace-index.json` — 8 categories (dev, research, productivity, media, security, devops, communication, data)
- CLI: `scripts/zavorth-marketplace.ts` with list/search/install/info/rate/stats commands
- 6 tests passing

### Added — Brand

- Mascot the fox — visual identity, personality defined, brand guide created
- `docs/brand-guide.md` — visual identity, voice, colors, logo usage
- README rewritten with accessible language, comparison table, daily flow diagram

### Fixed

- PT→EN string assertions in 5 agent runtime tests (AgentRunServiceTrustSlider, AgentRunServiceUniversalIntentTrust, CoreMessageToolReconciliation, RunBudgetPolicy, ToolExposurePolicy)
- 10 pre-existing test failures (StateMachine, IntentRouter, GovernedReview, FabricCanary, SharedSurface x5, WebAppSurfaceRoute, SharedSurface.access)
- Race condition in `ZavorthBatchRunnerService` concurrent worker cursor
- Security: `persistToProjectDir` now requires approvalId
- Removed dead `escapeRegExp` functions from trajectory services

### Changed

- License: Proprietary → MIT
- Version: 1.1.0 → 2.0.0
- README: Technical manual → Accessible product page

## [1.1.0] - 2026-06-19

### Added

- Telegram controllers PT→EN migration with LLM intent classifier (Gemini)
- SQLCipher key rotation and unified coverage reports
