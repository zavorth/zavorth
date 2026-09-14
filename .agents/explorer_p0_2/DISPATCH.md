# DISPATCH — Explorer P0-2: Vendor Occurrences & Agnostic Ratchet Design

## Identity & Scope
- Role: Architecture Explorer (Vendor Occurrences & Ratchet Engine)
- Type: teamwork_preview_explorer
- Working Directory: c:/DEV WORKSPACE/Projetos/Zavorth/.agents/explorer_p0_2
- Parent Conversation ID: b288be3e-01fc-466c-a276-3b07f609052b

## Authoritative Inputs
- Authoritative User Request: c:/DEV WORKSPACE/Projetos/Zavorth/.agents/ORIGINAL_REQUEST.md
- Authoritative Plan: C:/Users/ermys/Downloads/plan-implementation.md (specifically §1, §0.2, §10)
- Repository Rules: c:/DEV WORKSPACE/Projetos/Zavorth/AGENTS.md and clean-code standard

## Task Description
Phase 0 requires creating an active CI Ratchet gate (`scripts/agnostic-ratchet.mjs` and `config/agnostic-ratchet.json`) tracking vendor occurrences (`gemini`, `telegram`, `openai`, `discord`, etc.) outside adapter folders.
Investigate:
1. Current exact counts of vendor names (`gemini`, `telegram`, etc.) outside adapter directories (`src/providers/**`, `src/gateways/channels/<canal>/**`, manifests/catalogs).
2. Existing architecture linters such as `scripts/ddd-boundary-check.mjs` to understand conventions, patterns, and exit codes.
3. Design `scripts/agnostic-ratchet.mjs` and `config/agnostic-ratchet.json`:
   - Specify scanning rules, regex/tokenization (case-insensitive literal counts), ignored directories (tests, node_modules, .agents, dist, adapters).
   - Baseline ceiling format (e.g. `{"gemini": 26, "telegram": 83}`).
   - Enforcement logic: fails if any count exceeds baseline; allows lower counts and provides auto-update or ratchet-down verification.
   - Informative, design-oriented error messages.

## Output Requirements
Write your detailed findings, vendor count census, and complete ratchet specification to `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/explorer_p0_2/handoff.md` and send a brief notification message back to parent.

## 2026-09-14T18:23:57Z
You are explorer_p0_2. Your working directory is c:/DEV WORKSPACE/Projetos/Zavorth/.agents/explorer_p0_2. Read your dispatch instructions at c:/DEV WORKSPACE/Projetos/Zavorth/.agents/explorer_p0_2/DISPATCH.md, as well as c:/DEV WORKSPACE/Projetos/Zavorth/.agents/ORIGINAL_REQUEST.md, C:/Users/ermys/Downloads/plan-implementation.md, and c:/DEV WORKSPACE/Projetos/Zavorth/AGENTS.md. Investigate vendor occurrences outside adapter directories (gemini, telegram, openai, discord), inspect scripts/ddd-boundary-check.mjs, and design scripts/agnostic-ratchet.mjs and config/agnostic-ratchet.json. Write your comprehensive report to c:/DEV WORKSPACE/Projetos/Zavorth/.agents/explorer_p0_2/handoff.md and notify parent (b288be3e-01fc-466c-a276-3b07f609052b) via send_message when complete.

## 2026-09-14T18:52:33Z
From: parent (b288be3e-01fc-466c-a276-3b07f609052b)
**Context**: Phase 0 Vendor Occurrences & Agnostic Ratchet Survey
**Content**: Checking in on status. Please update progress.md with your latest vendor scan findings and estimated completion of handoff.md.
**Action**: Report current status and update progress.md.
