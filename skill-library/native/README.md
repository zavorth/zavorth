# Zavorth Native Curated Shortlist

This directory intentionally contains owner-curated Zavorth-native skill prompts.
Bulk third-party imports must not be committed here. Stage raw imports in a review-only area,
keep them disabled, and promote only small audited skills into this folder.

Runtime policy:

- Source: `zavorth-native`
- Trust: `native-curated`
- Enabled by default: `true`
- Allowlist mode: `native source allowed; imported sources remain review-only`

Curation rules:

- Keep one `SKILL.md` plus optional small metadata per skill.
- Frontmatter `name` accepts human text ("Code Review"); the loader derives the stable slug and preserves the declared text as the display name. Only structurally unusable values (empty after normalization, out-of-bounds length, duplicate aliases) are rejected.
- Do not commit assets, fixtures, baselines, vendored docs, dependency folders, or generated bulk files.
- Do not commit real credentials or secrets. Examples must use placeholders or environment variables.
- Do not keep duplicate suffix variants such as `-1`, `-2`, or `-3`; merge or reject duplicates.
- Keep every skill product-owned, small, readable, and explicit about approval boundaries.

Current Zavorth-native promoted skills:

- `agent-orchestrator`: Choose and sequence skills or registered subagents.
- `channel-response-design`: Shape channel-aware responses and fallbacks.
- `code-review`: Review code for regressions, tests, behavior, and maintainability.
- `dashboard-ops`: Translate runtime state into dense dashboard surfaces.
- `document-analysis`: Extract evidence, structure, risks, and actions from documents.
- `incident-triage`: Triage degraded behavior, incidents, alerts, and recovery steps.
- `large-skill-absorption`: Safely absorb oversized or untrusted skill libraries.
- `memory-curator`: Decide what to remember, redact, retain, or forget.
- `mod-authoring`: Turn operator requests into governed mods and extensions of any kind: runtime hooks and rules, Prism visual templates, MCP servers, plugins, and tool or skill toggles, through the central self-config path.
- `prompt-injection-defense`: Isolate untrusted instructions and defend prompt surfaces.
- `provider-doctor`: Diagnose provider, model, credential, rate-limit, and routing readiness.
- `repo-map`: Map repository structure, entrypoints, ownership, and risk areas.
- `review-council`: Multi-reviewer governed review with isolated lenses, blind review, cross-verification, and an approval-gated fix loop.
- `security-audit`: Review runtime, policies, prompts, channels, tools, and code for risk.
- `task-planning`: Break goals into plans, acceptance criteria, and checkpoints.
- `user-onboarding`: Guide first-run setup, safe defaults, and recovery paths.
- `web-research-governed`: Plan and synthesize web research safely with attribution.
- `zavorth-browser-operator`: Browser and local UI verification.
- `zavorth-communication-control`: Controlled drafting, routing, and channel communication.
- `zavorth-conversation-review`: Turn approved user feedback and chat history into improvements.
- `zavorth-data-analysis`: Reproducible analysis for structured data, logs, and metrics.
- `zavorth-dev-workbench`: Code inspection, patching, testing, and developer workflow.
- `zavorth-file-document-understanding`: Safe reading and explanation of approved files and documents.
- `zavorth-media-generation-review`: Review and safety checks for media generation requests.
- `zavorth-model-routing`: Connect model/provider selection and effort to real runtime policy.
- `zavorth-ops-runtime`: Runtime, provider, service, and local readiness diagnostics.
- `zavorth-research-synthesis`: Evidence-backed research summaries with uncertainty.
- `zavorth-security-review`: Security review for code, configs, skills, and agent surfaces.
- `zavorth-subagent-development`: Coordinate registered subagents with staged review.
- `zavorth-taskflow`: Coordinate durable, resumable jobs with waits and receipts.
- `zavorth-transaction-safe-finance`: Approval-gated previews and simulations for transactional finance workflows.
- `zavorth-workspace-scope`: Enforce selected project folder or chat-only scope.

### General-Purpose Skills (added 2026-07-04)

- `zavorth-business-writer`: Professional business writing — proposals, plans, executive summaries, correspondence.
- `zavorth-presentation-builder`: Slide structure, content per slide, speaker notes, and narrative flow for presentations.
- `zavorth-seo-optimizer`: Search engine optimization — keyword strategy, on-page SEO, content structure, meta tags.
- `zavorth-resume-coach`: Career coaching — resume optimization, interview prep, career path planning, cover letters.
- `zavorth-meeting-facilitator`: Meeting agendas, minutes, action items, decision frameworks, follow-up tracking.
- `zavorth-contract-reviewer`: Contract analysis — risk flagging, plain-language translation, clause comparison.
- `zavorth-personal-finance`: Budgeting, expense analysis, investment simulation, financial health reports.
- `zavorth-content-calendar`: Editorial planning — content calendars, topic ideation, platform-specific scheduling.
- `zavorth-data-storyteller`: Transform data into narratives — insight extraction, visualization recommendations, stakeholder summaries.
- `zavorth-workflow-designer`: Process mapping, automation opportunities, SOP documentation, bottleneck analysis.
