import type { DeclarativeCapabilityMetadata } from './DeclarativeCapabilityMetadata.js';

/**
 * SandboxMoldCatalog (P8/S8 — LLM-decide-o-sandbox).
 *
 * A declarative catalog of sandbox MOLDS: every way the platform can isolate
 * an execution, described with the SAME strict SelectionPlane metadata every
 * selectable candidate uses (tools, transports, value rails) plus HONEST
 * hints — what the mold truly runs, what isolation it actually provides,
 * whether it needs the container host (S7 governed provisioning) and whether
 * using it consumes a governed grant (GrantKernel gate).
 *
 * The LLM reads the hints and CHOOSES; the gates (ConstraintFilter +
 * GrantKernel) validate the choice; the preparer assembles it. No hardcoded
 * risk ladder decides for the agent anymore — the ladder remains only as the
 * legacy default for callers that never chose.
 */

export type SandboxMoldLanguage = 'javascript' | 'python' | 'shell' | 'wasm';
export type SandboxMoldIsolationKind = 'wasm' | 'process' | 'container' | 'microvm';
export type SandboxMoldNetwork = 'none' | 'bridge';
export type SandboxMoldSecurityLevel = 'wasm' | 'local-jail' | 'container' | 'microvm';

/** The honest operational facts of one mold. */
export interface SandboxMoldHints {
  /** Languages the mold genuinely executes. */
  readonly languages: readonly SandboxMoldLanguage[];
  /** The isolation class the mold actually enforces. */
  readonly isolationKind: SandboxMoldIsolationKind;
  /** Network scope inside the mold. */
  readonly network: SandboxMoldNetwork;
  /** True when the mold needs the container host (Docker daemon) — the S7
   *  governed provisioning seam owns closing that gap. */
  readonly needsContainerHost: boolean;
  /** True when running in this mold consumes a governed grant operation. */
  readonly grantRequired: boolean;
  /** The LLM-facing hint: WHEN to choose this mold, honestly. */
  readonly llmHint: string;
  /** The security level the executor maps this mold onto. */
  readonly securityLevel: SandboxMoldSecurityLevel;
}

/** One selectable sandbox mold: SelectionPlane metadata + honest hints. */
export interface SandboxMold {
  readonly metadata: DeclarativeCapabilityMetadata;
  readonly hints: SandboxMoldHints;
}

export const SANDBOX_MOLD_CATEGORY = 'sandbox-mold';

export const BUILTIN_SANDBOX_MOLDS: readonly SandboxMold[] = [
  {
    metadata: {
      capabilityId: 'sandbox.wasm',
      label: 'Wasm module sandbox',
      description: 'Precompiled WebAssembly module execution with deterministic memory bounds.',
      category: SANDBOX_MOLD_CATEGORY,
      tags: ['sandbox', 'wasm', 'no-network', 'lang-wasm', 'deterministic'],
      exposure: 'always',
      requiredTrustLevel: 'read_only',
      supportedEnvironments: ['local'],
      feeHint: 0,
    },
    hints: {
      languages: ['wasm'],
      isolationKind: 'wasm',
      network: 'none',
      needsContainerHost: false,
      grantRequired: false,
      llmHint: 'Choose for small, precompiled, deterministic binary modules (language=wasm only). '
        + 'Cheapest and tightest memory isolation; no filesystem, no network, no host processes.',
      securityLevel: 'wasm',
    },
  },
  {
    metadata: {
      capabilityId: 'sandbox.local-jail',
      label: 'Local process jail',
      description: 'Lightweight process isolation with a hardened local runtime.',
      category: SANDBOX_MOLD_CATEGORY,
      tags: ['sandbox', 'process-jail', 'no-network', 'lang-javascript', 'lang-python', 'lang-shell'],
      exposure: 'always',
      requiredTrustLevel: 'workspace_write',
      supportedEnvironments: ['local'],
      feeHint: 1,
    },
    hints: {
      languages: ['javascript', 'python', 'shell'],
      isolationKind: 'process',
      network: 'none',
      needsContainerHost: false,
      grantRequired: false,
      llmHint: 'Choose for lightweight experiments and quick scripts that need no network. '
        + 'Fast to start; process-level isolation only — NOT for sensitive or untrusted code.',
      securityLevel: 'local-jail',
    },
  },
  {
    metadata: {
      capabilityId: 'sandbox.docker',
      label: 'Docker container',
      description: 'Full container isolation with a hardened runtime profile.',
      category: SANDBOX_MOLD_CATEGORY,
      tags: ['sandbox', 'container', 'lang-javascript', 'lang-python', 'lang-shell'],
      exposure: 'on-demand',
      requiredTrustLevel: 'workspace_write',
      supportedEnvironments: ['local', 'docker-host'],
      feeHint: 5,
    },
    hints: {
      languages: ['javascript', 'python', 'shell'],
      isolationKind: 'container',
      network: 'none',
      needsContainerHost: true,
      grantRequired: true,
      llmHint: 'Choose for sensitive scripts: the code cannot reach the host filesystem, cannot write ' +
        'outside the jail and cannot fork. Needs the container host — when the box is missing, the ' +
        'governed provisioning proposal (system_config subsystem "sandbox") closes the gap.',
      securityLevel: 'container',
    },
  },
  {
    metadata: {
      capabilityId: 'sandbox.gvisor',
      label: 'Docker + gVisor (runsc)',
      description: 'Container isolation behind the gVisor user-space kernel.',
      category: SANDBOX_MOLD_CATEGORY,
      tags: ['sandbox', 'container', 'gvisor', 'lang-javascript', 'lang-python', 'lang-shell'],
      exposure: 'on-demand',
      requiredTrustLevel: 'workspace_write',
      supportedEnvironments: ['local', 'docker-host'],
      feeHint: 8,
    },
    hints: {
      languages: ['javascript', 'python', 'shell'],
      isolationKind: 'container',
      network: 'none',
      needsContainerHost: true,
      grantRequired: true,
      llmHint: 'Choose for sensitive scripts on hostile kernels: same container profile plus the gVisor '
        + 'user-space kernel between the code and the host kernel. Only offered where runsc is active.',
      securityLevel: 'container',
    },
  },
  {
    metadata: {
      capabilityId: 'sandbox.firecracker',
      label: 'Firecracker MicroVM',
      description: 'Hardware-virtualized MicroVM — the strongest isolation tier.',
      category: SANDBOX_MOLD_CATEGORY,
      tags: ['sandbox', 'microvm', 'lang-javascript', 'lang-python', 'lang-shell'],
      exposure: 'on-demand',
      requiredTrustLevel: 'system_admin',
      supportedEnvironments: ['local', 'docker-host'],
      feeHint: 20,
    },
    hints: {
      languages: ['javascript', 'python', 'shell'],
      isolationKind: 'microvm',
      network: 'bridge',
      needsContainerHost: false,
      grantRequired: true,
      llmHint: 'Choose for high-risk code that warrants a real virtual machine. Needs Firecracker and '
        + '/dev/kvm on the host; the strongest and the most expensive tier.',
      securityLevel: 'microvm',
    },
  },
];

/** Fail-closed mold lookup by capability id (case-normalized). */
export function findSandboxMold(moldId: string, catalog: readonly SandboxMold[] = BUILTIN_SANDBOX_MOLDS): SandboxMold | null {
  const normalized = String(moldId || '').trim().toLowerCase();
  return catalog.find((mold) => mold.metadata.capabilityId === normalized) ?? null;
}
