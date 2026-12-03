import fs from 'node:fs';
import path from 'node:path';
import { Plan, PlanStep } from '../../contracts/core/PlanContract.js';
import { DangerousCommandBlocker } from './DangerousCommandBlocker.js';
import { WorkspaceResolver } from './WorkspaceResolver.js';
import {
  SecurityPolicySnapshotStore,
  compileSecurityPolicyPathGlob,
  type SecurityPolicyPayload,
  type SecurityPolicySnapshotStoreError,
} from './SecurityPolicySnapshotStore.js';

/** Preserves the exported interface contract while the schema remains the canonical field source. */
export interface SecurityPolicy extends SecurityPolicyPayload {
  blocked_paths: string[];
  blocked_commands: string[];
  allowed_workspaces: string[];
}

export interface PolicyViolation {
  rule: string;
  severity: 'BLOCK' | 'WARN';
  detail: string;
  step_id?: string;
}

export interface PolicyEvaluation {
  allowed: boolean;
  violations: PolicyViolation[];
  warnings: PolicyViolation[];
}

export interface PolicyEngineOptions {
  policyPath?: string;
  snapshotStore?: SecurityPolicySnapshotStore;
  stateRoot?: string;
  bootstrapSource?: boolean;
}

export type PolicyEnginePolicySource = 'active-snapshot' | 'bootstrap' | 'unavailable';

function normalizePortableWorkspace(value: string): string {
  return value.replace(/\\/g, '/').replace(/\/+$/, '');
}

function isPortableAbsoluteWorkspace(value: string): boolean {
  return value.startsWith('/') || /^[A-Za-z]:\//.test(value);
}

function isWorkspaceContained(candidate: string, root: string): boolean {
  const normalizedCandidate = normalizePortableWorkspace(candidate).toLowerCase();
  const normalizedRoot = normalizePortableWorkspace(root).toLowerCase();
  return normalizedCandidate === normalizedRoot
    || normalizedCandidate.startsWith(`${normalizedRoot}/`);
}

export class PolicyEngine {
  private policy: SecurityPolicy;
  private compiledCommandPatterns: RegExp[] = [];
  private compiledPathPatterns: RegExp[] = [];
  private readonly snapshotStore: SecurityPolicySnapshotStore;
  private readonly policyPath?: string;
  private readonly bootstrapSource: boolean;
  private policyAvailable = false;
  private policyDigest: string | null = null;
  private policySource: PolicyEnginePolicySource = 'unavailable';
  private policyLoadError: string | null = null;
  private activePolicyEstablished = false;

  public constructor(policyPath?: string);
  public constructor(options?: PolicyEngineOptions);
  public constructor(
    policyPathOrOptions?: string | PolicyEngineOptions,
    additionalOptions: PolicyEngineOptions = {},
  ) {
    const options: PolicyEngineOptions = typeof policyPathOrOptions === 'string'
      ? { ...additionalOptions, policyPath: policyPathOrOptions }
      : { ...(policyPathOrOptions || {}), ...additionalOptions };

    this.policyPath = options.policyPath;
    this.bootstrapSource = options.bootstrapSource !== false;
    this.snapshotStore = options.snapshotStore || new SecurityPolicySnapshotStore({
      rootDir: options.stateRoot || this.defaultStateRoot(options.policyPath),
    });
    this.policy = this.createUnavailablePolicy();
    this.reload();
  }

  /**
   * Evaluate a structured plan against all security policies.
   */
  public evaluate(plan: Plan): PolicyEvaluation {
    if (!this.policyAvailable) {
      return {
        allowed: false,
        violations: [{
          rule: 'POLICY_UNAVAILABLE',
          severity: 'BLOCK',
          detail: 'No valid active security policy is available; protected evaluation is denied.',
        }],
        warnings: [],
      };
    }

    const violations: PolicyViolation[] = [];
    const warnings: PolicyViolation[] = [];

    // Rule 1: Structured plan required
    if (this.policy.require_structured_plan && (!plan.steps || plan.steps.length === 0)) {
      violations.push({
        rule: 'REQUIRE_STRUCTURED_PLAN',
        severity: 'BLOCK',
        detail: 'Execution without a structured plan is prohibited by the security policy.',
      });
    }

    // Rule 2: Operation limit per plan
    if (plan.steps && plan.steps.length > this.policy.max_file_operations_per_plan) {
      violations.push({
        rule: 'MAX_OPERATIONS_EXCEEDED',
        severity: 'BLOCK',
        detail: `Plan contains ${plan.steps.length} operations. Maximum allowed: ${this.policy.max_file_operations_per_plan}.`,
      });
    }

    // Rule 3: Validate each step individually
    if (plan.steps) {
      for (const step of plan.steps) {
        this.evaluateStep(step, violations, warnings);
      }
    }

    return {
      allowed: violations.length === 0,
      violations,
      warnings,
    };
  }

