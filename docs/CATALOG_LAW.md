# Zavorth Catalog Law (The Pantheon Federation)

This document establishes the permanent architectural laws, cryptographic invariants, and operational principles governing capabilities, skills, extensions, and intent synthesis within the Zavorth sovereign ecosystem.

---

## 1. The Four Immutable Reframes

### Law 1: The Catalog is a Protocol, Not a Store (Protocolo Pantheon)
- **Decentralized & Content-Addressed:** No single authoritarian server or corporate marketplace owns or censors the capability ecosystem. Capabilities are addressed strictly by their cryptographic content digest (`sha256`), eliminating single points of failure.
- **Web-of-Trust Attestation:** Trust is not a boolean corporate badge. It is transitive, evaluated across cryptographic attestations (`crypto.verify` / Ed25519 PEM and HMAC-SHA256) signed by independent peers, organizations, or developers.
- **Multi-Source Discovery:** The federation discovers capabilities from four primary source kinds:
  1. `bundled`: First-party capabilities packaged with the sovereign core.
  2. `local_store`: User-curated capabilities stored in `.zavorth/capabilities` and `.zavorth/capabilities/private`.
  3. `lan_peer`: Capabilities discovered across trusted local area networks.
  4. `public_federated`: Remote mirrors and distributed catalogs.
- **Fail-Open Resilience:** Network interruptions or mirror outages never prevent local capability execution. If a federated remote endpoint fails, the local catalog graph continues operating seamlessly without blocking agent execution or polling indefinitely.

### Law 2: Discovery is Intent Resolution, Not Keyword Search
- **Semantic Intent Decomposition:** Natural language operator requests are decomposed into structured intent primitives (action, target, constraints, required effects).
- **Offline Semantic Embeddings:** Intent matching is executed via `LocalEmbeddingService`, leveraging 768-dimensional L2-normalized vectors and cosine similarity against capability descriptions, tags, and declared effects. Rigid keyword heuristics and fragile regex patterns are strictly prohibited.
- **Honest Partial Matching:** If an existing capability provides partial coverage, the system honestly reports matched and missing elements rather than pretending full compliance.
- **Fail-Closed On-Demand Delta Synthesis:** When the graph lacks an exact solution, a delta adapter capability is synthesized on-demand. To prevent "demo theater", the synthesized capability must execute within an isolated sandbox (`node:vm` context with ambient host globals like `process` and `fs` stripped) or via an injected secure sandbox runner. If sandbox verification fails, canonization is aborted (`canonized: false`).
- **Telemetry-Driven Reputation:** Capability rankings continuously adjust based on real runtime outcomes (success rate, latency, and consecutive failures).

### Law 3: Installation is a Graduated Relationship, Not a One-Time Event
- **Graduated Lifecycle Tiers:** All capabilities begin in `probation`. They execute with shadow containment within a physical staging directory until completing threshold conformant runs to reach `supervised` (default: 3 runs) and `trusted` (default: 10 runs).
- **Physical Staging Isolation:** Staging is backed by physical directories on disk (`.zavorth/staging/<capability-id>`), persisting a verified `staging-manifest.json` before execution commences.
- **Continuous Blast-Radius Enforcement:** Observed syscalls, filesystem operations, and network actions are audited against the capability's declared `blastRadius`. Any undeclared action immediately triggers automated quarantine, halting further execution.
- **Saga-Based Semantic Undo:** Uninstallation does not blindly overwrite recent files or restore outdated snapshots. It executes the computed inverse sequence of recorded mutations in strict LIFO order. If mutations exist but no undo executor is provided, the operation fails honestly (`success: false`).
- **Staging Previews & Consent Gates:** Every install operation produces a staging preview detailing permissions, blast radius, and effects. Operator consent is mandatory before activating capabilities into probation.

### Law 4: Identity Follows the Person, Not the Machine
- **Versioned Intent Decision Graph:** Trust preferences, pinned capabilities, policy rules, and persona references reside in a versioned, portable decision graph independent of individual machines.
- **Cryptographically Sealed Portability:** Profile bundles exported across machines support AES-256-GCM encryption with PBKDF2-derived keys, ensuring sensitive agent policies and tokens are never exposed in plaintext.
- **Signed Persona Packages:** Curated toolsets and organizational governance rules are packaged with detached cryptographic signatures, verifying author identity and supporting atomic revocation.
- **Human-Readable Semantic Drift:** Cross-machine synchronization computes semantic drift queries, reporting differences in human-readable terms (e.g., added decisions, conflicting values, origin overrides).
- **Immutable Historical Snapshots:** Multi-level snapshots (retaining up to 4 historical levels by default) allow deterministic surgical rollback of decision states.

