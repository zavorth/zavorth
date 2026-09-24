# Zavorth Architecture & Engineering Doctrine

This document establishes the permanent architectural principles, subsystem designs, and engineering invariants for the Zavorth Autonomous Agent Platform.

---

## 1. Core Philosophy & Invariants

1. **Clean-Code & Zero Dead Code**:
   - 100% English-First codebase (types, variables, functions, documentation, and commit messages).
   - Zero `any` policy with strict TypeScript interfaces and discriminated unions.
   - Zero silent catches: every exception is explicitly typed, contextualized, and logged via `logger.warn`/`logger.error`.
   - Zero dead code or orphaned test files in production paths.

2. **Provider-Agnostic Inversion of Control (SOLID)**:
   - Core agent runtimes and business logic are decoupled from any single proprietary LLM vendor.
   - All AI models interface through pluggable `ILlmProvider` adapters (Gemini, Anthropic, OpenAI, Ollama, Novita, Replicate).

3. **Local-First & Zero-Trust Governance**:
   - System prioritizes local execution and data privacy.
   - Every tool call and plugin execution is gated by the Cognitive Firewall and `AgentToolSecurityCatalog`.

---

## 2. Platform Subsystems

### 2.1 Provider-Agnostic AI Gateway & Model Routing
- **Location**: `src/adapters/llm/`, `src/runtime/agent/`
- **Capabilities**:
  - Dynamic model discovery with fallbacks and circuit breakers.
  - Granular cost estimation across input, output, and cache read/write tokens.
  - Multi-tier prompt compression and dense context encoding.

### 2.2 Agent Client Protocol (ACP) & Multi-Channel Gateway
- **Location**: `src/acp/`, `src/gateway/channels/`
- **Capabilities**:
  - Full JSON-RPC 2.0 implementation over STDIO and Server-Sent Events (SSE).
  - Universal session continuity across Telegram, Discord, Slack, Web Console, and Desktop interfaces.
  - Real-time token streaming and Just-in-Time (JIT) tool approval requests.

### 2.3 Persistent & Resilient Scheduler Engine
- **Location**: `src/scheduler/`, `src/tools/ZavorthSchedulerTool.ts`
- **Capabilities**:
  - Durable JSON/SQLite storage for jobs, runs, and delivery statuses.
  - Restart Catchup Recovery with *at-most-one* execution policy to prevent duplicate triggers after system sleep/reboot.
  - Deterministic SHA-256 Jitter Stagger to distribute top-of-hour CPU burst loads.
  - Isolated subagent execution lanes with timeout guards and OS power wake-locks.
  - Multi-channel completion and failure dispatch (Desktop, Webhook, Chat).

### 2.4 Formal Plugin SDK (Enterprise-Grade)
- **Location**: `src/plugin-sdk/`, `src/tools/ZavorthPluginSdkTool.ts`
- **Capabilities**:
  - Declarative manifests with SemVer validation and granular permission scopes (`filesystem.read/write`, `network.http`, `shell.exec`, etc.).
  - Zero-Trust permission sandbox preventing Server-Side Request Forgery (SSRF) and unauthorized access.
  - MCP-as-Plugin bridging: dynamically projects any Model Context Protocol server as a typed `ZavorthPlugin` with dynamic `BaseTool` instances.
  - Remote package installer with **Ed25519** cryptographic signature verification and SHA-256 package checksums.
  - Live Hot-Reload: file watchers with 150ms debouncing enabling code updates without restarting the agent process.

### 2.5 Subagents in Isolated Git Worktrees (Enterprise-Grade)
- **Location**: `src/agents/worktree/`, `src/tools/ZavorthWorktreeTool.ts`
- **Capabilities**:
  - Generates isolated working trees at `.zavorth/worktrees/<taskId>` bound to dedicated ephemeral branches (`agent/worktree-<id>`).
  - Guarantees zero pollution or merge conflicts on the developer's working tree.
  - Intent-to-add diff extraction (`git add -N .`) capturing new files in atomic change receipts.
  - Atomic isolated commits and clean workspace pruning.

### 2.6 Internationalization — Internal Plumbing (Strict)
- **Location**: `src/services/localization/`, `src/i18n/`, `scripts/i18n-{inventory,ratchet,check}.mjs`
- **Law** — i18n is invisible infrastructure, never a product claim or feature badge:
  1. **One registry**: only `localeContracts.ts` declares languages — canonical short BCP-47 tags plus an explicit `LOCALE_ALIASES` table for regional forms. Every surface imports the list; re-declaring it anywhere is forbidden.
  2. **One catalog**: only `src/services/localization/catalogs/` authors text. Surface files (e.g. `src/ai-gateway/i18n/messages/`) are regenerable artifacts of reviewed scripts — hand edits are forbidden.
  3. **Adapters only read**: each surface decides *how* to detect the locale (env vars, cookie/header, `navigator`), never *which* languages exist.
  4. **AI proposes, code validates**: machine translations pass structural validation (`isLocalizedMessageTree`) before use; any failure degrades to English — never broken output. Provider access flows through the injectable runtime bridge; machine caches under `~/.zavorth/locales/` stay unversioned.
  5. **No language claims**: Zavorth is a harness, not a model — README, badges, and public docs must not promise languages.
- **Curated-locale policy**: `en` and `pt` carry repository-curated catalogs under strict structural parity (`npm run i18n:check`); all other registry locales are best-effort (AI-generated on demand, partial coverage tolerated).
- **Enforcement**: `npm run i18n:ratchet` freezes every debt counter monotonically — a new parallel inventory, locale data file, or hardcoded locale tag fails CI. `npm run i18n:inventory` regenerates the audit from code.

---

## 3. End-to-End Testing & Verification Doctrine

- Every subsystem is verified via automated unit and E2E integration suites (`tests/e2e/`, `tests/scheduler/`, `tests/plugin-sdk/`, `tests/agents/worktree/`).
- The `MockChannelGateway` and `ZavorthE2EHarness` allow automated multi-turn conversation and tool execution testing without external API dependencies.
- Mandatory pre-completion gate: compilation (`npm run build:cli`) and test suites must pass with 100% success before any deployment or release.
