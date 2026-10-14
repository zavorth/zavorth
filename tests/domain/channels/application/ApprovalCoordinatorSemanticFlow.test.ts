import {
  ApprovalCoordinator,
  APPROVAL_MENU_TIMEOUT_MS,
  type ApprovalCoordinatorGatewayPort,
  type ApprovalCoordinatorRunView,
} from '../../../../src/services/approvals/ApprovalCoordinator.js';
import type {
  ApprovalClassificationResult,
  IApprovalClassifier,
  SemanticDecisionInput,
  SemanticDecisionResult,
} from '../../../../src/domain/surface/application/surface-projection/interaction/SemanticApprovalClassifier.js';
import type { IRiskGovernor } from '../../../../src/domain/surface/application/approval/RiskGovernor.js';

type FakeGatewayPort = ApprovalCoordinatorGatewayPort & {
  recordedApprovals: Array<{ ref: string; options?: { choice?: string | null } }>;
  resolvedRefs: Set<string>;
};

function createFakeGateway(): FakeGatewayPort {
  const port: FakeGatewayPort = {
    recordedApprovals: [],
    resolvedRefs: new Set<string>(),
    findPendingApproval(ref) {
      return ref && !port.resolvedRefs.has(ref) ? { run: { id: 'run-1' }, approval: { id: ref } } : null;
    },
    async approve(ref, options) {
      port.recordedApprovals.push({ ref, options });
      port.resolvedRefs.add(ref);
      return { ok: true };
    },
    async reject() {
      return { ok: true };
    },
    listRuns() {
      return [] as ApprovalCoordinatorRunView[];
    },
  };
  return port;
}

function createLegacyMockClassifier(
  reply: ApprovalClassificationResult | Error,
): { classifier: IApprovalClassifier; calls: string[] } {
  const calls: string[] = [];
  const classifier: IApprovalClassifier = {
    async classify(input) {
      calls.push(input.text);
      if (reply instanceof Error) {
        throw reply;
      }
      return { intent: reply.intent, confidence: reply.confidence };
    },
  };
  return { classifier, calls };
}

function createGovernedMockClassifier(
  decide: (input: SemanticDecisionInput) => SemanticDecisionResult | Error,
): { classifier: IApprovalClassifier; calls: SemanticDecisionInput[] } {
  const calls: SemanticDecisionInput[] = [];
  const classifier: IApprovalClassifier = {
    async classify() {
      throw new Error('legacy classify must not run when classifyDecision is available');
    },
    async classifyDecision(input) {
      calls.push(input);
      const result = decide(input);
      if (result instanceof Error) {
        throw result;
      }
      return result;
    },
  };
  return { classifier, calls };
}

function governed(
  intent: SemanticDecisionResult['intent'],
  confidence: number,
): SemanticDecisionResult {
  return { intent, confidence, reasoning: `test ${intent}` };
}

