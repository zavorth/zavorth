import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  SecurityPolicySnapshotStore,
  securityPolicySchema,
  type SecurityPolicy,
} from '../../../src/domain/security/SecurityPolicySnapshotStore';

const FIXED_NOW = new Date('2026-11-24T10:00:00.000Z');

function tempRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-security-policy-store-'));
}

function validPolicy(overrides: Partial<SecurityPolicy> = {}): SecurityPolicy {
  return {
    version: '1.0.0',
    description: 'Test security policy',
    blocked_paths: ['/etc', 'C:/Windows/System32'],
    blocked_path_patterns: ['**/.env', '**/*.pem'],
    blocked_commands: ['rm -rf /', 'format c:'],
    blocked_command_patterns: ['^rm\\s+-rf\\s+/', 'format\\s+[c-z]:'],
    allowed_workspaces: ['C:/workspace/allowed'],
    sensitive_directories: ['~/.ssh'],
    max_file_operations_per_plan: 50,
    max_command_timeout_seconds: 120,
    require_structured_plan: true,
    block_raw_text_execution: true,
    block_untrusted_content_execution: true,
    ...overrides,
  };
}

describe('SecurityPolicySnapshotStore', () => {
  let root: string;

  beforeEach(() => {
    root = tempRoot();
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  describe('strict policy schema', () => {
    it('accepts the complete current policy shape', () => {
      expect(securityPolicySchema.safeParse(validPolicy()).success).toBe(true);
    });

    it('rejects unknown keys and missing fields', () => {
      expect(securityPolicySchema.safeParse({ ...validPolicy(), unexpected: true }).success).toBe(false);
      const { version: _version, ...withoutVersion } = validPolicy();
      expect(securityPolicySchema.safeParse(withoutVersion).success).toBe(false);
    });

    it('rejects blank versions, entries, and invalid limit values', () => {
      expect(securityPolicySchema.safeParse(validPolicy({ version: '   ' })).success).toBe(false);
      expect(securityPolicySchema.safeParse(validPolicy({ blocked_paths: ['/etc', ''] })).success).toBe(false);
      expect(securityPolicySchema.safeParse(validPolicy({ max_file_operations_per_plan: 0 })).success).toBe(false);
      expect(securityPolicySchema.safeParse(validPolicy({ max_command_timeout_seconds: Number.POSITIVE_INFINITY })).success).toBe(false);
      expect(securityPolicySchema.safeParse(validPolicy({ max_command_timeout_seconds: Number.NaN })).success).toBe(false);
    });

    it('rejects invalid command and path patterns', () => {
      expect(securityPolicySchema.safeParse(validPolicy({ blocked_command_patterns: ['['] })).success).toBe(false);
      expect(securityPolicySchema.safeParse(validPolicy({ blocked_path_patterns: ['**/[unterminated'] })).success).toBe(false);
    });

    it('rejects unsafe workspaces and disabled protection gates', () => {
      expect(securityPolicySchema.safeParse(validPolicy({ allowed_workspaces: ['../workspace'] })).success).toBe(false);
      expect(securityPolicySchema.safeParse(validPolicy({ allowed_workspaces: ['C:/workspace/../secrets'] })).success).toBe(false);
      expect(securityPolicySchema.safeParse(validPolicy({ require_structured_plan: false })).success).toBe(false);
      expect(securityPolicySchema.safeParse(validPolicy({ block_raw_text_execution: false })).success).toBe(false);
      expect(securityPolicySchema.safeParse(validPolicy({ block_untrusted_content_execution: false })).success).toBe(false);
    });
  });

  it('publishes content-addressed snapshots without mutating an existing snapshot', () => {
    const store = new SecurityPolicySnapshotStore({ rootDir: root, now: () => FIXED_NOW });
    const policy = validPolicy();

    const first = store.publishSnapshot(policy);
    const firstBytes = fs.readFileSync(first.path, 'utf8');
    const second = store.publishSnapshot(policy);

    expect(second.digest).toBe(first.digest);
    expect(second.path).toBe(first.path);
    expect(fs.readFileSync(first.path, 'utf8')).toBe(firstBytes);
    expect(first.digest).toMatch(/^[a-f0-9]{64}$/);
  });

  it('detects snapshot mutation instead of accepting changed content', () => {
    const store = new SecurityPolicySnapshotStore({ rootDir: root, now: () => FIXED_NOW });
    const snapshot = store.publishSnapshot(validPolicy());

    fs.writeFileSync(snapshot.path, JSON.stringify(validPolicy({ description: 'mutated' })), 'utf8');

    expect(() => store.readSnapshot(snapshot.digest)).toThrow(/does not match its content digest/i);
  });

  it('replaces the active pointer atomically while retaining the prior immutable snapshot', () => {
    const store = new SecurityPolicySnapshotStore({ rootDir: root, now: () => FIXED_NOW });
    const first = store.publishSnapshot(validPolicy());
    const firstActive = store.publishActiveSnapshot(first, { expectedActiveDigest: null });

    const second = store.publishSnapshot(validPolicy({ version: '2.0.0' }));
    const secondActive = store.publishActiveSnapshot(second, {
      expectedActiveDigest: firstActive.manifestDigest,
    });

    expect(store.readActive()?.snapshot.version).toBe('2.0.0');
    expect(store.readSnapshot(first.digest).policy.version).toBe('1.0.0');
    expect(fs.existsSync(path.join(root, 'last-valid.json'))).toBe(false);
    expect(fs.readdirSync(path.join(root, 'snapshots')).filter((name) => name.endsWith('.tmp'))).toEqual([]);
  });

  it('rejects a stale compare-and-swap without changing the active pointer', () => {
    const store = new SecurityPolicySnapshotStore({ rootDir: root, now: () => FIXED_NOW });
    const first = store.publishSnapshot(validPolicy());
    const firstActive = store.publishActiveSnapshot(first, { expectedActiveDigest: null });
    const second = store.publishSnapshot(validPolicy({ version: '2.0.0' }));
    const secondActive = store.publishActiveSnapshot(second, {
      expectedActiveDigest: firstActive.manifestDigest,
    });
    const manifestBefore = fs.readFileSync(store.getActiveManifestPath(), 'utf8');

    const third = store.publishSnapshot(validPolicy({ version: '3.0.0' }));
    expect(() => store.publishActiveSnapshot(third, {
      expectedActiveDigest: firstActive.manifestDigest,
    })).toThrow(/active policy changed/i);
    expect(fs.readFileSync(store.getActiveManifestPath(), 'utf8')).toBe(manifestBefore);
    expect(store.readActive()?.manifestDigest).toBe(secondActive.manifestDigest);
  });
});
