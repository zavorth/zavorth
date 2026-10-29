# Zavorth Test Infrastructure Specification (TEST_INFRA.md)
**Architecture**: Dual-Track Opaque-Box E2E Testing Framework  
**Scope**: 4 Architectural Evolutions (Channel Folders, Vendor Cache, Bidirectional Bridge, Right Rail Preview)  
**Standard**: DDD, Clean Code, Agnostic Architecture, Zero 'any', Fail-Closed Verification  

---

## 1. Executive Summary & Dual-Track Philosophy

In high-velocity software engineering, architectural regressions occur when tests are tightly coupled to internal implementation details (white-box overfitting) or when testing is deferred until the end of implementation. 

Zavorth implements the **Project Pattern Dual-Track Methodology**:
1. **Track 1 (Domain & Component Implementation)**: Engineers build and refine modules, domain services, store models, and desktop presentation components according to interface contracts.
2. **Track 2 (Opaque-Box End-to-End Testing)**: The test engineering suite treats the system as an opaque box, exercising public surface contracts, boundary validations, cryptographic integrity gates, event dispatching protocols, and user-observable workflows.

This decoupling guarantees:
- **Contract Fidelity**: Tests validate external promises (`ChannelPluginManifest`, `IVendorAssetRepository`, `PRISM_CHANNELS`, `RightRailTabId`) without polluting domain logic.
- **Heart-Swap Agnosticism**: Internal implementations can be refactored or replaced without breaking the validation harness.
- **Anti-Cheat Verification**: Real cryptographic hashing (SHA-256), actual schema parsing (Zod), genuine postMessage event loops, and full state lifecycle assertions prevent facade or hardcoded testing.

---

## 2. The 4-Tier Test Architecture

The E2E test suite is organized into 4 distinct tiers, providing progressive confidence from component surface contracts to end-to-end user journeys:

```
+-----------------------------------------------------------------+
|             Tier 4: Real-World Application Workloads            |
|       (5+ End-to-End Multimodal Scenarios & User Journeys)      |
+-----------------------------------------------------------------+
|            Tier 3: Cross-Feature Interactions (4+ Tests)        |
|    (Channel -> Tool -> Vendor Cache -> Bridge -> Right Rail)    |
+-----------------------------------------------------------------+
|         Tier 2: Boundary & Corner Cases (20+ Tests)             |
|   (Malformations, Tampering, Injections, Timeouts, Desync)      |
+-----------------------------------------------------------------+
|              Tier 1: Feature Coverage (20+ Tests)               |
|      (Contract compliance across all 4 evolutions: >=5 each)    |
+-----------------------------------------------------------------+
```

### 2.1 Tier 1: Feature Coverage (>=20 Tests, >=5 per Evolution)
Validates that every evolution fulfills its positive functional specification:
- **Evolution 1 (Channel as a Folder Plugin System)**:
  - Manifest schema validation (Zod schema enforcement, lowercase slug ID, capability boolean flags).
  - Open union `PlatformKey` enabling dynamic channel IDs alongside built-in platforms.
  - Automatic feature profile derivation (`ChannelFeatureProfile`) from declared plugin capabilities.
  - Automatic surface profile registration (`ChannelPluginSurfaceDeclaration` -> `RegisterSurfaceProfileInput`).
  - Dual-directory scanning backward compatibility preserving all 33 legacy channel adapters.
- **Evolution 2 (Local Vendor Asset Cache)**:
  - Structured storage layout under `.zavorth/vendor/` across standard packages (Chart.js, Leaflet, Mermaid, Marked, Prism, KaTeX, Tailwind).
  - Cryptographic SHA-256 integrity verification against `manifest.json`.
  - Zero-CDN multi-context resolution (Node/Express HTTP `/api/vendor/`, Electron `zavorth-vendor://`, and inline script injection).
  - Visualization engine rendering in templates (`ChartViewTemplate`, `MapViewTemplate`).
  - Safe seeding mechanism from package assets into runtime storage.