describe('ApprovalCoordinator governed semantic pipeline', () => {
  describe('structured layers always win over semantics', () => {
    it('never consults the classifier for an explicit slash command', async () => {
      const { classifier, calls } = createLegacyMockClassifier({
        intent: 'approve',
        confidence: 0.99,
      });
      const coordinator = new ApprovalCoordinator(createFakeGateway(), () => 1_000_000, { classifier });
      coordinator.registerPendingMenu('slack:C-ops', ['approval-a'], { riskLevel: 'LOW' });

      const resolution = await coordinator.resolveSemanticApprovalInteraction(
        'slack:C-ops',
        '/approve approval-a session',
      );

      expect(resolution).toEqual({
        kind: 'explicit-command',
        command: { action: 'approve', ref: 'approval-a', choice: 'session' },
      });
      expect(calls).toHaveLength(0);
    });

    it('never consults the classifier for a menu ordinal', async () => {
      const { classifier, calls } = createLegacyMockClassifier({
        intent: 'approve',
        confidence: 0.99,
      });
      const coordinator = new ApprovalCoordinator(createFakeGateway(), () => 1_000_000, { classifier });
      coordinator.registerPendingMenu('slack:C-ops', ['approval-a', 'approval-b'], { riskLevel: 'LOW' });

      const resolution = await coordinator.resolveSemanticApprovalInteraction('slack:C-ops', '2');

      expect(resolution).toEqual({
        kind: 'fast-path-command',
        command: { action: 'approve', ref: 'approval-b', choice: 'once' },
      });
      expect(calls).toHaveLength(0);
    });

    it('keeps an armed "other" capture ahead of the semantic layer', async () => {
      const { classifier } = createLegacyMockClassifier({ intent: 'approve', confidence: 0.99 });
      const coordinator = new ApprovalCoordinator(createFakeGateway(), () => 1_000_000, { classifier });
      coordinator.registerPendingMenu('slack:C-ops', ['approval-a'], { riskLevel: 'LOW' });
      coordinator.resolveApprovalInteraction('slack:C-ops', 'other');

      const resolution = await coordinator.resolveSemanticApprovalInteraction(
        'slack:C-ops',
        'hold on, change the target first',
      );

      expect(resolution).toEqual({
        kind: 'other-context',
        userText: 'hold on, change the target first',
        refList: ['approval-a'],
      });
    });
  });

  describe('governed free-text decisions', () => {
    it('accepts a confident APPROVE at LOW risk as a single-use semantic command', async () => {
      const { classifier } = createGovernedMockClassifier(() => governed('APPROVE', 0.95));
      const gateway = createFakeGateway();
      const coordinator = new ApprovalCoordinator(gateway, () => 1_000_000, { classifier });
      coordinator.registerPendingMenu('slack:C-ops', ['approval-a'], { riskLevel: 'LOW' });

      const resolution = await coordinator.resolveSemanticApprovalInteraction('slack:C-ops', 'sim, pode rodar');

      expect(resolution).toEqual({
        kind: 'semantic-command',
        command: { action: 'approve', ref: 'approval-a', choice: 'once' },
      });
      expect(coordinator.hasLivePendingMenu('slack:C-ops')).toBe(false);
    });

    it('accepts a confident REJECT at MEDIUM risk and consumes the menu', async () => {
      const { classifier } = createGovernedMockClassifier(() => governed('REJECT', 0.95));
      const coordinator = new ApprovalCoordinator(createFakeGateway(), () => 1_000_000, { classifier });
      coordinator.registerPendingMenu('slack:C-ops', ['approval-a'], { riskLevel: 'MEDIUM' });

      const resolution = await coordinator.resolveSemanticApprovalInteraction('slack:C-ops', 'nao, deixa quieto');

      expect(resolution).toEqual({
        kind: 'semantic-command',
        command: { action: 'deny', ref: 'approval-a', choice: 'once' },
      });
      expect(coordinator.hasLivePendingMenu('slack:C-ops')).toBe(false);
    });

    it('accepts a free-text REJECT even at HIGH risk because denying is always safe', async () => {
      const { classifier } = createGovernedMockClassifier(() => governed('REJECT', 0.9));
      const coordinator = new ApprovalCoordinator(createFakeGateway(), () => 1_000_000, { classifier });
      coordinator.registerPendingMenu('slack:C-ops', ['approval-a'], { riskLevel: 'HIGH' });

      const resolution = await coordinator.resolveSemanticApprovalInteraction('slack:C-ops', 'cancela isso');

      expect(resolution).toEqual({
        kind: 'semantic-command',
        command: { action: 'deny', ref: 'approval-a', choice: 'once' },
      });
      expect(coordinator.hasLivePendingMenu('slack:C-ops')).toBe(false);
    });

    it('forwards the proposed scope to the governor which clamps the grant to once', async () => {
      const { classifier } = createGovernedMockClassifier(() => ({
        intent: 'APPROVE',
        confidence: 0.95,
        reasoning: 'session grant proposed',
        scope: 'session',
      }));
      const coordinator = new ApprovalCoordinator(createFakeGateway(), () => 1_000_000, { classifier });
      coordinator.registerPendingMenu('slack:C-ops', ['approval-a'], { riskLevel: 'LOW' });

      const resolution = await coordinator.resolveSemanticApprovalInteraction('slack:C-ops', 'pode rodar sempre nessa sessao');

      expect(resolution).toEqual({
        kind: 'semantic-command',
        command: { action: 'approve', ref: 'approval-a', choice: 'once' },
      });
    });

    it('executes the semantic command through the same gateway decision path', async () => {
      const { classifier } = createGovernedMockClassifier(() => governed('APPROVE', 0.95));
      const gateway = createFakeGateway();
      const coordinator = new ApprovalCoordinator(gateway, () => 1_000_000, { classifier });
      coordinator.registerPendingMenu('slack:C-ops', ['approval-a'], { riskLevel: 'LOW' });

      const resolution = await coordinator.resolveSemanticApprovalInteraction('slack:C-ops', 'go ahead');
      expect(resolution.kind).toBe('semantic-command');
      if (resolution.kind !== 'semantic-command') {
        throw new Error('unreachable');
      }

      await coordinator.executeApprovalDecision({
        command: resolution.command,
        surface: 'slack',
        sessionId: 'slack:C-ops',
      });

      expect(gateway.recordedApprovals).toEqual([
        { ref: 'approval-a', options: { choice: 'once', surface: 'slack', sessionId: 'slack:C-ops' } },
      ]);
    });

    it('feeds structured approval context to a governed classifier', async () => {
      const { classifier, calls } = createGovernedMockClassifier(() => governed('APPROVE', 0.95));
      const coordinator = new ApprovalCoordinator(createFakeGateway(), () => 1_000_000, { classifier });
      coordinator.registerPendingApproval({
        sessionId: 'slack:C-ops',
        ref: 'approval-a',
        title: 'run npm install',
        risk: 'low',
      });
      coordinator.registerPendingMenu('slack:C-ops', ['approval-a'], { riskLevel: 'LOW' });

      await coordinator.resolveSemanticApprovalInteraction('slack:C-ops', 'yes');

      expect(calls).toHaveLength(1);
      expect(calls[0]).toMatchObject({
        text: 'yes',
        approvalId: 'approval-a',
        approvalTitle: 'run npm install',
        riskLevel: 'LOW',
      });
      expect(calls[0]?.scopeOptions).toContain('once');
    });

    it('falls back to the legacy classify contract when classifyDecision is absent', async () => {
      const { classifier, calls } = createLegacyMockClassifier({ intent: 'deny', confidence: 0.95 });
      const coordinator = new ApprovalCoordinator(createFakeGateway(), () => 1_000_000, { classifier });
      coordinator.registerPendingMenu('slack:C-ops', ['approval-a'], { riskLevel: 'LOW' });

      const resolution = await coordinator.resolveSemanticApprovalInteraction('slack:C-ops', 'nope, cancela');

      expect(resolution).toEqual({
        kind: 'semantic-command',
        command: { action: 'deny', ref: 'approval-a', choice: 'once' },
      });
      expect(calls).toEqual(['nope, cancela']);
    });
  });

  describe('RiskGovernor containment', () => {
    it('refuses free-text inference outright for HIGH risk and keeps the menu alive', async () => {
      const { classifier } = createGovernedMockClassifier(() => governed('APPROVE', 0.99));
      const coordinator = new ApprovalCoordinator(createFakeGateway(), () => 1_000_000, { classifier });
      coordinator.registerPendingMenu('slack:C-ops', ['approval-a'], { riskLevel: 'HIGH' });

      const resolution = await coordinator.resolveSemanticApprovalInteraction('slack:C-ops', 'yes, do it');

      expect(resolution).toMatchObject({ kind: 'semantic-clarification' });
      if (resolution.kind === 'semantic-clarification') {
        expect(resolution.reason).toContain('button');
        expect(resolution.refList).toEqual(['approval-a']);
      }
      expect(coordinator.hasLivePendingMenu('slack:C-ops')).toBe(true);
    });

    it('fails closed on unrecorded risk by reading it from the coalescing group', async () => {
      const { classifier } = createGovernedMockClassifier(() => governed('APPROVE', 0.99));
      const coordinator = new ApprovalCoordinator(createFakeGateway(), () => 1_000_000, { classifier });
      coordinator.registerPendingApproval({
        sessionId: 'slack:C-ops',
        ref: 'approval-a',
        title: 'run npm install',
        risk: 'high',
      });
      coordinator.registerPendingMenu('slack:C-ops', ['approval-a']);

      const resolution = await coordinator.resolveSemanticApprovalInteraction('slack:C-ops', 'yes, go');

      expect(resolution.kind).toBe('semantic-clarification');
      expect(coordinator.hasLivePendingMenu('slack:C-ops')).toBe(true);
    });

    it('rejects a low-confidence proposal and asks for structured clarification', async () => {
      const { classifier } = createGovernedMockClassifier(() => governed('APPROVE', 0.5));
      const coordinator = new ApprovalCoordinator(createFakeGateway(), () => 1_000_000, { classifier });
      coordinator.registerPendingMenu('slack:C-ops', ['approval-a'], { riskLevel: 'LOW' });

      const resolution = await coordinator.resolveSemanticApprovalInteraction('slack:C-ops', 'probably?');

      expect(resolution.kind).toBe('semantic-clarification');
      expect(coordinator.hasLivePendingMenu('slack:C-ops')).toBe(true);
    });

    it('honours an injected governor over the default one', async () => {
      const refusingGovernor: IRiskGovernor = {
        evaluate: () => ({ allowed: false, requiredScope: null, reason: 'refused by test governor' }),
      };
      const { classifier } = createGovernedMockClassifier(() => governed('APPROVE', 0.95));
      const coordinator = new ApprovalCoordinator(createFakeGateway(), () => 1_000_000, {
        classifier,
        riskGovernor: refusingGovernor,
      });
      coordinator.registerPendingMenu('slack:C-ops', ['approval-a'], { riskLevel: 'LOW' });

      const resolution = await coordinator.resolveSemanticApprovalInteraction('slack:C-ops', 'yes');

      expect(resolution).toMatchObject({
        kind: 'semantic-clarification',
        reason: 'refused by test governor',
      });
    });
  });

  describe('INQUIRY and UNKNOWN keep the menu alive', () => {
    it('routes an INQUIRY to the agent answer flow without consuming the menu', async () => {
      const { classifier } = createGovernedMockClassifier(() => governed('INQUIRY', 0.99));
      const coordinator = new ApprovalCoordinator(createFakeGateway(), () => 1_000_000, { classifier });
      coordinator.registerPendingMenu('slack:C-ops', ['approval-a'], { riskLevel: 'LOW' });

      const resolution = await coordinator.resolveSemanticApprovalInteraction(
        'slack:C-ops',
        'what exactly will this run?',
      );

      expect(resolution).toMatchObject({
        kind: 'semantic-inquiry',
        userText: 'what exactly will this run?',
        refList: ['approval-a'],
      });
      expect(coordinator.hasLivePendingMenu('slack:C-ops')).toBe(true);
    });

    it('asks for structured clarification on UNKNOWN intent while keeping the menu alive', async () => {
      const { classifier } = createGovernedMockClassifier(() => governed('UNKNOWN', 0.2));
      const coordinator = new ApprovalCoordinator(createFakeGateway(), () => 1_000_000, { classifier });
      coordinator.registerPendingMenu('slack:C-ops', ['approval-a'], { riskLevel: 'LOW' });

      const resolution = await coordinator.resolveSemanticApprovalInteraction('slack:C-ops', 'lol');

      expect(resolution).toMatchObject({
        kind: 'semantic-clarification',
        userText: 'lol',
        refList: ['approval-a'],
      });
      expect(coordinator.hasLivePendingMenu('slack:C-ops')).toBe(true);
    });

    it('fails closed to clarification when the classifier throws', async () => {
      const { classifier } = createGovernedMockClassifier(() => new Error('llm down'));
      const coordinator = new ApprovalCoordinator(createFakeGateway(), () => 1_000_000, { classifier });
      coordinator.registerPendingMenu('slack:C-ops', ['approval-a'], { riskLevel: 'LOW' });

      const resolution = await coordinator.resolveSemanticApprovalInteraction('slack:C-ops', 'yes?');

      expect(resolution.kind).toBe('semantic-clarification');
      expect(coordinator.hasLivePendingMenu('slack:C-ops')).toBe(true);
    });
  });

  describe('live-pendency gate and inert runtime', () => {
    it('never classifies prose when no live pending menu exists', async () => {
      const { classifier, calls } = createLegacyMockClassifier({ intent: 'approve', confidence: 0.99 });
      const coordinator = new ApprovalCoordinator(createFakeGateway(), () => 1_000_000, { classifier });

      const resolution = await coordinator.resolveSemanticApprovalInteraction('slack:C-ops', 'yes');

      expect(resolution).toEqual({ kind: 'free-prose' });
      expect(calls).toHaveLength(0);
    });

    it('stays agent-owned (free prose) when no classifier is injected', async () => {
      const coordinator = new ApprovalCoordinator(createFakeGateway(), () => 1_000_000);
      coordinator.registerPendingMenu('slack:C-ops', ['approval-a'], { riskLevel: 'LOW' });

      const resolution = await coordinator.resolveSemanticApprovalInteraction('slack:C-ops', 'yes, go');

      expect(resolution).toEqual({ kind: 'free-prose' });
      expect(coordinator.hasLivePendingMenu('slack:C-ops')).toBe(true);
    });

    it('decides nothing when the menu expires while the classification is in flight', async () => {
      let nowMs = 1_000_000;
      const { classifier } = createGovernedMockClassifier(() => {
        nowMs += APPROVAL_MENU_TIMEOUT_MS;
        return governed('APPROVE', 0.95);
      });
      const coordinator = new ApprovalCoordinator(createFakeGateway(), () => nowMs, { classifier });
      coordinator.registerPendingMenu('slack:C-ops', ['approval-a'], { riskLevel: 'LOW' });

      const resolution = await coordinator.resolveSemanticApprovalInteraction('slack:C-ops', 'yes, do it');

      expect(resolution).toEqual({ kind: 'free-prose' });
    });
  });
});
