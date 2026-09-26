# Architectural Evaluation: Rust Runtime Substrate (F17.6)

> **Document Status:** Evaluated & Consciously Deferred (P2 / Post-v2.0)  
> **Target Subsystem:** Execution Sandboxes & Sidecars (`executionHostConfig`)  
> **Code Policy:** Zero Lines of Rust Code (0 code invariant)  
> **Reference:** Phase 17 (§22, F17.6)

---

## 1. Executive Summary & Strategic Decision

During Phase 17 architectural alignment against external agent runtime benchmarks (incl. OpenClaw v2026.9.4), the viability of a native Rust execution runtime (sidecar, embedded node, or shared client library) was evaluated.

**Strategic Decision:** **Consciously Deferred (❌ Reject for v2.0 / P2 Post-Audit).**

Zavorth will **not** implement a Rust runtime sidecar or embed native Rust nodes at this stage. Zero lines of Rust code are introduced.

---

## 2. Rationale & Evidence

1. **Adequacy of Supervised Execution Backends:**
   - Zavorth already features resilient, audited execution envelopes documented in [`docs/terminal-backends.md`](../terminal-backends.md):
     - Local supervised host process with scoped approval gates and receipts;
     - Ephemeral Docker container sandboxes with isolated network namespaces;
     - Windows Subsystem for Linux (`wsl.exe`) on-demand execution;
     - Cloud microVM envelopes (Firecracker, Modal, Daytona, Vercel Sandbox);
     - Remote SSH envelopes with cryptographically signed identities.
   - All backends enforce the sovereign execution pipeline:
     $$\text{intent} \to \text{plan} \to \text{backend envelope} \to \text{policy} \to \text{approval} \to \text{execution} \to \text{receipt}$$

2. **Supply Chain & Toolchain Footprint:**
   - Introducing `cargo`, `rustc`, `napi-rs`, or native `.node` binaries increases CI matrix build times by $>300\%$, complicates cross-platform distribution (Windows x64/arm64, Linux x64/arm64, macOS Darwin), and expands the external dependency attack surface without delivering commensurate end-user value.
   - The project strict supply-chain guard (`scripts/supply-chain-guard.mjs`) and Windows/POSIX portability guard (`scripts/ci/check-platform-footguns.mjs`) remain clean and fast under pure TypeScript/Node.js.

3. **Empirical Gate for Re-evaluation:**
   - A native Rust execution backend will **only** be reconsidered if:
     a) Real-world doctor diagnostics (`zavorth doctor`) prove that containerized microVMs or Docker sandboxes present insurmountable cold-start latency ($>800\text{ms}$) or memory density limits on constrained host systems; or
     b) Hardware-isolated multi-tenant security guarantees cannot be satisfied by standard OS kernel cgroups/namespaces.

---

## 3. Named Future Integration Entrypoint

To ensure modularity and zero vendor/language lock-in, the architectural seam for any future high-performance native backend is already named and isolated:

- **Configuration Spine:** [`src/config/sections/executionHostConfig.ts`](../../src/config/sections/executionHostConfig.ts)
  - Governs backend selection, sandboxing flags (`dockerSandboxEnabled`, `firecrackerEnabled`), and memory bounds.
- **Backend Contract:** `ExecutionBackend` adapter interface.
  - A future native runner would register strictly as a pluggable adapter under `executionHostConfig` without modifying core orchestrators, session timeline navigators, or the live gateway mesh.

---

## 4. Conclusion

The current TypeScript/Node.js architecture with pluggable Docker/microVM envelopes fully satisfies all enterprise, security, and developer ergonomics requirements for Zavorth v2.0. No Rust code is warranted or permitted at this phase.