---

## 2. Canonical Manifest Contract & Invariants

Every capability participating in the Pantheon Federation must satisfy the `ZavorthCatalogEntry` contract:

1. **Content Addressing Invariant:**
   `contentHash == sha256(capabilitySourceCode)`
   Any discrepancy between declared content hash and physical content causes immediate rejection with a tampering alert.

2. **Permissive Passthrough (`x-*`):**
   Extensions may define custom vendor or experiment metadata under keys prefixed with `x-` (e.g., `x-custom-engine`, `x-hardware-accel`). Standard fields remain strictly typed and validated by Zod.

3. **Explicit Blast-Radius Permissions:**
   Capabilities must declare all environmental interaction boundaries:
   `fs_read`, `fs_write`, `network_outbound`, `shell_exec`, `env_read`, `ipc_dispatch`, `system_config`.

4. **Rollout Lane Governance:**
   - `experimental`: Newly synthesized or unverified peer capabilities.
   - `canary`: Eligible after $\ge 10$ runs with error rate $\le 5\%$ and average latency $\le 2000\text{ ms}$.
   - `stable`: Eligible after $\ge 50$ runs with error rate $\le 1\%$ and average latency $\le 1000\text{ ms}$.

---

## 3. The Three Canonical End-User Verbs

The entire operator CLI interface collapses into three intuitive, high-leverage verbs:

```bash
# 1. Connect a federated source, local directory, or LAN peer
zavorth capability connect <location> [--id <sourceId>] [--trust <0-1>] [--type <type>]

# 2. Preview and install a capability or synthesize an intent delta into probation
zavorth capability install <intentOrId> [--consent] [--auto-synthesize]

# 3. Inspect provenance, trust chains, blast-radius compliance, and telemetry
zavorth capability why <capabilityId>
# Shortcut:
zavorth why <capabilityId>

# Additional Governance & Telemetry Utilities:
zavorth capability audit
zavorth capability list
```

---

## 4. Failure Modes & Remediation Protocol

| Failure Mode | Detection Mechanism | System Response |
| :--- | :--- | :--- |
| **Tampered Capability Content** | Content digest mismatch (`computed != declared`) | Immediate registration failure; alert logged; capability rejected. |
| **Blast-Radius Divergence** | Capability performs action outside declared `blastRadius` | Execution halted; capability immediately flagged as `quarantined`; future runs blocked. |
| **Sandbox Execution Failure** | VM throws, leaks globals, or timeout ($\ge 1000\text{ ms}$) | Delta synthesis fails closed (`canonized: false`); receipt logged; private catalog untouched. |
| **Mirror / Remote Outage** | Network fetch timeout, DNS failure, HTTP 5xx | Fail-open resilience: failed source recorded, local cached graph serves seamlessly. |
| **Missing Undo Executor** | `computeAndExecuteUndo` invoked on recorded mutations without handler | Fails honestly (`success: false`); mutations preserved; audit receipt generated. |
| **Forged Remote Node Sync** | Signature fails verification against trusted public key / secret | Node rejected; `rejectedSignaturesCount` incremented; valid nodes applied. |
| **Encrypted Profile Tampering** | AES-256-GCM authentication tag mismatch or bad checksum | Decryption fails closed; identity graph remains in existing consistent snapshot. |

---

## 5. Architectural Ratchet & Codebase Purity

- **Vendor-Neutral Agnosticism:** Catalog contracts, services, and CLI commands must never couple to specific cloud providers or proprietary APIs. All external LLM inference, vector embedding, and transport services operate through modular adapters.
- **Zero Dead Code:** No commented-out implementations, orphan variables, or fake mock functions are permitted in production code paths.
- **English-First Invariant:** 100% of code, tests, docstrings, and commit messages are in English. User-facing CLI messages support i18n localization catalogs.
