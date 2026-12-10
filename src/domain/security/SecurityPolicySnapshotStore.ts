import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { logger } from '../../logger.js';

const SHA256_HEX_PATTERN = /^[a-f0-9]{64}$/;
const ACTIVE_MANIFEST_FORMAT = 'zavorth-security-policy-active/v1' as const;

const nonBlankStringSchema = z.string().refine(
  (value) => value.trim().length > 0,
  'must not be blank',
);

const nonBlankStringArraySchema = z.array(nonBlankStringSchema);

const positiveLimitSchema = z
  .number()
  .int('must be an integer')
  .positive('must be greater than zero')
  .finite('must be finite')
  .max(Number.MAX_SAFE_INTEGER, 'must be a safe integer');

function isSafeWorkspacePath(value: string): boolean {
  const portable = value.replace(/\\/g, '/');
  if (portable.includes('\0')) return false;
  if (portable.startsWith('//')) return false;
  if (!portable.startsWith('/') && !/^[A-Za-z]:\//.test(portable)) return false;

  const segments = portable.split('/');
  if (segments.includes('..')) return false;

  const withoutTrailingSlash = portable.replace(/\/+$/, '');
  if (!withoutTrailingSlash) return false;
  if (/^[A-Za-z]:$/.test(withoutTrailingSlash)) return false;
  return true;
}

function hasBalancedPathGlobBrackets(value: string): boolean {
  let depth = 0;
  for (const character of value) {
    if (character === '[') depth += 1;
    if (character === ']') {
      if (depth === 0) return false;
      depth -= 1;
    }
  }
  return depth === 0;
}

export function compileSecurityPolicyPathGlob(pattern: string): RegExp {
  const normalizedPattern = String(pattern || '').trim().replace(/\\/g, '/').toLowerCase();
  const escaped = normalizedPattern.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  const regexSource = escaped
    .replace(/\*\*/g, '::DOUBLE_STAR::')
    .replace(/\*/g, '[^/]*')
    .replaceAll('::DOUBLE_STAR::', '.*');

  return new RegExp(regexSource, 'i');
}

const securityPolicyObjectSchema = z.object({
  version: nonBlankStringSchema,
  description: nonBlankStringSchema,
  blocked_paths: nonBlankStringArraySchema,
  blocked_path_patterns: nonBlankStringArraySchema,
  blocked_commands: nonBlankStringArraySchema,
  blocked_command_patterns: nonBlankStringArraySchema,
  allowed_workspaces: nonBlankStringArraySchema,
  sensitive_directories: nonBlankStringArraySchema,
  max_file_operations_per_plan: positiveLimitSchema,
  max_command_timeout_seconds: positiveLimitSchema,
  require_structured_plan: z.boolean(),
  block_raw_text_execution: z.boolean(),
  block_untrusted_content_execution: z.boolean(),
}).strict();

export const securityPolicySchema = securityPolicyObjectSchema.superRefine((policy, context) => {
  const requireEnabled = (
    field: 'require_structured_plan' | 'block_raw_text_execution' | 'block_untrusted_content_execution',
  ): void => {
    if (!policy[field]) {
      context.addIssue({
        code: 'custom',
        path: [field],
        message: 'must remain enabled',
      });
    }
  };

  requireEnabled('require_structured_plan');
  requireEnabled('block_raw_text_execution');
  requireEnabled('block_untrusted_content_execution');

  if (policy.blocked_paths.length === 0) {
    context.addIssue({ code: 'custom', path: ['blocked_paths'], message: 'must not be empty' });
  }
  if (policy.blocked_commands.length === 0) {
    context.addIssue({ code: 'custom', path: ['blocked_commands'], message: 'must not be empty' });
  }

  policy.blocked_command_patterns.forEach((pattern, index) => {
    try {
      new RegExp(pattern, 'i');
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      context.addIssue({
        code: 'custom',
        path: ['blocked_command_patterns', index],
        message: `is not a valid regular expression: ${message}`,
      });
    }
  });

  policy.blocked_path_patterns.forEach((pattern, index) => {
    if (pattern.includes('\0') || !hasBalancedPathGlobBrackets(pattern)) {
      context.addIssue({
        code: 'custom',
        path: ['blocked_path_patterns', index],
        message: 'is not a valid path glob',
      });
      return;
    }
    try {
      compileSecurityPolicyPathGlob(pattern);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      context.addIssue({
        code: 'custom',
        path: ['blocked_path_patterns', index],
        message: `is not a valid path glob: ${message}`,
      });
    }
  });

  const normalizedWorkspaces = new Set<string>();
  policy.allowed_workspaces.forEach((workspace, index) => {
    if (!isSafeWorkspacePath(workspace)) {
      context.addIssue({
        code: 'custom',
        path: ['allowed_workspaces', index],
        message: 'must be a safe absolute workspace path without parent traversal',
      });
      return;
    }
    const normalized = workspace.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
    if (normalizedWorkspaces.has(normalized)) {
      context.addIssue({
        code: 'custom',
        path: ['allowed_workspaces', index],
        message: 'duplicates another allowed workspace',
      });
    }
    normalizedWorkspaces.add(normalized);
  });
});

export const SecurityPolicySchema = securityPolicySchema;
export const SECURITY_POLICY_SCHEMA = securityPolicySchema;
export type SecurityPolicyPayload = z.infer<typeof securityPolicySchema>;
export type SecurityPolicy = SecurityPolicyPayload;

export function validateSecurityPolicy(candidate: unknown): SecurityPolicy {
  return securityPolicySchema.parse(candidate);
}

export function formatSecurityPolicyValidationError(error: unknown): string {
  if (error instanceof z.ZodError) {
    return error.issues
      .map((issue) => {
        const field = issue.path.length > 0 ? issue.path.join('.') : 'policy';
        return `${field}: ${issue.message}`;
      })
      .join('; ');
  }
  const message = error instanceof Error ? error.message : String(error);
  return `[PolicyEngine] Invalid security policy: ${message}`;
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const result: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      if (record[key] !== undefined) result[key] = canonicalize(record[key]);
    }
    return result;
  }
  return value;
}

