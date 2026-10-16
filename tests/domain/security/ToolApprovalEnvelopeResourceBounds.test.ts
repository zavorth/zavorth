import {
  createToolSecurityApprovalEnvelope,
  createToolSecurityBatchApprovalEnvelope,
  parseToolApprovalVigency,
  parseToolResourceBounds,
  resolveVigencyExpiryMs,
  verifyToolSecurityApprovalEnvelope,
  verifyToolSecurityApprovalEnvelopeIntegrity,
  verifyToolSecurityBatchApprovalEnvelope,
  describeToolResourceBounds,
  type ToolResourceBounds,
} from '../../../src/domain/security/ToolApprovalEnvelope';
import {
  resetApprovalSigningKeyCacheForTests,
} from '../../../src/domain/security/ApprovalSigningKeyService';

describe('ToolApprovalEnvelope resource bounds', () => {
  const originalKey = process.env.ZAVORTH_TOOL_APPROVAL_SIGNING_KEY;

  beforeEach(() => {
    process.env.ZAVORTH_TOOL_APPROVAL_SIGNING_KEY = 'b'.repeat(64);
    resetApprovalSigningKeyCacheForTests();
  });

  afterEach(() => {
    if (originalKey === undefined) {
      delete process.env.ZAVORTH_TOOL_APPROVAL_SIGNING_KEY;
    } else {
      process.env.ZAVORTH_TOOL_APPROVAL_SIGNING_KEY = originalKey;
    }
    resetApprovalSigningKeyCacheForTests();
  });

  const issuedAt = new Date('2026-10-15T12:00:00.000Z');
  const bounds: ToolResourceBounds = {
    allowedDirectoryGlobs: ['C:/ws/proj/**'],
    allowedCapabilityTags: ['filesystem', 'local-observation'],
    callCap: 3,
    vigency: { kind: 'duration', ms: 10 * 60 * 1000 },
  };

  describe('vigency value object', () => {
    it('accepts the Phase 1 mandate vigency kinds', () => {
      expect(parseToolApprovalVigency({ kind: 'timestamp', at: 1760000000000 }))
        .toEqual({ kind: 'timestamp', at: 1760000000000 });
      expect(parseToolApprovalVigency({ kind: 'duration', ms: 5000 }))
        .toEqual({ kind: 'duration', ms: 5000 });
      expect(parseToolApprovalVigency({ kind: 'until_revoked' }))
        .toEqual({ kind: 'until_revoked' });
    });

    it('rejects malformed vigency values', () => {
      expect(parseToolApprovalVigency({ kind: 'timestamp', at: Number.NaN })).toBeNull();
      expect(parseToolApprovalVigency({ kind: 'duration', ms: -1 })).toBeNull();
      expect(parseToolApprovalVigency({ kind: 'forever' })).toBeNull();
      expect(parseToolApprovalVigency(null)).toBeNull();
      expect(parseToolApprovalVigency('duration')).toBeNull();
    });

    it('resolves expiry epochs per vigency kind', () => {
      expect(resolveVigencyExpiryMs({ kind: 'duration', ms: 1000 }, 1000)).toBe(2000);
      expect(resolveVigencyExpiryMs({ kind: 'timestamp', at: 5000 }, 1000)).toBe(5000);
      expect(resolveVigencyExpiryMs({ kind: 'until_revoked' }, 1000)).toBeNull();
    });
  });

  describe('resource bounds validation', () => {
    it('accepts a well-formed bounds object', () => {
      expect(parseToolResourceBounds(bounds)).toEqual(bounds);
    });

    it('rejects bounds with a non-integer or missing call cap', () => {
      expect(parseToolResourceBounds({ ...bounds, callCap: 0 })).toBeNull();
      expect(parseToolResourceBounds({ ...bounds, callCap: 2.5 })).toBeNull();
      expect(parseToolResourceBounds({ ...bounds, callCap: 'three' })).toBeNull();
    });

    it('rejects bounds without a valid vigency', () => {
      expect(parseToolResourceBounds({ ...bounds, vigency: { kind: 'nope' } })).toBeNull();
      expect(parseToolResourceBounds({ ...bounds, vigency: undefined })).toBeNull();
    });

    it('rejects non-array glob and tag lists', () => {
      expect(parseToolResourceBounds({ ...bounds, allowedDirectoryGlobs: 'C:/ws/**' })).toBeNull();
      expect(parseToolResourceBounds({ ...bounds, allowedCapabilityTags: null })).toBeNull();
    });
  });

  describe('single envelope generation', () => {
    it('signs the resource bounds and derives duration expiry from them', () => {
      const envelope = createToolSecurityApprovalEnvelope({
        toolName: 'read_file',
        args: { target_file: 'C:/ws/proj/notes.md' },
        now: issuedAt,
        resourceBounds: bounds,
      });
      expect(envelope.resourceBounds).toEqual(bounds);
      expect(envelope.expiresAt).toBe('2026-10-15T12:10:00.000Z');
      expect(describeToolResourceBounds(envelope)).toEqual(bounds);
      expect(verifyToolSecurityApprovalEnvelopeIntegrity({ envelope })).toEqual({
        ok: true,
        reason: 'approval-verified',
      });
    });

    it('keeps an until_revoked envelope unexpired at any verification time', () => {
      const envelope = createToolSecurityApprovalEnvelope({
        toolName: 'read_file',
        args: { target_file: 'C:/ws/proj/notes.md' },
        now: issuedAt,
        resourceBounds: { ...bounds, vigency: { kind: 'until_revoked' } },
      });
      expect(envelope.expiresAt).toBeNull();
      expect(verifyToolSecurityApprovalEnvelope({
        toolName: 'read_file',
        args: { target_file: 'C:/ws/proj/notes.md' },
        envelope,
        now: new Date('2031-10-15T12:00:00.000Z'),
      })).toEqual({ ok: true, reason: 'approval-verified' });
    });

    it('honors an explicit timestamp vigency', () => {
      const envelope = createToolSecurityApprovalEnvelope({
        toolName: 'read_file',
        args: { target_file: 'C:/ws/proj/notes.md' },
        now: issuedAt,
        resourceBounds: { ...bounds, vigency: { kind: 'timestamp', at: Date.parse('2026-10-15T13:00:00.000Z') } },
      });
      expect(envelope.expiresAt).toBe('2026-10-15T13:00:00.000Z');
    });

    it('fails closed when a tampered call cap breaks the signature recompute', () => {
      const envelope = createToolSecurityApprovalEnvelope({
        toolName: 'read_file',
        args: { target_file: 'C:/ws/proj/notes.md' },
        now: issuedAt,
        resourceBounds: bounds,
      });
      const tampered = {
        ...envelope,
        resourceBounds: { ...bounds, callCap: 999 },
      };
      expect(verifyToolSecurityApprovalEnvelopeIntegrity({ envelope: tampered })).toEqual({
        ok: false,
        reason: 'approval-signature-invalid',
      });
      expect(describeToolResourceBounds(tampered)).toEqual({ ...bounds, callCap: 999 });
    });

    it('throws on malformed bounds at generation time', () => {
      expect(() => createToolSecurityApprovalEnvelope({
        toolName: 'read_file',
        args: {},
        resourceBounds: { ...bounds, callCap: 0 },
      })).toThrow(/Invalid resource bounds/);
    });

    it('keeps the legacy ttl semantics for envelopes without bounds', () => {
      const envelope = createToolSecurityApprovalEnvelope({
        toolName: 'read_file',
        args: { target_file: 'C:/ws/proj/notes.md' },
        now: issuedAt,
        ttlMs: 60 * 1000,
      });
      expect(envelope.resourceBounds).toBeUndefined();
      expect(envelope.expiresAt).toBe('2026-10-15T12:01:00.000Z');
    });
  });

  describe('batch envelope generation', () => {
    const plan = [
      { toolName: 'read_file', args: { target_file: 'C:/ws/proj/notes.md' } },
      { toolName: 'list_dir', args: { path: 'C:/ws/proj' } },
    ];

    it('signs bounds over the plan while keeping the plan hash HMAC', () => {
      const envelope = createToolSecurityBatchApprovalEnvelope({
        plan,
        now: issuedAt,
        resourceBounds: bounds,
      });
      expect(envelope.resourceBounds).toEqual(bounds);
      expect(verifyToolSecurityBatchApprovalEnvelope({ plan, envelope, now: issuedAt })).toEqual({
        ok: true,
        reason: 'batch-approval-verified',
      });
    });

    it('fails closed when the plan exceeds the signed call cap', () => {
      const envelope = createToolSecurityBatchApprovalEnvelope({
        plan,
        now: issuedAt,
        resourceBounds: { ...bounds, callCap: 1 },
      });
      expect(verifyToolSecurityBatchApprovalEnvelope({ plan, envelope, now: issuedAt })).toEqual({
        ok: false,
        reason: 'batch-call-cap-exceeded',
      });
    });

    it('fails closed when recomputing the plan hash over drifted args', () => {
      const envelope = createToolSecurityBatchApprovalEnvelope({
        plan,
        now: issuedAt,
        resourceBounds: bounds,
      });
      const drifted = [
        { toolName: 'read_file', args: { target_file: 'C:/other/secret.txt' } },
        { toolName: 'list_dir', args: { path: 'C:/ws/proj' } },
      ];
      expect(verifyToolSecurityBatchApprovalEnvelope({ plan: drifted, envelope, now: issuedAt })).toEqual({
        ok: false,
        reason: 'batch-args-mismatch',
      });
    });

    it('fails closed when a call drifts to a tool outside the approved plan', () => {
      const envelope = createToolSecurityBatchApprovalEnvelope({
        plan,
        now: issuedAt,
        resourceBounds: bounds,
      });
      const drifted = [
        ...plan,
        { toolName: 'write_file', args: { target_file: 'C:/ws/proj/notes.md' } },
      ];
      expect(verifyToolSecurityBatchApprovalEnvelope({ plan: drifted, envelope, now: issuedAt })).toEqual({
        ok: false,
        reason: 'batch-tool-not-in-plan',
      });
    });

    it('fails closed on a tampered bounds field inside a batch envelope', () => {
      const envelope = createToolSecurityBatchApprovalEnvelope({
        plan,
        now: issuedAt,
        resourceBounds: bounds,
      });
      const tampered = {
        ...envelope,
        resourceBounds: { ...bounds, allowedDirectoryGlobs: ['C:/**'] },
      };
      const verification = verifyToolSecurityBatchApprovalEnvelope({ plan, envelope: tampered, now: issuedAt });
      expect(verification.ok).toBe(false);
      expect(verification.reason).toBe('approval-signature-invalid');
    });

    it('treats an envelope with corrupt bounds as unreadable (fail closed)', () => {
      const envelope = createToolSecurityBatchApprovalEnvelope({
        plan,
        now: issuedAt,
        resourceBounds: bounds,
      });
      const corrupt = {
        ...envelope,
        resourceBounds: { allowedDirectoryGlobs: 'C:/**' },
      };
      expect(describeToolResourceBounds(corrupt)).toBeNull();
      expect(verifyToolSecurityApprovalEnvelopeIntegrity({ envelope: corrupt })).toEqual({
        ok: false,
        reason: 'missing-or-invalid-approval-envelope',
      });
    });

    it('preserves legacy batch behavior when no bounds are declared', () => {
      const envelope = createToolSecurityBatchApprovalEnvelope({ plan, now: issuedAt });
      expect(envelope.resourceBounds).toBeUndefined();
      expect(verifyToolSecurityBatchApprovalEnvelope({ plan, envelope, now: issuedAt }).ok).toBe(true);
    });
  });
});