- **Evolution 3 (Universal Bidirectional Bridge)**:
  - Canonical `PRISM_CHANNELS` protocol constants (`zavorth:prism:state-sync`, `state-update`, `intent`, `event`, `resize`, `theme`).
  - Upward state synchronization (`state-sync`) from guest iframe to host state store.
  - Downward state broadcast (`state-update`) from host to guest iframe listeners.
  - Off-screen hidden intent submission (`displayKind: 'hidden'`) avoiding chat transcript clutter.
  - Declarative macro-template expansion (`quiz`, `simulator`, `slider`, `interactive-form`).
- **Evolution 4 (Native Right Rail Preview Artifacts)**:
  - Chat-first progressive disclosure in `preview-artifact.tsx`.
  - Desktop theme prelude injection (`--ui-bg-editor`, `--ui-text-primary`) eliminating white flash / cyborg UX.
  - Right rail widget routing in `preview-pane.tsx` (`target.kind === 'widget'` routed to `DesktopPrismWidgetHost`).
  - Version stepper navigation and source vs rendered mode toggle.
  - Native icon purity (`@/lib/icons`) eliminating dual-React collisions.

### 2.2 Tier 2: Boundary & Corner Cases (>=20 Tests, >=5 per Evolution)
Pushes each evolution to fail-closed extremes and edge conditions:
- **Evolution 1 Boundaries**:
  - Malformed manifest rejection (uppercase slug, missing manifestVersion, non-boolean capabilities).
  - Credential environment reference injection (forbidding plaintext secret values).
  - Excessive message limits and boundary values (zero, negative, non-integer, overflow).
  - Unknown readiness levels and unauthorized capability escalations.
  - Catalog JSON corruption recovery and syntax resilience.
- **Evolution 2 Boundaries**:
  - Tampered asset detection (byte mutation resulting in SHA-256 mismatch and fail-closed load abortion).
  - Missing or empty asset handling without server crash or unhandled promise rejection.
  - Malicious path traversal attempts (`../../etc/passwd` or `..\\windows\\win.ini`) blocked at resolution.
  - Corrupted vendor `manifest.json` handling with graceful fallback to bundled defaults.
  - Concurrency stress: simultaneous asset reads and verification under high load.
- **Evolution 3 Boundaries**:
  - Malformed bridge message payloads (missing tokens, non-object patches, unexpected channel types).
  - Excessive intent prompt truncation and sanitization (enforcing 500-character limits).
  - Rapid state thrashing / race conditions (out-of-order patches and debounced updates).
  - Guest sandbox iframe failure or silent timeout recovery.
  - XSS injection prevention in widget HTML/script generation.
- **Evolution 4 Boundaries**:
  - Empty or invalid artifact target resolution with clean empty-state rendering.
  - CSS theme token missing/incomplete injection (safe dark/light default fallback).
  - Deeply nested or corrupt SVG sanitized through DOMPurify profile.
  - Out-of-bounds version stepper clamping (version < 1 or version > latest).
  - Simultaneous multi-tab switching in Right Rail (`artifact:` -> `widget:` -> `file:`).

### 2.3 Tier 3: Cross-Feature Interactions (>=4 Tests)
Validates compound workflows spanning multiple evolutions:
1. **Channel -> Bridge -> Artifact Flow**: A custom channel plugin receives a user command, dispatches an interactive widget through the universal bridge, and renders state in the Right Rail preview.
2. **Offline Visualizer -> Bridge State Sync**: A widget backed by local vendor assets (Chart.js) receives downward state updates via `zavorth:prism:state-update` and re-renders offline without external network calls.
3. **Hidden Intent -> Multi-Version Artifact**: An interactive slider widget submits a hidden intent (`displayKind: 'hidden'`) causing the agent to emit a revised artifact version displayed in the Right Rail with version stepper increments.
4. **Resilience & Tamper Isolation**: A tampered vendor asset fails gracefully while the channel and bridge runtime maintain uninterrupted chat interaction.

### 2.4 Tier 4: Real-World Application Workloads (>=5 End-to-End Scenarios)
Simulates end-to-end real-world user operations:
1. **Scenario 1 - Custom FinTech Channel & Live Portfolio Simulator**:
   Auto-discovering a custom channel plugin, launching an interactive investment simulator widget, synchronizing risk slider states, and rendering a portfolio breakdown chart via offline Chart.js.
