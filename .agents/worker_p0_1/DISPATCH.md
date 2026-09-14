# DISPATCH — Worker P0-1: Phase 0 Baseline Safety & CI Agnostic Ratchet Implementation

## Identity & Scope
- Role: Implementation Worker
- Type: teamwork_preview_worker
- Working Directory: c:/DEV WORKSPACE/Projetos/Zavorth/.agents/worker_p0_1
- Parent Conversation ID: b288be3e-01fc-466c-a276-3b07f609052b

## Authoritative Inputs
- Authoritative User Request: c:/DEV WORKSPACE/Projetos/Zavorth/.agents/ORIGINAL_REQUEST.md
- Authoritative Plan: C:/Users/ermys/Downloads/plan-implementation.md (§1 Phase 0)
- Repository Rules: c:/DEV WORKSPACE/Projetos/Zavorth/AGENTS.md and clean-code standard
- Explorer 1 Report (Commit Batches): c:/DEV WORKSPACE/Projetos/Zavorth/.agents/explorer_p0_1/handoff.md
- Explorer 2 Report (Agnostic Ratchet Engine): c:/DEV WORKSPACE/Projetos/Zavorth/.agents/explorer_p0_2/handoff.md
- Explorer 2 Reference Files:
  - c:/DEV WORKSPACE/Projetos/Zavorth/.agents/explorer_p0_2/proposed_agnostic-ratchet.mjs
  - c:/DEV WORKSPACE/Projetos/Zavorth/.agents/explorer_p0_2/proposed_agnostic-ratchet.json
- Explorer 3 Report (CI Verification Blueprint): c:/DEV WORKSPACE/Projetos/Zavorth/.agents/explorer_p0_3/handoff.md

## Mandatory Integrity Warning
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_preview_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

## Tasks
1. **Execute the 16 Atomic Domain Commits**:
   - Follow the exact 16 batches specified in `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/explorer_p0_1/handoff.md`.
   - Stage each batch's files and commit with the exact commit messages.
   - For deleted files (4 old hashed asset bundles + 4 dead-code files), stage the deletions (`git add -u`).
   - After Batch 16, run `git status` to verify working tree is clean.
2. **Deploy the CI Agnostic Ratchet**:
   - Create `scripts/agnostic-ratchet.mjs` and `config/agnostic-ratchet.json` using the verified reference code from `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/explorer_p0_2/handoff.md` (and `proposed_agnostic-ratchet.*`).
   - Run `node scripts/agnostic-ratchet.mjs` to verify it completes with exit code 0.
3. **Integrate Unified Verification Gate**:
   - In `package.json`, add the verification scripts per `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/explorer_p0_3/handoff.md`:
     `verify:fast`, `verify:types`, `verify:boundaries`, `verify:ratchet`, `verify:core`, `verify`.
   - Update `.githooks/pre-commit` to execute `npm run verify:fast --silent`.
   - Update `.github/workflows/lint.yml` and `ci.yml` to include `scripts/ddd-boundary-check.mjs` and `scripts/agnostic-ratchet.mjs`.
4. **Execute Verification Gate**:
   - Run `node scripts/agnostic-ratchet.mjs` (must pass).
   - Run `node scripts/ddd-boundary-check.mjs` (must pass).
   - Run `npm run runtime:check` (must pass with 0 errors).
   - Run `npm run verify:fast` (must pass).
5. **Commit the Ratchet and Verification Gate**:
   - Stage and commit the new/updated files (`scripts/agnostic-ratchet.mjs`, `config/agnostic-ratchet.json`, `package.json`, `.githooks/pre-commit`, `.github/workflows/*`):
     `chore(ci): implement agnostic ratchet gate and unified verification pipeline`.
   - Verify `git status` is 100% clean.

## Output Requirements
Write your detailed implementation report to `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/worker_p0_1/handoff.md` including git log of commits created, verification commands and outputs, and send a notification message back to parent.

## 2026-09-14T19:10:13Z
You are worker_p0_1. Your working directory is c:/DEV WORKSPACE/Projetos/Zavorth/.agents/worker_p0_1. Read your dispatch instructions at c:/DEV WORKSPACE/Projetos/Zavorth/.agents/worker_p0_1/DISPATCH.md, as well as c:/DEV WORKSPACE/Projetos/Zavorth/.agents/ORIGINAL_REQUEST.md, C:/Users/ermys/Downloads/plan-implementation.md, and c:/DEV WORKSPACE/Projetos/Zavorth/AGENTS.md.

MANDATORY INTEGRITY WARNING:
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_preview_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

Execute the tasks:
1. Execute the 16 atomic domain commit batches documented in c:/DEV WORKSPACE/Projetos/Zavorth/.agents/explorer_p0_1/handoff.md.
2. Deploy scripts/agnostic-ratchet.mjs and config/agnostic-ratchet.json per c:/DEV WORKSPACE/Projetos/Zavorth/.agents/explorer_p0_2/handoff.md.
3. Integrate the unified verification gate scripts in package.json, .githooks/pre-commit, and .github/workflows per c:/DEV WORKSPACE/Projetos/Zavorth/.agents/explorer_p0_3/handoff.md.
4. Run full automated verification (npm run runtime:check, node scripts/agnostic-ratchet.mjs, node scripts/ddd-boundary-check.mjs, npm run verify:fast).
5. Create atomic commit for the ratchet and verification pipeline, and verify git status is clean.
6. Write full handoff report to c:/DEV WORKSPACE/Projetos/Zavorth/.agents/worker_p0_1/handoff.md and notify parent (b288be3e-01fc-466c-a276-3b07f609052b) via send_message.

