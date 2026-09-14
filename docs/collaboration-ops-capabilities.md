# Collaboration & Operations Capabilities: Multi-Participant Identity, Revocable Sharing, Transcripts, Safe Upgrades & Context Diagnostics

## 1. Overview & Architectural Doctrine

This capability set closes the remaining gaps identified in the Zavorth Evolution Plan (**G4, G5, G6, G7, G8, G10**). Every capability follows Zavorth core architectural doctrine:
1. **Universal One-Path Execution**: Capabilities are accessible across all surfaces (Telegram, Discord, Slack, WhatsApp, Web Control, Desktop, CLI, and Voice) through centralized services.
2. **Strict Secrecy & Auditability**: Non-secret audit receipts are generated for security-critical actions (share links, upgrades, credentials).
3. **Local-First & Resilient**: Functions locally with zero vendor lock-in.

---

## 2. Multi-Participant Identity Subsystem (`src/channels/identity/`)

### Objective (Gap G4)
In shared multi-user channels (Telegram groups, Discord servers, Slack channels, WhatsApp threads), the agent must distinguish individual participants, maintain per-participant preferences ("About each of us"), and attribute conversational turns without context cross-contamination.

### `ParticipantIdentityService`
- **Participant Profiles**: Automatically registers or updates participant records (`id`, `platform`, `chatId`, `userId`, `displayName`, `role`, `turnCount`, `firstSeenAt`, `lastSeenAt`).
- **Turn Attribution**: `CoreOrchestrator` attributes every natural channel turn through the service; group text reaches the agent with explicit speaker tags (`[Alice]: ...`, `[Bob]: ...`) while direct messages stay verbatim. Sender display names arrive on `IMessageContext.senderDisplayName` (Telegram/Discord inbound).
- **Roster Overview**: `formatGroupRoster` output is attached to the agent run as `metadata.participantRoster` for prompt grounding.

---

## 3. Revocable Share Links Gateway (`src/services/sharing/`)

### Objective (Gap G5)
Provides controlled external sharing of session summaries, transcripts, and artifacts via time-limited, cryptographically secure tokens.

### `ShareLinkGatewayService`
- **Opaque Tokens**: Generates non-guessable `zshare_${base64url}` access tokens.
- **Public Read Serving**: `GET /api/share/[token]` serves the shared payload read-only (200 valid, 404 unknown, 410 revoked/expired) without management auth; the token itself is the capability.
- **Configurable TTL**: Supports time-to-live expirations (e.g. 1h, 24h, 7d) or indefinite shares.
- **Instant Revocation**: Immediate operator revocation (`revoke(shareId)`).
- **Audit Receipts**: Emits structured receipts in `.zavorth/receipts/share-receipts.json`.

---

## 4. Historical Transcript Library (`src/services/transcripts/`)

### Objective (Gap G6)
Enables persistent cataloging, full-text searching, and exporting of conversational sessions across all surfaces.

### `TranscriptLibraryService`
- **Turn Logging**: Chronological message logs with participant attribution and role tags.
- **Search Engine**: Full-text keyword matching across titles, participant names, and message bodies.
- **Multi-Format Export**: Clean rendering to Markdown, JSON, or Plaintext.

---

## 5. Safe System Upgrade Engine (`src/services/maintenance/`)

### Objective (Gap G7)
Executes governed system updates with automated pre-flight rehearsals, atomic snapshots, and surgical rollbacks.

### `SafeUpgradeService`
- **Rehearsal Phase**: Checks environment prerequisites, git status, and dependencies.
- **Atomic Snapshot**: Copies critical state files to `.zavorth/snapshots/` before modifications.
- **Health Verification Probes**: Executes post-upgrade health checks.
- **Surgical Rollback**: If health checks fail or an exception occurs, automatically restores previous state from snapshot.

---

## 6. Smart Onboarding Environment Discovery (`src/services/onboarding/`)

### Objective (Gap G8)
Proactively inspects the host system on first run to detect installed runtimes and existing provider credentials.

### `EnvironmentDiscoveryService`
- **Provider Probes**: Checks environment variables for Claude, OpenAI, Gemini, DeepSeek, Groq, Mistral.
- **Local Model Probes**: Probes Ollama daemon at `http://127.0.0.1:11434`.
- **Channel Probes**: Detects configured bots for Telegram, Discord, Slack, WhatsApp.
- **Readiness Scoring**: Generates an overall readiness score (0–100) and actionable recommendations.

---

## 7. Context Pressure Telemetry (`src/services/diagnostics/`)

### Objective (Gap G10)
Monitors context window utilization and token consumption across session turns to prevent context exhaustion.

### `ContextPressureTelemetryService`
- **Canonical Hook**: `LlmRuntimeService` records every canonical chat/stream turn (session id + token usage + route context window) and attaches the snapshot to the response as `metadata.contextPressure`, so all surfaces sharing the runtime see it.
- **Utilization Score**: Ratio of current tokens to model capacity.
- **Pressure Tiers**:
  - `nominal`: < 50%
  - `moderate`: 50% – 75%
  - `high`: 75% – 90% (compaction recommended)
  - `critical`: > 90% (immediate compaction required)
- **Token Analytics**: Tracks cumulative prompt and completion tokens.