  /**
   * Check if a path is blocked by the policy.
   */
  public isPathBlocked(targetPath: string): boolean {
    if (!this.policyAvailable) return true;

    const normalized = targetPath.replace(/\\/g, '/').toLowerCase();

    for (const blocked of this.policy.blocked_paths) {
      const normalizedBlocked = blocked.replace(/\\/g, '/').replace('~', '').toLowerCase();
      if (normalized.includes(normalizedBlocked)) {
        return true;
      }
    }

    for (const pattern of this.compiledPathPatterns) {
      if (pattern.test(normalized)) {
        return true;
      }
    }

    return false;
  }

  /**
   * Check if a path belongs to a sensitive directory.
   */
  public isSensitivePath(targetPath: string): boolean {
    if (!this.policyAvailable) return true;

    const normalized = targetPath.replace(/\\/g, '/').toLowerCase();

    for (const sensitive of this.policy.sensitive_directories) {
      const normalizedSensitive = sensitive.replace(/\\/g, '/').replace('~', '').toLowerCase();
      if (normalized.includes(normalizedSensitive)) {
        return true;
      }
    }

    return false;
  }

  /**
   * Checks whether a command is blocked by policy.
   */
  public isCommandBlocked(command: string): boolean {
    if (!this.policyAvailable) return true;

    const normalized = command.trim().toLowerCase();

    // Check exact matches
    for (const blocked of this.policy.blocked_commands) {
      if (normalized.includes(blocked.toLowerCase())) {
        return true;
      }
    }

    // Check regex patterns
    for (const pattern of this.compiledCommandPatterns) {
      if (pattern.test(command.trim())) {
        return true;
      }
    }

    // Also delegate to existing DangerousCommandBlocker
    return !DangerousCommandBlocker.isSafe(command);
  }

  /**
   * Checks whether a workspace is allowed by the active immutable policy.
   */
  public isWorkspaceAllowed(workspace: string): boolean {
    if (!this.policyAvailable) return false;

    const portableInput = String(workspace || '').replace(/\\/g, '/');
    const resolved = isPortableAbsoluteWorkspace(portableInput)
      ? path.posix.normalize(portableInput)
      : WorkspaceResolver.resolve(workspace).replace(/\\/g, '/');
    const runtimeRoots = [
      WorkspaceResolver.resolve('core'),
      WorkspaceResolver.resolve('zavorth'),
    ];

    return [...this.policy.allowed_workspaces, ...runtimeRoots]
      .some((root) => isWorkspaceContained(resolved, root));
  }

  /**
   * Checks whether raw text execution is blocked.
   */
  public isRawTextExecutionBlocked(): boolean {
    return !this.policyAvailable || this.policy.block_raw_text_execution;
  }

  /**
   * Check if untrusted content can trigger execution.
   */
  public isUntrustedContentExecutionBlocked(): boolean {
    return !this.policyAvailable || this.policy.block_untrusted_content_execution;
  }

  /**
   * Returns the maximum timeout allowed for commands.
   */
  public getMaxCommandTimeout(): number {
    return this.policyAvailable ? this.policy.max_command_timeout_seconds : 0;
  }

  /**
   * Returns the loaded policy as read-only data.
   */
  public getPolicy(): Readonly<SecurityPolicy> {
    if (!this.policyAvailable) {
      throw new Error('[PolicyEngine] No valid active security policy is available.');
    }
    return this.policy;
  }

  public getPolicyDigest(): string | null {
    return this.policyDigest;
  }

  public getPolicySource(): PolicyEnginePolicySource {
    return this.policySource;
  }

  public isPolicyAvailable(): boolean {
    return this.policyAvailable;
  }

  public getPolicyLoadError(): string | null {
    return this.policyLoadError;
  }

