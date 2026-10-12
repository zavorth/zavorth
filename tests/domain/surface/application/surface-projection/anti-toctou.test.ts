import { createHash } from 'node:crypto';
import {
  CANONICAL_OPERATION_PAYLOAD_VERSION,
  canonicalizeValue,
  computeOperationHash,
  type CanonicalOperationPayload,
  type IHashFunction,
} from '../../../../../src/domain/surface/application/surface-projection/PendingSurfaceApprovalIndex.js';

describe('Unit Test: Anti-TOCTOU Cryptographic Payload Canonicalization & Hash Integrity', () => {
  const sha256Hasher: IHashFunction = {
    sha256: (data: string) => createHash('sha256').update(data).digest('hex'),
  };

  it('enforces CANONICAL_OPERATION_PAYLOAD_VERSION in the payload contract', () => {
    expect(CANONICAL_OPERATION_PAYLOAD_VERSION).toBe('2026-09-14.canonical-operation-v1');
  });

  it('performs deep recursive key sorting on nested objects', () => {
    const nestedData = {
      z: 100,
      b: {
        nestedZ: true,
        nestedA: [1, 2, 3],
        nestedDeep: {
          y: 'second',
          x: 'first',
        },
      },
      a: 'top-level',
    };

    const canonical = canonicalizeValue(nestedData) as Record<string, unknown>;
    expect(Object.keys(canonical)).toEqual(['a', 'b', 'z']);
    const nestedB = canonical.b as Record<string, unknown>;
    expect(Object.keys(nestedB)).toEqual(['nestedA', 'nestedDeep', 'nestedZ']);
    const nestedDeep = nestedB.nestedDeep as Record<string, unknown>;
    expect(Object.keys(nestedDeep)).toEqual(['x', 'y']);
  });

  it('guarantees identical SHA-256 operation hash regardless of JSON object key insertion order', () => {
    const payloadA: CanonicalOperationPayload = {
      contractVersion: CANONICAL_OPERATION_PAYLOAD_VERSION,
      tool: 'execute_command',
      args: {
        command: 'git status',
        cwd: '/repo',
        options: { verbose: true, timeout: 3000 },
      },
      risk: 'medium',
      workspaceId: 'ws-main',
    };

    const payloadB: CanonicalOperationPayload = {
      workspaceId: 'ws-main',
      risk: 'medium',
      args: {
        options: { timeout: 3000, verbose: true },
        cwd: '/repo',
        command: 'git status',
      },
      tool: 'execute_command',
      contractVersion: CANONICAL_OPERATION_PAYLOAD_VERSION,
    };

    const hashA = computeOperationHash(payloadA, sha256Hasher);
    const hashB = computeOperationHash(payloadB, sha256Hasher);

    expect(hashA).toBe(hashB);
    expect(hashA).toMatch(/^[a-f0-9]{64}$/);
  });

  it('fails verification and produces different hash upon any parameter tampering (Anti-TOCTOU)', () => {
    const benignPayload: CanonicalOperationPayload = {
      contractVersion: CANONICAL_OPERATION_PAYLOAD_VERSION,
      tool: 'bash',
      args: { cmd: 'cat config.json' },
      risk: 'low',
      workspaceId: 'ws-prod',
    };

    const maliciousTamperedPayload: CanonicalOperationPayload = {
      contractVersion: CANONICAL_OPERATION_PAYLOAD_VERSION,
      tool: 'bash',
      args: { cmd: 'cat /etc/passwd' },
      risk: 'low',
      workspaceId: 'ws-prod',
    };

    const originalHash = computeOperationHash(benignPayload, sha256Hasher);
    const tamperedHash = computeOperationHash(maliciousTamperedPayload, sha256Hasher);

    expect(originalHash).not.toBe(tamperedHash);
  });
});
