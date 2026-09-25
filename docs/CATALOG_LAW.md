# Zavorth Catalog Law (The Pantheon Federation)

This document establishes the permanent architectural laws, cryptographic invariants, and operational principles governing capabilities, skills, extensions, and intent synthesis within the Zavorth sovereign ecosystem.

---

## 1. The Four Immutable Reframes

### Law 1: The Catalog is a Protocol, Not a Store (Protocolo Pantheon)
- **Decentralized & Content-Addressed:** No single authoritarian server or corporate marketplace owns or censors the capability ecosystem. Capabilities are addressed strictly by their cryptographic content digest (`sha256`), eliminating single points of failure.
- **Web-of-Trust Attestation:** Trust is not a boolean corporate badge. It is transitive, evaluated across cryptographic attestations (`crypto.verify` / Ed25519 PEM and HMAC-SHA256 with constant-time comparison) signed by independent peers, organizations, or developers. Every counted attestation must rest on one of two explicit bases:
  1. **cryptographic:** the signer has a registered public key or HMAC secret and the signature verified against the content hash; verified signers without a score registration receive a fixed 0.5 proof floor.
  2. **trust-registration:** the signer was explicitly registered by the operator in `trustedSigners` with a chosen score.
  Attestations with **neither** a registered key nor a trust registration are ignored (score contribution 0) and surfaced in the evaluation reason — anonymous signatures never grant implicit trust.
- **Multi-Source Discovery:** The federation discovers capabilities from four primary source kinds:
  1. `bundled`: First-party capabilities packaged with the sovereign core.
  2. `local_store`: User-curated capabilities stored in `.zavorth/capabilities` and `.zavorth/capabilities/private`.
  3. `lan_peer`: Capabilities discovered across trusted local area networks.
  4. `public_federated`: Remote mirrors and distributed catalogs.
- **Fail-Open Resilience:** Network interruptions or mirror outages never prevent local capability execution. If a federated remote endpoint fails, the local catalog graph continues operating seamlessly without blocking agent execution or polling indefinitely.

### Law 2: Discovery is Intent Resolution, Not Keyword Search
- **Semantic Intent Decomposition:** Natural language operator requests are decomposed into structured intent primitives (action, target, constraints, required effects).
- **Offline Semantic Intent Resolution:** Natural language requests are scored by a hybrid, fully offline resolver: (a) both sides of the comparison are normalized through a canonical synonym lexicon (e.g., `move` -> `migrate`) plus character-trigram expansion for morphological robustness, (b) 768-dimensional L2-normalized vectors from `LocalEmbeddingService` are compared with cosine similarity, and (c) a semantic token-coverage term is blended in (60% vector / 40% coverage). The default backend is a deterministic hashed bag-of-features; a neural ONNX backend (`@xenova/transformers`) is optional via `ZAVORTH_LOCAL_EMBEDDING=transformers|auto`. Rigid keyword heuristics and fragile regex patterns are strictly prohibited.
- **Honest Partial Matching:** If an existing capability provides partial coverage, the system honestly reports matched and missing elements rather than pretending full compliance.
- **Fail-Closed On-Demand Delta Synthesis:** When the graph lacks an exact solution, a delta adapter capability is synthesized on-demand. To prevent "demo theater", synthesis generates a real executable artifact source — a self-contained module embedding the intent manifest (action, target, constraints) and the full compensation plan — and that exact artifact must execute inside an isolated `node:vm` context (fresh realm with no `process`, `require`, or `fetch`) or via an injected secure sandbox runner. The artifact's `run()` validates the intent contract, proves the compensation plan is intact, and fails closed if it detects ambient runtime globals; the sandbox verdict is derived from the artifact's own returned result. If sandbox verification fails, canonization is aborted (`canonized: false`). The artifact source is content-hashed into the capability's `contentHash` and exposed on the synthesis receipt.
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
| **Forged Remote Node Sync** | Signature fails verification against trusted public key / secret | Node rejected; `rejectedSignaturesCount` incremented; detailed `rejections[]` reason recorded; valid nodes applied. |
| **Unsigned Remote Node Sync** | `verifySignatures: true` requested but node lacks `signerId`/`signature` | Node rejected fail-closed with an explicit reason; never applied to the identity graph. |
| **Unverifiable Remote Node** | Signer has no registered verification key while `verifySignatures: true` | Node rejected fail-closed; operator must register the key before the node can sync. |
| **Anonymous Attestation** | Attestation with no registered key and no `trustedSigners` entry | Ignored (score contribution 0); ignored count surfaced in the evaluation reason. |
| **Missing Federated Source** | Local source location does not exist during sync | Not counted as successful; explicit `warnings[]` entry produced and surfaced by `capability list`. |
| **Invalid Entry File in Source Directory** | JSON parse or Zod normalization fails for one file | That file skipped with a warning; remaining entries still load; source still counted as synced. |
| **Encrypted Profile Tampering** | AES-256-GCM authentication tag mismatch or bad checksum | Decryption fails closed; identity graph remains in existing consistent snapshot. |

---

## 5. Architectural Ratchet & Codebase Purity

- **Vendor-Neutral Agnosticism:** Catalog contracts, services, and CLI commands must never couple to specific cloud providers or proprietary APIs. All external LLM inference, vector embedding, and transport services operate through modular adapters.
- **Zero Dead Code:** No commented-out implementations, orphan variables, or fake mock functions are permitted in production code paths.
- **English-First Invariant:** 100% of code, tests, docstrings, and commit messages are in English. User-facing CLI messages support i18n localization catalogs.

### Mandatory Verification Gates

Every change touching catalog, federation, identity-graph, or capability CLI code must pass all of the following before completion:

| Gate | Command | Passing Criterion |
| :--- | :--- | :--- |
| DDD boundary | `node scripts/ddd-boundary-check.mjs` | 0 violations, 0 legacy exceptions |
| Architectural ratchet | `node scripts/agnostic-ratchet.mjs` | `PASS` (occurrences within ceilings) |
| Typecheck | `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json` | 0 errors |
| Lint (touched paths) | `npx eslint src/catalog/ src/services/catalog/ src/cli/capability/ tests/catalog/ tests/cli/capability/` | 0 errors |
| F28 suites | `npx jest tests/catalog/ tests/cli/capability/ --runInBand` | All suites pass |

### Remediation Protocol for Findings

1. **Severity triage:** 🔴 blocks completion (fake theater, silent success); 🟠 degrades a promised guarantee; 🟡 honesty/UX defect; 🟢 doc or wording drift.
2. **Fix in code first:** claims in reports and in this document must be brought in line with executed, tested behavior — never the reverse.
3. **Add a regression test** for every fixed finding before closing it.
4. **Re-run all gates** above after the fix; partial re-runs do not close a finding.
