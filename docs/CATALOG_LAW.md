# Zavorth Catalog Law (Pantheon Federation)

This document establishes the architectural laws, invariants, and operational principles governing capabilities, skills, and extensions within the Zavorth sovereign ecosystem.

---

## 1. The Four Immutable Reframes

### Law 1: The Catalog is a Protocol, Not a Store (Protocolo Pantheon)
- **Decentralized & Content-Addressed:** No single authoritarian server or centralized marketplace owns the capability ecosystem. Capabilities are identified strictly by their cryptographic content digest (`sha256`).
- **Web-of-Trust:** Trust is transitive and propagated through cryptographic attestations rather than a single corporate seal.
- **Zero-Config Discovery:** Sources are discovered dynamically (bundled first-party, LAN peers, enterprise organization SSO/environment, federated mirrors).
- **Fail-Open Resilience:** Network interruptions never break local capability execution. Local cached graphs serve offline without hanging or silent auto-poll stalls.

### Law 2: Discovery is Intent Resolution, Not Package Search
- **Semantic Intent Decomposition:** Natural language requests are broken into structured primitives (actions, targets, constraints, effects).
- **Honest Partial Matching:** If a capability only covers part of an intent, the system clearly presents what is satisfied and what remains missing.
- **On-Demand Delta Synthesis:** When the graph lacks an exact solution, the missing adapter is synthesized, verified in an ephemeral sandbox, and governed by a mandatory compensation plan.
- **Outcome-Based Reputation:** Capability rankings adjust dynamically based on real measured telemetry (success rate, latency, cost).

### Law 3: Installation is a Graduated Relationship, Not a One-Time Event
- **Graduated Lifecycle Tiers:** All new capabilities enter `probation`. They execute with shadow containment until earning promotion to `supervised`, and ultimately `trusted`.
- **Measured Blast-Radius:** Observed syscalls, filesystem writes, and network actions are continuously compared against the manifest. Any undeclared behavior triggers immediate automated quarantine.
- **Saga-Based Semantic Undo:** Uninstallation does not blindly restore outdated filesystem backups; it executes the computed inverse sequence of observed mutations.
- **Staging Previews:** `install` presents a transparent dry-run of planned effects before soliciting operator consent.

### Law 4: Identity Follows the Person, Not the Machine
- **Versioned Decision Graph:** Pinned capabilities, trust choices, policies, and personas reside in a versioned, portable intent graph.
- **Semantic Drift Queries:** Differences between machines are queried in human-readable terms rather than opaque binary file diffs.
- **Personas as First-Class Packages:** Curated toolsets and governance rules can be distributed, signed, inherited, and overridden with complete audit receipts.
- **Historical Snapshots:** Rollbacks are supported through multi-level graph snapshots.

---

## 2. The Three Canonical End-User Verbs

The entire user-facing surface collapses into three fundamental verbs:
1. `connect [source]`: Mounts a new peer, local, or federated catalog source into the graph.
2. `install <intent|id>`: Previews staging, verifies consent, and activates a capability into probation (or synthesizes a verified delta).
3. `why <id>`: Explains provenance, trust chain, lifecycle tier, quarantine status, reputation metrics, and blast-radius conformity.
