import {
  createToolSecurityBatchApprovalEnvelope,
  type ToolResourceBounds,
} from '../../src/domain/security/ToolApprovalEnvelope';
import {
  resetApprovalSigningKeyCacheForTests,
} from '../../src/domain/security/ApprovalSigningKeyService';
import {
  collectPathLikeArgValues,
  isPathWithinGlobs,
  ToolPlanResourceBoundsGate,
  type PlanResourceBoundsDecision,
} from '../../src/domain/execution/infrastructure/executors/ToolPlanResourceBoundsGate';
import { type ProofEvent } from '../../src/contracts/proof/ProofLedgerContract.js';
import { type ProofEventAppendInput } from '../../src/domain/execution/infrastructure/proof/ProofLedgerService.js';
import type { ApprovalPresentationCard } from '../../src/contracts/approval/ApprovalPresentationContract';

describe('ToolPlanResourceBoundsGate', () => {
  const originalKey = process.env.ZAVORTH_TOOL_APPROVAL_SIGNING_KEY;

  beforeEach(() => {
    process.env.ZAVORTH_TOOL_APPROVAL_SIGNING_KEY = 'g'.repeat(64);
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

  const now = () => new Date('2026-10-15T12:00:00.000Z');
  const bounds: ToolResourceBounds = {
    allowedDirectoryGlobs: ['C:/ws/proj/**'],
    allowedCapabilityTags: ['filesystem', 'local-observation'],
    callCap: 2,
    vigency: { kind: 'until_revoked' },
  };

  function buildPlanEnvelope(plan: Array<{ toolName: string; args: unknown }>): Record<string, unknown> {
    return createToolSecurityBatchApprovalEnvelope({
      plan,
      now: now(),
      approvalId: 'plan-approval-1',
      resourceBounds: bounds,
    }) as unknown as Record<string, unknown>;
  }

  function buildGateWithSpySinks() {
    const ledgerEvents: ProofEvent[] = [];
    const cards: ApprovalPresentationCard[] = [];
    const gate = new ToolPlanResourceBoundsGate({
      now,
      proofLedger: {
        append: (input: ProofEventAppendInput): ProofEvent => {
          const event: ProofEvent = {
            id: `proof-${ledgerEvents.length + 1}`,
            runId: null,
            kind: 'approval',
            surface: 'tool-executor',
            title: input.title,
            summary: input.summary,
            status: 'pending',
            riskLevel: 'high',
            approvalId: input.approvalId ?? null,
            artifacts: [],
            createdAt: now().toISOString(),
            source: 'plan-resource-bounds-gate',
            metadata: input.metadata,
          };
          ledgerEvents.push(event);
          return event;
        },
      },
      cardPresenter: {
        fromLooseRequest: (input): ApprovalPresentationCard => {
          const card = {
            id: `card-${cards.length + 1}`,
            stage: 'pending',
            title: input.title || 'Approval request',
            summary: input.summary || 'No details.',
            riskLevel: 'high',
            scope: {
              subjectId: null,
              workspaceId: null,
              channelId: null,
              toolName: input.toolName ?? null,
              allowedOperations: [],
            },
            expiresAt: null,
            leaseId: null,
            approvalId: input.approvalId ?? null,
            runId: input.runId ?? null,
            surface: input.surface || 'tool-executor',
            effectsSummary: [],
            decision: { action: 'none', decidedAt: null, decidedBy: null, reason: null },
            proofEventId: null,
          } as unknown as ApprovalPresentationCard;
          cards.push(card);
          return card;
        },
      },
    });
    return { gate, ledgerEvents, cards };
  }

  describe('path containment', () => {
    it('matches dynamic paths generated in flight inside the approved globs', () => {
      expect(isPathWithinGlobs('C:/ws/proj/reports/2026/generated-at-runtime.md', ['C:/ws/proj/**'])).toBe(true);
      expect(isPathWithinGlobs('C:\\ws\\proj\\deeply\\nested\\dynamic.log', ['C:/ws/proj/**'])).toBe(true);
      expect(isPathWithinGlobs('C:/WS/PROJ/Case-Insensitive.TXT', ['C:/ws/proj/**'])).toBe(true);
    });

    it('matches the bare workspace directory itself', () => {
      expect(isPathWithinGlobs('C:/ws/proj', ['C:/ws/proj/**'])).toBe(true);
    });

    it('rejects paths outside the approved globs', () => {
      expect(isPathWithinGlobs('C:/other/secret.txt', ['C:/ws/proj/**'])).toBe(false);
      expect(isPathWithinGlobs('C:/ws/proj-neighbor/file.txt', ['C:/ws/proj/**'])).toBe(false);
      expect(isPathWithinGlobs('', ['C:/ws/proj/**'])).toBe(false);
    });

    it('collects only path-like string values from call args', () => {
      const args = {
        target_file: 'C:/ws/proj/a.txt',
        paths: ['C:/ws/proj/b.txt', 'C:/ws/proj/c.txt'],
        query: 'not a path key',
        file: 42,
        nested: { path: 'C:/ws/proj/deep.txt' },
      };
      expect(collectPathLikeArgValues(args)).toEqual([
        'C:/ws/proj/a.txt',
        'C:/ws/proj/b.txt',
        'C:/ws/proj/c.txt',
      ]);
    });
  });

  describe('call-a-call containment', () => {
    it('lets plan calls with dynamic in-flight paths pass when contained in the globs', () => {
      const { gate, ledgerEvents, cards } = buildGateWithSpySinks();
      const envelope = buildPlanEnvelope([{ toolName: 'read_file', args: { target_file: 'C:/ws/proj/notes.md' } }]);
      const decision: PlanResourceBoundsDecision = gate.authorizeCall({
        toolName: 'read_file',
        args: {
          target_file: 'C:/ws/proj/reports/generated-in-flight.md',
        },
        metadata: { securityApproval: envelope },
        capabilityTags: ['filesystem'],
      });
      expect(decision.ok).toBe(true);
      expect(decision.reason).toBe('call-within-bounds');
      expect(ledgerEvents).toHaveLength(0);
      expect(cards).toHaveLength(0);
    });

    it('fails closed, records the drift and emits a specific card when a call drifts outside the plan', () => {
      const { gate, ledgerEvents, cards } = buildGateWithSpySinks();
      const envelope = buildPlanEnvelope([{ toolName: 'read_file', args: { target_file: 'C:/ws/proj/notes.md' } }]);
      const decision = gate.authorizeCall({
        toolName: 'delete_file',
        args: { target: 'C:/ws/proj/notes.md' },
        metadata: { securityApproval: envelope },
        capabilityTags: ['filesystem'],
      });
      expect(decision.ok).toBe(false);
      expect(decision.reason).toBe('bounds-tool-not-in-plan');
      expect(decision.violation?.toolName).toBe('delete_file');
      expect(ledgerEvents).toHaveLength(1);
      expect(ledgerEvents[0].metadata?.violationRule).toBe('bounds-tool-not-in-plan');
      expect(ledgerEvents[0].approvalId).toBe('plan-approval-1');
      expect(cards).toHaveLength(1);
    });

    it('fails closed when the call requires a capability outside the approved tags', () => {
      const { gate } = buildGateWithSpySinks();
      const envelope = buildPlanEnvelope([{ toolName: 'web_search', args: { query: 'zavorth' } }]);
      const decision = gate.authorizeCall({
        toolName: 'web_search',
        args: { query: 'zavorth' },
        metadata: { securityApproval: envelope },
        capabilityTags: ['network', 'untrusted-input'],
      });
      expect(decision.ok).toBe(false);
      expect(decision.reason).toBe('bounds-capability-not-authorized');
      expect(decision.violation?.detail).toContain('network');
    });

    it('fails closed when a path-like argument escapes the approved globs', () => {
      const { gate, ledgerEvents } = buildGateWithSpySinks();
      const envelope = buildPlanEnvelope([{ toolName: 'read_file', args: { target_file: 'C:/ws/proj/notes.md' } }]);
      const decision = gate.authorizeCall({
        toolName: 'read_file',
        args: { target_file: 'C:/other/secret.txt' },
        metadata: { securityApproval: envelope },
        capabilityTags: ['filesystem'],
      });
      expect(decision.ok).toBe(false);
      expect(decision.reason).toBe('bounds-path-outside-approved-globs');
      expect(decision.violation?.detail).toContain('C:/other/secret.txt');
      expect(ledgerEvents[0].summary).toContain('C:/other/secret.txt');
    });

    it('exhausts the signed call cap and fails closed on the call past the quota', () => {
      const { gate, ledgerEvents } = buildGateWithSpySinks();
      const envelope = buildPlanEnvelope([{ toolName: 'read_file', args: { target_file: 'C:/ws/proj/notes.md' } }]);
      const call = () => gate.authorizeCall({
        toolName: 'read_file',
        args: { target_file: 'C:/ws/proj/notes.md' },
        metadata: { securityApproval: envelope },
        capabilityTags: ['filesystem'],
      });
      expect(call().ok).toBe(true);
      expect(call().ok).toBe(true);
      const overCap = call();
      expect(overCap.ok).toBe(false);
      expect(overCap.reason).toBe('bounds-call-cap-exhausted');
      expect(overCap.violation?.detail).toContain('cap of 2');
      expect(ledgerEvents).toHaveLength(1);
    });

    it('fails closed on forged envelope signatures', () => {
      const { gate } = buildGateWithSpySinks();
      const envelope = buildPlanEnvelope([{ toolName: 'read_file', args: { target_file: 'C:/ws/proj/notes.md' } }]);
      const forged = {
        ...(envelope as Record<string, unknown>),
        signature: 'ff'.repeat(32),
      };
      const decision = gate.authorizeCall({
        toolName: 'read_file',
        args: { target_file: 'C:/ws/proj/notes.md' },
        metadata: { securityApproval: forged },
        capabilityTags: ['filesystem'],
      });
      expect(decision.ok).toBe(false);
      expect(decision.reason).toBe('bounds-envelope-signature-invalid');
    });

    it('fails closed once the duration vigency expires', () => {
      const envelope = createToolSecurityBatchApprovalEnvelope({
        plan: [{ toolName: 'read_file', args: { target_file: 'C:/ws/proj/notes.md' } }],
        approvalId: 'plan-approval-expiring',
        now: now(),
        resourceBounds: { ...bounds, vigency: { kind: 'duration', ms: 1000 } },
      }) as unknown as Record<string, unknown>;
      const laterGate = new ToolPlanResourceBoundsGate({
        now: () => new Date('2026-10-15T12:00:02.000Z'),
      });
      const decision = laterGate.authorizeCall({
        toolName: 'read_file',
        args: { target_file: 'C:/ws/proj/notes.md' },
        metadata: { securityApproval: envelope },
        capabilityTags: ['filesystem'],
      });
      expect(decision.ok).toBe(false);
      expect(decision.reason).toBe('approval-expired');
    });

    it('passes through for calls without any envelope (legacy machinery governs)', () => {
      const { gate, ledgerEvents, cards } = buildGateWithSpySinks();
      const decision = gate.authorizeCall({
        toolName: 'read_file',
        args: { target_file: 'C:/wherever/anything.txt' },
        metadata: {},
        capabilityTags: ['filesystem'],
      });
      expect(decision.ok).toBe(true);
      expect(decision.reason).toBe('no-bounds-envelope');
      expect(ledgerEvents).toHaveLength(0);
      expect(cards).toHaveLength(0);
    });

    it('passes through for legacy envelopes without resource bounds', () => {
      const { gate } = buildGateWithSpySinks();
      const legacyEnvelope = createToolSecurityBatchApprovalEnvelope({
        plan: [{ toolName: 'read_file', args: { target_file: 'C:/ws/proj/notes.md' } }],
        now: now(),
      }) as unknown as Record<string, unknown>;
      const decision = gate.authorizeCall({
        toolName: 'read_file',
        args: { target_file: 'C:/anywhere/else.txt' },
        metadata: { securityApproval: legacyEnvelope },
        capabilityTags: ['network'],
      });
      expect(decision.ok).toBe(true);
      expect(decision.reason).toBe('envelope-without-resource-bounds');
    });

    it('counts calls per envelope, not per gate', () => {
      const { gate } = buildGateWithSpySinks();
      const firstEnvelope = buildPlanEnvelope([{ toolName: 'read_file', args: {} }]);
      const secondEnvelope = buildPlanEnvelope([{ toolName: 'list_dir', args: {} }]);
      const authorizeWith = (envelope: Record<string, unknown>) => gate.authorizeCall({
        toolName: 'read_file',
        args: { target_file: 'C:/ws/proj/a.txt' },
        metadata: { securityApproval: envelope },
        capabilityTags: ['filesystem'],
      });
      // firstEnvelope: plan is read_file
      expect(authorizeWith(firstEnvelope).ok).toBe(true);
      expect(authorizeWith(firstEnvelope).ok).toBe(true);
      expect(authorizeWith(firstEnvelope).reason).toBe('bounds-call-cap-exhausted');
      // secondEnvelope: read_file is not in its plan → different failure first
      expect(authorizeWith(secondEnvelope).reason).toBe('bounds-tool-not-in-plan');
    });
  });
});
