# Zavorth Architecture: Mobile Strategy (F22.8 / P2 Decision)

## 1. Executive Summary & Architectural Positioning

Zavorth's primary operational surfaces are currently the native desktop cockpit (Electron / Node.js) and headless server daemon environments. As part of Phase 22 evaluation, the architectural strategy for mobile devices has been formalized:

- **Classification**: **P2 (Deferred for Dedicated Mobile Wave)**.
- **Approach**: Pragmatic Progressive Web App (PWA) surface + Channel Mesh Gateway integration (Telegram, WhatsApp, Signal, Discord, Slack) rather than premature monolithic native iOS/Android client packages.

## 2. Decision Rationale

1. **Zero Redundant Business Logic ("Extend, Never Duplicate")**:
   - Building native Swift/Kotlin/React Native runtimes at this stage would introduce duplicated security bridges, state machines, and IPC mechanisms.
   - The central intelligence and execution engines must remain unified under the Zavorth runtime harness.

2. **Channel-Mesh Remote Cockpit**:
   - High-priority mobile workflows (operator notifications, emergency stops, interactive approval envelopes, status queries) are already delivered with sub-second latency through Zavorth's bi-directional channel mesh adapters (`TelegramChannelAdapter`, `WhatsAppChannelAdapter`, `SignalChannelAdapter`).

3. **Surface Agnostic Degradation**:
   - All interactive components (cards, stats, forms, charts, tables, sensitive inputs) defined in `SurfaceResponseContract` are architected to degrade cleanly to mobile viewports and natural language channel summaries without data loss.

## 3. Security & Governance Invariants on Mobile

Any future mobile surface (whether responsive PWA, companion app, or channel bridge) must strictly adhere to the following non-negotiable invariants:

1. **Cryptographic Identity & Receipts**:
   - Mobile actions must verify operator identity via `ActorRegistryService` and `ScopedCapabilityGrantService`.
   - All mutating operations generate immutable SHA-256 signed audit receipts.

2. **Sentinel Taint Lockout**:
   - If an agent session is flagged as `TAINTED` by `AgentContextTaintTracker`, remote mobile guest operations are strictly locked out (fail-closed).
   - Untaint actions require explicit human operator authentication with verified lease credentials.

3. **Vault Secret Protection**:
   - Plaintext credentials and tokens never transit over unencrypted mobile payloads.
   - Sensitive inputs are represented exclusively by `ExternalAgentSecretRef` synthetic tokens.

## 4. Roadmap to Dedicated Mobile Wave

When mobile priorities transition to P1, the implementation will build directly on:
- Fast lightweight PWA shell connecting to local or cloud-relayed WebSocket daemon.
- WebAuthn / Passkey biometrics integrated with the `UserCredentialVaultService`.
- Push notifications via authenticated WebPush channels.
