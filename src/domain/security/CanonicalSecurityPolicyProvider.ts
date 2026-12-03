import fs from 'node:fs';
import path from 'node:path';
import { PolicyEngine } from './PolicyEngine.js';
import { SecurityPolicySnapshotStore } from './SecurityPolicySnapshotStore.js';
import { envString } from '@zavorth/config/runtimeEnv.js';

const POLICY_SOURCE_RELATIVE_PATH = path.join('config', 'security-policy.json');
const POLICY_STATE_RELATIVE_PATH = path.join('data', 'runtime', 'policy', 'security-policy');

export interface CanonicalSecurityPolicyProviderOptions {
  /** Project root used to resolve the default policy source and state root. */
  projectRoot?: string;
  /** Mutable bootstrap policy source. The active snapshot remains authoritative. */
  policySource?: string;
  /** Directory owned by the policy snapshot store. */
  stateRoot?: string;
  /** Disable source bootstrap when the caller requires an already-active policy. */
  bootstrapSource?: boolean;
}

export interface ResolvedCanonicalSecurityPolicyPaths {
  projectRoot: string;
  policySource: string;
  stateRoot: string;
}

export interface SecurityPolicyEngineProvider {
  getPolicyEngine(): PolicyEngine;
}

function findProjectRootContainingPolicy(startDirectory: string): string | null {
  let currentDirectory = path.resolve(startDirectory);
  let parentDirectory = path.dirname(currentDirectory);

  while (parentDirectory !== currentDirectory) {
    if (fs.existsSync(path.join(currentDirectory, POLICY_SOURCE_RELATIVE_PATH))) {
      return currentDirectory;
    }

    currentDirectory = parentDirectory;
    parentDirectory = path.dirname(currentDirectory);
  }

  return fs.existsSync(path.join(currentDirectory, POLICY_SOURCE_RELATIVE_PATH))
    ? currentDirectory
    : null;
}

function inferProjectRootFromPolicySource(policySource: string): string {
  const sourceDirectory = path.dirname(path.resolve(policySource));
  return path.basename(sourceDirectory).toLowerCase() === 'config'
    ? path.dirname(sourceDirectory)
    : sourceDirectory;
}

function resolveDefaultProjectRoot(): string {
  const configuredRoot = envString('ZAVORTH_PROJECT_ROOT') || '';
  if (configuredRoot) {
    return path.resolve(configuredRoot);
  }

  // Resolve the source and state from the same project root. Prefer the module
  // location so a process launched outside the repository cannot split policy
  // resolution (module directory) from state resolution (working directory).
  return findProjectRootContainingPolicy(__dirname)
    || findProjectRootContainingPolicy(process.cwd())
    || path.resolve(process.cwd());
}

/**
 * Resolves the source and state locations as one canonical policy location.
 * Explicit inputs win; otherwise both locations are derived from one project
 * root. This prevents a policy source in one root from being paired with an
 * active-policy store in another root.
 */
export function resolveCanonicalSecurityPolicyPaths(
  options: CanonicalSecurityPolicyProviderOptions = {},
): ResolvedCanonicalSecurityPolicyPaths {
  const explicitPolicySource = String(options.policySource || '').trim();
  const explicitProjectRoot = String(options.projectRoot || '').trim();
  const explicitStateRoot = String(options.stateRoot || '').trim();

  const projectRoot = explicitProjectRoot
    ? path.resolve(explicitProjectRoot)
    : explicitPolicySource
      ? inferProjectRootFromPolicySource(explicitPolicySource)
      : resolveDefaultProjectRoot();

  const policySource = explicitPolicySource
    ? path.resolve(explicitPolicySource)
    : path.join(projectRoot, POLICY_SOURCE_RELATIVE_PATH);

  const stateRoot = explicitStateRoot
    ? path.resolve(explicitStateRoot)
    : path.join(projectRoot, POLICY_STATE_RELATIVE_PATH);

  return {
    projectRoot,
    policySource,
    stateRoot,
  };
}

/**
 * Owns the canonical policy snapshot store and the single live policy engine
 * associated with it. Consumers retain this engine by reference, so an
 * activation can later publish a new active snapshot and reload the same
 * engine in place.
 */
export class CanonicalSecurityPolicyProvider implements SecurityPolicyEngineProvider {
  private readonly resolvedPaths: ResolvedCanonicalSecurityPolicyPaths;
  private readonly snapshotStore: SecurityPolicySnapshotStore;
  private readonly policyEngine: PolicyEngine;

  public constructor(options: CanonicalSecurityPolicyProviderOptions = {}) {
    this.resolvedPaths = resolveCanonicalSecurityPolicyPaths(options);
    this.snapshotStore = new SecurityPolicySnapshotStore({
      rootDir: this.resolvedPaths.stateRoot,
      projectRoot: this.resolvedPaths.projectRoot,
    });
    this.policyEngine = new PolicyEngine({
      policyPath: this.resolvedPaths.policySource,
      snapshotStore: this.snapshotStore,
      stateRoot: this.resolvedPaths.stateRoot,
      bootstrapSource: options.bootstrapSource !== false,
    });
  }

  public getPolicyEngine(): PolicyEngine {
    return this.policyEngine;
  }

  public getSnapshotStore(): SecurityPolicySnapshotStore {
    return this.snapshotStore;
  }

  public getProjectRoot(): string {
    return this.resolvedPaths.projectRoot;
  }

  public getPolicySource(): string {
    return this.resolvedPaths.policySource;
  }

  public getPolicySourcePath(): string {
    return this.resolvedPaths.policySource;
  }

  public getStateRoot(): string {
    return this.resolvedPaths.stateRoot;
  }

  /** Reloads the retained engine in place after the active pointer changes. */
  public reloadPolicyEngine(): void {
    this.policyEngine.reload();
  }
}

let sharedCanonicalSecurityPolicyProvider: CanonicalSecurityPolicyProvider | null = null;

/** Returns the process-wide default provider and its retained engine. */
export function getCanonicalSecurityPolicyProvider(): CanonicalSecurityPolicyProvider {
  if (!sharedCanonicalSecurityPolicyProvider) {
    sharedCanonicalSecurityPolicyProvider = new CanonicalSecurityPolicyProvider();
  }
  return sharedCanonicalSecurityPolicyProvider;
}

/** Creates an isolated provider for an explicit project, source, or state root. */
export function createCanonicalSecurityPolicyProvider(
  options: CanonicalSecurityPolicyProviderOptions = {},
): CanonicalSecurityPolicyProvider {
  return new CanonicalSecurityPolicyProvider(options);
}

export type SecurityPolicyProvider = CanonicalSecurityPolicyProvider;
export type SecurityPolicyProviderOptions = CanonicalSecurityPolicyProviderOptions;