export function canonicalSecurityPolicyJson(value: unknown): string {
  const serialized = JSON.stringify(canonicalize(value));
  return serialized === undefined ? 'null' : serialized;
}

export function digestSecurityPolicyContent(value: unknown): string {
  return createHash('sha256').update(canonicalSecurityPolicyJson(value), 'utf8').digest('hex');
}

function freezeSecurityPolicy(policy: SecurityPolicy): SecurityPolicy {
  for (const field of [
    'blocked_paths',
    'blocked_path_patterns',
    'blocked_commands',
    'blocked_command_patterns',
    'allowed_workspaces',
    'sensitive_directories',
  ] as const) {
    Object.freeze(policy[field]);
  }
  return Object.freeze(policy);
}

export interface SecurityPolicyFileSystem {
  existsSync(filePath: string): boolean;
  mkdirSync(directoryPath: string, options: { recursive: true }): void;
  readFileSync(filePath: string, encoding: 'utf8'): string;
  writeFileSync(
    filePath: string,
    data: string,
    options: { encoding: 'utf8'; flag: 'wx' },
  ): void;
  renameSync(oldPath: string, newPath: string): void;
  unlinkSync?(filePath: string): void;
}

export interface SecurityPolicySnapshotStoreOptions {
  rootDir?: string;
  projectRoot?: string;
  now?: () => Date;
  fs?: SecurityPolicyFileSystem;
}

export interface SecurityPolicySnapshot {
  digest: string;
  version: string;
  path: string;
  publishedAt: string;
  policy: SecurityPolicy;
}

export interface SecurityPolicyActiveManifest {
  format: typeof ACTIVE_MANIFEST_FORMAT;
  snapshotDigest: string;
  policyVersion: string;
  publishedAt: string;
}

export interface SecurityPolicyActiveSnapshot {
  manifest: SecurityPolicyActiveManifest;
  manifestDigest: string;
  snapshot: SecurityPolicySnapshot;
}