2. **Scenario 2 - Field Operations Offline Geospatial Tracker**:
   Field agent operating with zero Internet access; loads local Leaflet JS from `.zavorth/vendor/` with SHA-256 verification, pins waypoints, and dispatches field telemetry via hidden intents.
3. **Scenario 3 - Educational Interactive Quiz & Self-Grading Pipeline**:
   Educator agent deploys a multi-step quiz macro-template; student selects answers in the right rail, state patches synchronize upward, and completion triggers a badge artifact with source/rendered view modes.
4. **Scenario 4 - Algorithmic Parameter Optimization (Slider -> Model -> Chart)**:
   Data science workload where parameter tuning sliders broadcast continuous state updates downward, triggering generative UI recalculation and theme-consistent rendering.
5. **Scenario 5 - High-Concurrency Multi-Channel Governance & Audit**:
   Simultaneous inputs from Telegram, Slack, and dynamic custom channel plugins; routing widgets to active sessions with proper isolation, secret protection, and zero memory leaks.

---

## 3. Directory Layout & Artifact Mapping

```
c:\DEV WORKSPACE\Projetos\Zavorth\
├── TEST_INFRA.md                          <-- This architecture specification
├── TEST_READY.md                          <-- Publication signal for operational readiness
└── tests/
    └── e2e/
        ├── harness/
        │   ├── MockChannelGateway.ts      <-- Multi-channel gateway simulator
        │   ├── ZavorthE2EHarness.ts       <-- Base E2E runtime harness
        │   └── EvolutionsE2EHarness.ts    <-- Specialized 4-evolutions test harness
        └── evolutions/
            ├── tier1-channel-folder-plugins.e2e.test.ts
            ├── tier1-vendor-asset-cache.e2e.test.ts
            ├── tier1-bidirectional-state-bridge.e2e.test.ts
            ├── tier1-right-rail-artifacts.e2e.test.ts
            ├── tier2-channel-boundary-corner-cases.e2e.test.ts
            ├── tier2-vendor-cache-boundary-corner-cases.e2e.test.ts
            ├── tier2-bridge-boundary-corner-cases.e2e.test.ts
            ├── tier2-right-rail-boundary-corner-cases.e2e.test.ts
            ├── tier3-cross-feature-interactions.e2e.test.ts
            ├── tier4-real-world-workloads.e2e.test.ts
            └── runner.mjs                 <-- Standalone dedicated E2E test runner script
```

---

## 4. Execution Commands

### 4.1 Jest Standard Suite
Run all evolution E2E suites:
```bash
node --experimental-vm-modules node_modules/jest/bin/jest.js tests/e2e/evolutions/ --runInBand
```

Run specific tiers:
```bash
node --experimental-vm-modules node_modules/jest/bin/jest.js tests/e2e/evolutions/tier1-*.test.ts --runInBand
node --experimental-vm-modules node_modules/jest/bin/jest.js tests/e2e/evolutions/tier2-*.test.ts --runInBand
node --experimental-vm-modules node_modules/jest/bin/jest.js tests/e2e/evolutions/tier3-*.test.ts --runInBand
node --experimental-vm-modules node_modules/jest/bin/jest.js tests/e2e/evolutions/tier4-*.test.ts --runInBand
```

### 4.2 Standalone E2E Runner Script
Run via Node ESM runner:
```bash
node tests/e2e/evolutions/runner.mjs
```

---

## 5. Verification Gate & Quality Invariants

Every test in this suite adheres to the following quality invariants:
1. **Zero Fake Passes**: Every assertion checks genuine output, computation, or state mutation.
2. **Zero `any`**: TypeScript strict typing across all harness utilities and test suites.
3. **Real Cryptography**: SHA-256 hashes are computed using `node:crypto` against actual byte payloads.
4. **Deterministic Teardown**: All temporary files and sandboxes are cleaned up in `afterEach` / `afterAll`.
5. **Agnostic & Decoupled**: Interfaces and protocols are verified without binding to proprietary third parties.