  /**
   * Reloads the active manifest and its immutable snapshot. The mutable source
   * file is consulted only when no active manifest has ever been published.
   */
  public reload(): void {
    try {
      const active = this.snapshotStore.readActive();
      if (active) {
        this.applyActivePolicy(active.snapshot.policy, active.snapshot.digest, 'active-snapshot');
        return;
      }

      if (this.activePolicyEstablished) {
        throw new Error(
          'No active security policy manifest exists because it was removed after an active policy had been established.',
        );
      }

      if (!this.bootstrapSource) {
        throw new Error('No active security policy manifest exists and source bootstrap is disabled.');
      }

      const sourcePath = this.policyPath || this.findPolicyFile();
      const raw = fs.readFileSync(sourcePath, 'utf8');
      const parsed = JSON.parse(raw) as unknown;
      const policy = this.snapshotStore.validatePolicy(parsed);
      const snapshot = this.snapshotStore.publishSnapshot(policy);

      let publishedActive;
      try {
        publishedActive = this.snapshotStore.publishActiveSnapshot(snapshot, { expectedActiveDigest: null });
      } catch (error: unknown) {
        const storeError = error as Partial<SecurityPolicySnapshotStoreError>;
        if (storeError?.code !== 'ACTIVE_POLICY_CHANGED') throw error;
        const concurrentlyActivated = this.snapshotStore.readActive();
        if (!concurrentlyActivated) throw error;
        this.applyActivePolicy(
          concurrentlyActivated.snapshot.policy,
          concurrentlyActivated.snapshot.digest,
          'active-snapshot',
        );
        return;
      }

      this.applyActivePolicy(publishedActive.snapshot.policy, publishedActive.snapshot.digest, 'bootstrap');
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.policy = this.createUnavailablePolicy();
      this.compiledCommandPatterns = [];
      this.compiledPathPatterns = [];
      this.policyAvailable = false;
      this.policyDigest = null;
      this.policySource = 'unavailable';
      this.policyLoadError = message;
    }
  }

  private evaluateStep(step: PlanStep, violations: PolicyViolation[], warnings: PolicyViolation[]): void {
    // Validate step commands
    if (step.command) {
      if (this.isCommandBlocked(step.command)) {
        violations.push({
          rule: 'BLOCKED_COMMAND',
          severity: 'BLOCK',
          detail: `Command blocked by policy: '${step.command}'`,
          step_id: step.step_id,
        });
      }
    }

    // Validate paths on the step
    if (step.file_targets) {
      for (const filePath of step.file_targets) {
        if (this.isPathBlocked(filePath)) {
          violations.push({
            rule: 'BLOCKED_PATH',
            severity: 'BLOCK',
            detail: `Path blocked by policy: '${filePath}'`,
            step_id: step.step_id,
          });
        }

        if (this.isSensitivePath(filePath)) {
          warnings.push({
            rule: 'SENSITIVE_PATH',
            severity: 'WARN',
            detail: `Sensitive path detected: '${filePath}'`,
            step_id: step.step_id,
          });
        }
      }
    }

    // Sensitive steps must be flagged
    if (step.sensitive) {
      warnings.push({
        rule: 'SENSITIVE_STEP',
        severity: 'WARN',
        detail: `Step marked as sensitive: '${step.description}'`,
        step_id: step.step_id,
      });
    }
  }

  private applyActivePolicy(
    policy: SecurityPolicy,
    digest: string,
    source: PolicyEnginePolicySource,
  ): void {
    this.policy = policy;
    this.compiledCommandPatterns = policy.blocked_command_patterns.map(
      (pattern) => new RegExp(pattern, 'i'),
    );
    this.compiledPathPatterns = policy.blocked_path_patterns.map((pattern) =>
      this.compilePathGlob(pattern),
    );
    this.policyAvailable = true;
    this.policyDigest = digest;
    this.policySource = source;
    this.policyLoadError = null;
    this.activePolicyEstablished = true;
  }

  private findPolicyFile(): string {
    // Walks up from src until config/security-policy.json is found
    let dir = __dirname;
    for (let i = 0; i < 5; i++) {
      const candidate = path.join(dir, 'config', 'security-policy.json');
      if (fs.existsSync(candidate)) {
        return candidate;
      }
      dir = path.dirname(dir);
    }

    // Fallback: project root
    const fallback = path.resolve(process.cwd(), 'config', 'security-policy.json');
    if (fs.existsSync(fallback)) {
      return fallback;
    }

    throw new Error('[PolicyEngine] security-policy.json not found.');
  }

  private defaultStateRoot(policyPath?: string): string {
    const projectRoot = policyPath
      ? path.resolve(path.dirname(policyPath), '..')
      : this.findProjectRoot();
    return path.join(projectRoot, 'data', 'runtime', 'policy', 'security-policy');
  }

  private findProjectRoot(): string {
    let dir = __dirname;
    for (let i = 0; i < 5; i++) {
      const candidate = path.join(dir, 'config', 'security-policy.json');
      if (fs.existsSync(candidate)) {
        return dir;
      }
      dir = path.dirname(dir);
    }
    return process.cwd();
  }

  private createUnavailablePolicy(): SecurityPolicy {
    return {
      version: 'unavailable',
      description: 'No valid active security policy is available.',
      blocked_paths: [],
      blocked_path_patterns: [],
      blocked_commands: [],
      blocked_command_patterns: [],
      allowed_workspaces: [],
      sensitive_directories: [],
      max_file_operations_per_plan: 0,
      max_command_timeout_seconds: 0,
      require_structured_plan: true,
      block_raw_text_execution: true,
      block_untrusted_content_execution: true,
    };
  }

  private compilePathGlob(pattern: string): RegExp {
    return compileSecurityPolicyPathGlob(pattern);
  }
}