export type SecurityPolicySnapshotStoreErrorCode =
  | 'INVALID_SNAPSHOT_DIGEST'
  | 'INVALID_ACTIVE_MANIFEST'
  | 'SNAPSHOT_NOT_FOUND'
  | 'SNAPSHOT_DIGEST_MISMATCH'
  | 'SNAPSHOT_IMMUTABILITY_VIOLATION'
  | 'ACTIVE_POLICY_CHANGED'
  | 'ACTIVE_POINTER_PUBLICATION_FAILED';

export class SecurityPolicySnapshotStoreError extends Error {
  public readonly code: SecurityPolicySnapshotStoreErrorCode;

  public constructor(code: SecurityPolicySnapshotStoreErrorCode, message: string) {
    super(`[SecurityPolicySnapshotStore] ${message}`);
    this.name = 'SecurityPolicySnapshotStoreError';
    this.code = code;
  }
}

const activeManifestSchema = z.object({
  format: z.literal(ACTIVE_MANIFEST_FORMAT),
  snapshotDigest: z.string().regex(SHA256_HEX_PATTERN),
  policyVersion: nonBlankStringSchema,
  publishedAt: z.string().datetime(),
}).strict();

export class SecurityPolicySnapshotStore {
  private readonly rootDir: string;
  private readonly snapshotsDir: string;
  private readonly now: () => Date;
  private readonly fsImpl: SecurityPolicyFileSystem;

  public constructor(options: SecurityPolicySnapshotStoreOptions = {}) {
    const projectRoot = path.resolve(options.projectRoot || process.cwd());
    this.rootDir = path.resolve(
      options.rootDir || path.join(projectRoot, 'data', 'runtime', 'policy', 'security-policy'),
    );
    this.snapshotsDir = path.join(this.rootDir, 'snapshots');
    this.now = options.now || (() => new Date());
    this.fsImpl = options.fs || {
      existsSync: fs.existsSync.bind(fs),
      mkdirSync: fs.mkdirSync.bind(fs),
      readFileSync: fs.readFileSync.bind(fs),
      writeFileSync: fs.writeFileSync.bind(fs),
      renameSync: fs.renameSync.bind(fs),
      unlinkSync: fs.unlinkSync.bind(fs),
    };
  }

  public getRootDir(): string {
    return this.rootDir;
  }

  public getSnapshotsDir(): string {
    return this.snapshotsDir;
  }

  public getActiveManifestPath(): string {
    return path.join(this.rootDir, 'active.json');
  }

  public getSnapshotPath(digest: string): string {
    if (!SHA256_HEX_PATTERN.test(digest)) {
      throw new SecurityPolicySnapshotStoreError(
        'INVALID_SNAPSHOT_DIGEST',
        'Snapshot digest must be a lowercase SHA-256 hex value.',
      );
    }
    return path.join(this.snapshotsDir, `${digest}.json`);
  }

  public validatePolicy(candidate: unknown): SecurityPolicy {
    return freezeSecurityPolicy(validateSecurityPolicy(candidate));
  }

  public publishSnapshot(candidate: unknown): SecurityPolicySnapshot {
    const policy = this.validatePolicy(candidate);
    const canonical = canonicalSecurityPolicyJson(policy);
    const digest = createHash('sha256').update(canonical, 'utf8').digest('hex');
    const snapshotPath = this.getSnapshotPath(digest);

    if (this.fsImpl.existsSync(snapshotPath)) {
      this.assertExistingSnapshotMatches(snapshotPath, digest);
      return {
        digest,
        version: policy.version,
        path: snapshotPath,
        publishedAt: this.now().toISOString(),
        policy,
      };
    }

    this.fsImpl.mkdirSync(this.snapshotsDir, { recursive: true });
    this.writeAtomically(snapshotPath, canonical);

    return {
      digest,
      version: policy.version,
      path: snapshotPath,
      publishedAt: this.now().toISOString(),
      policy,
    };
  }

  public readSnapshot(digest: string): SecurityPolicySnapshot {
    const snapshotPath = this.getSnapshotPath(digest);
    if (!this.fsImpl.existsSync(snapshotPath)) {
      throw new SecurityPolicySnapshotStoreError(
        'SNAPSHOT_NOT_FOUND',
        `Snapshot '${digest}' was not found.`,
      );
    }

    const raw = this.fsImpl.readFileSync(snapshotPath, 'utf8');
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      throw new SecurityPolicySnapshotStoreError(
        'SNAPSHOT_DIGEST_MISMATCH',
        `Snapshot '${digest}' is not valid JSON: ${message}`,
      );
    }

    const computedDigest = digestSecurityPolicyContent(parsed);
    if (computedDigest !== digest) {
      throw new SecurityPolicySnapshotStoreError(
        'SNAPSHOT_DIGEST_MISMATCH',
        `Snapshot '${digest}' does not match its content digest.`,
      );
    }

    let policy: SecurityPolicy;
    try {
      policy = this.validatePolicy(parsed);
    } catch (error: unknown) {
      throw new SecurityPolicySnapshotStoreError(
        'SNAPSHOT_DIGEST_MISMATCH',
        `Snapshot '${digest}' failed policy validation: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    return {
      digest,
      version: policy.version,
      path: snapshotPath,
      publishedAt: this.now().toISOString(),
      policy,
    };
  }

  public readActive(): SecurityPolicyActiveSnapshot | null {
    const manifestPath = this.getActiveManifestPath();
    if (!this.fsImpl.existsSync(manifestPath)) return null;

    const raw = this.fsImpl.readFileSync(manifestPath, 'utf8');
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      throw new SecurityPolicySnapshotStoreError(
        'INVALID_ACTIVE_MANIFEST',
        `Active manifest is not valid JSON: ${message}`,
      );
    }

    const parsedManifest = activeManifestSchema.safeParse(parsed);
    if (!parsedManifest.success) {
      throw new SecurityPolicySnapshotStoreError(
        'INVALID_ACTIVE_MANIFEST',
        `Active manifest failed validation: ${parsedManifest.error.issues
          .map((issue) => `${issue.path.join('.') || 'manifest'}: ${issue.message}`)
          .join('; ')}`,
      );
    }

    const manifest = parsedManifest.data;
    const snapshot = this.readSnapshot(manifest.snapshotDigest);
    if (snapshot.version !== manifest.policyVersion) {
      throw new SecurityPolicySnapshotStoreError(
        'INVALID_ACTIVE_MANIFEST',
        `Active manifest version '${manifest.policyVersion}' does not match snapshot version '${snapshot.version}'.`,
      );
    }

    return {
      manifest,
      manifestDigest: digestSecurityPolicyContent(manifest),
      snapshot,
    };
  }

  public readActiveSnapshot(): SecurityPolicyActiveSnapshot | null {
    return this.readActive();
  }

  public publishActiveSnapshot(
    snapshot: SecurityPolicySnapshot,
    options?: { expectedActiveDigest?: string | null },
  ): SecurityPolicyActiveSnapshot {
    const persistedSnapshot = this.readSnapshot(snapshot.digest);
    if (persistedSnapshot.version !== snapshot.version) {
      throw new SecurityPolicySnapshotStoreError(
        'INVALID_ACTIVE_MANIFEST',
        'The requested active snapshot version does not match the persisted snapshot.',
      );
    }

    if (options && Object.prototype.hasOwnProperty.call(options, 'expectedActiveDigest')) {
      const current = this.readActive();
      const currentDigest = current?.manifestDigest ?? null;
      if (currentDigest !== options.expectedActiveDigest) {
        throw new SecurityPolicySnapshotStoreError(
          'ACTIVE_POLICY_CHANGED',
          'The active policy changed before the pointer could be published.',
        );
      }
    }

    const manifest: SecurityPolicyActiveManifest = {
      format: ACTIVE_MANIFEST_FORMAT,
      snapshotDigest: persistedSnapshot.digest,
      policyVersion: persistedSnapshot.version,
      publishedAt: this.now().toISOString(),
    };

    try {
      this.writeAtomically(this.getActiveManifestPath(), canonicalSecurityPolicyJson(manifest));
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      throw new SecurityPolicySnapshotStoreError(
        'ACTIVE_POINTER_PUBLICATION_FAILED',
        `Active policy pointer could not be published: ${message}`,
      );
    }

    return {
      manifest,
      manifestDigest: digestSecurityPolicyContent(manifest),
      snapshot: persistedSnapshot,
    };
  }

  public replaceActiveManifest(
    snapshot: SecurityPolicySnapshot,
    expectedActiveDigest?: string | null,
  ): SecurityPolicyActiveSnapshot {
    return this.publishActiveSnapshot(
      snapshot,
      expectedActiveDigest === undefined
        ? undefined
        : { expectedActiveDigest },
    );
  }

  public restoreActiveSnapshot(
    previous: SecurityPolicyActiveSnapshot | null,
    options: { expectedActiveDigest: string | null },
  ): SecurityPolicyActiveSnapshot | null {
    const current = this.readActive();
    const currentDigest = current?.manifestDigest ?? null;
    if (currentDigest !== options.expectedActiveDigest) {
      throw new SecurityPolicySnapshotStoreError(
        'ACTIVE_POLICY_CHANGED',
        'The active policy changed before the previous pointer could be restored.',
      );
    }

    if (!previous) {
      if (!current) return null;
      if (!this.fsImpl.unlinkSync) {
        throw new SecurityPolicySnapshotStoreError(
          'ACTIVE_POINTER_PUBLICATION_FAILED',
          'The active policy pointer could not be removed because the file system adapter cannot unlink files.',
        );
      }
      try {
        this.fsImpl.unlinkSync(this.getActiveManifestPath());
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        throw new SecurityPolicySnapshotStoreError(
          'ACTIVE_POINTER_PUBLICATION_FAILED',
          `The active policy pointer could not be removed: ${message}`,
        );
      }
      return null;
    }

    const persistedSnapshot = this.readSnapshot(previous.snapshot.digest);
    if (
      persistedSnapshot.version !== previous.snapshot.version
      || previous.manifest.snapshotDigest !== persistedSnapshot.digest
      || previous.manifest.policyVersion !== persistedSnapshot.version
      || digestSecurityPolicyContent(previous.manifest) !== previous.manifestDigest
    ) {
      throw new SecurityPolicySnapshotStoreError(
        'INVALID_ACTIVE_MANIFEST',
        'The previous active manifest cannot be restored because it no longer matches its immutable snapshot.',
      );
    }

    try {
      this.writeAtomically(
        this.getActiveManifestPath(),
        canonicalSecurityPolicyJson(previous.manifest),
      );
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      throw new SecurityPolicySnapshotStoreError(
        'ACTIVE_POINTER_PUBLICATION_FAILED',
        `The previous active policy pointer could not be restored: ${message}`,
      );
    }

    return {
      manifest: previous.manifest,
      manifestDigest: previous.manifestDigest,
      snapshot: persistedSnapshot,
    };
  }

  private assertExistingSnapshotMatches(snapshotPath: string, expectedDigest: string): void {
    const raw = this.fsImpl.readFileSync(snapshotPath, 'utf8');
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      throw new SecurityPolicySnapshotStoreError(
        'SNAPSHOT_IMMUTABILITY_VIOLATION',
        `Existing snapshot '${expectedDigest}' is corrupt: ${message}`,
      );
    }
    if (digestSecurityPolicyContent(parsed) !== expectedDigest) {
      throw new SecurityPolicySnapshotStoreError(
        'SNAPSHOT_IMMUTABILITY_VIOLATION',
        `Existing snapshot '${expectedDigest}' was modified after publication.`,
      );
    }
    try {
      this.validatePolicy(parsed);
    } catch (error: unknown) {
      throw new SecurityPolicySnapshotStoreError(
        'SNAPSHOT_IMMUTABILITY_VIOLATION',
        `Existing snapshot '${expectedDigest}' is not a valid policy: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private writeAtomically(targetPath: string, content: string): void {
    this.fsImpl.mkdirSync(path.dirname(targetPath), { recursive: true });
    const temporaryPath = `${targetPath}.${process.pid}.${randomUUID()}.tmp`;
    try {
      this.fsImpl.writeFileSync(temporaryPath, content, { encoding: 'utf8', flag: 'wx' });
      this.fsImpl.renameSync(temporaryPath, targetPath);
    } catch (error: unknown) {
      try {
        this.fsImpl.unlinkSync?.(temporaryPath);
      } catch (error) { logger.debug('The original write error is the actionable failure.', error); }
      throw error;
    }
  }
}
