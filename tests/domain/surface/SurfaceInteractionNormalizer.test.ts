import {
  isPermissionDecisionEvent,
  isUndoEvent,
  parseSurfaceInteraction,
  parseSurfaceInteractionAsync,
  toPermissionApprovalArgs,
} from '../../../src/domain/surface/application/surface-projection/interaction/parseSurfaceInteraction.js';
import { SemanticApprovalClassifier } from '../../../src/domain/surface/application/surface-projection/interaction/SemanticApprovalClassifier.js';
import { SEMANTIC_INTERACTION_CONTRACT_VERSION } from '../../../src/domain/surface/application/surface-projection/interaction/SemanticInteractionContract.js';
import { type LLMAdapter } from '../../../src/domain/providers/infrastructure/adapters/LLMAdapterContract.js';

const TASK_ID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';

describe('SurfaceInteractionNormalizer (F4)', () => {
  it('parses modern task callbacks once/session/always/deny', () => {
    for (const choice of ['once', 'session', 'always', 'deny'] as const) {
      const event = parseSurfaceInteraction({
        surface: 'telegram',
        raw: `task:${choice}:${TASK_ID}`,
        kindHint: 'callback',
      });
      expect(event?.version).toBe(SEMANTIC_INTERACTION_CONTRACT_VERSION);
      expect(event?.kind).toBe('callback');
      expect(event?.choice).toBe(choice);
      expect(event?.approvalId).toBe(TASK_ID);
      expect(event?.controlId).toBe('agent-permission-choices');
      expect(isPermissionDecisionEvent(event!)).toBe(true);
      expect(toPermissionApprovalArgs(event!)?.choice).toBe(choice);
    }
  });

  it('parses legacy task:approve as once and task:reject as deny', () => {
    const approve = parseSurfaceInteraction({
      surface: 'telegram',
      raw: `task:approve:${TASK_ID}`,
      kindHint: 'callback',
    });
    expect(approve?.choice).toBe('once');
    expect(approve?.metadata?.legacyCallback).toBe(true);

    const reject = parseSurfaceInteraction({
      surface: 'telegram',
      raw: `task:reject:${TASK_ID}`,
      kindHint: 'callback',
    });
    expect(reject?.choice).toBe('deny');
    expect(reject?.action).toBe('reject');
  });

  it('parses task:undo callbacks', () => {
    const event = parseSurfaceInteraction({
      surface: 'telegram',
      raw: `task:undo:${TASK_ID}`,
      kindHint: 'callback',
    });
    expect(isUndoEvent(event!)).toBe(true);
    expect(event?.approvalId).toBe(TASK_ID);
    expect(toPermissionApprovalArgs(event!)).toBeNull();
  });

  it('parses slash /approve and /reject', () => {
    const once = parseSurfaceInteraction({
      surface: 'cli',
      raw: `/approve ${TASK_ID} once`,
      kindHint: 'text',
    });
    expect(once?.kind).toBe('slash');
    expect(once?.choice).toBe('once');
    expect(once?.approvalId).toBe(TASK_ID);

    const session = parseSurfaceInteraction({
      surface: 'telegram',
      raw: `/approve ${TASK_ID} session`,
    });
    expect(session?.choice).toBe('session');

    const reject = parseSurfaceInteraction({
      surface: 'cli',
      raw: `/reject ${TASK_ID}`,
    });
    expect(reject?.choice).toBe('deny');
    expect(reject?.action).toBe('reject');
  });

  it('accepts /deny as an exact synonym of /reject', () => {
    const viaReject = parseSurfaceInteraction({
      surface: 'telegram',
      raw: `/reject ${TASK_ID}`,
      kindHint: 'text',
    });
    const viaDeny = parseSurfaceInteraction({
      surface: 'telegram',
      raw: `/deny ${TASK_ID}`,
      kindHint: 'text',
    });
    expect(viaDeny?.kind).toBe(viaReject?.kind);
    expect(viaDeny?.choice).toBe('deny');
    expect(viaDeny?.action).toBe(viaReject?.action);
    expect(viaDeny?.approvalId).toBe(TASK_ID);
  });

  it('parses bare approve/reject commands (CLI style)', () => {
    const event = parseSurfaceInteraction({
      surface: 'cli',
      raw: `approve ${TASK_ID} always`,
      kindHint: 'text',
    });
    expect(event?.kind).toBe('command');
    expect(event?.choice).toBe('always');
  });

  it('parses API JSON and kv choice payloads', () => {
    const json = parseSurfaceInteraction({
      surface: 'desktop',
      raw: JSON.stringify({ choice: 'session', approvalId: TASK_ID }),
      kindHint: 'api',
    });
    expect(json?.kind).toBe('api_choice');
    expect(json?.choice).toBe('session');
    expect(json?.approvalId).toBe(TASK_ID);

    const short = parseSurfaceInteraction({
      surface: 'web',
      raw: `once ${TASK_ID}`,
      kindHint: 'api',
    });
    expect(short?.choice).toBe('once');
    expect(short?.approvalId).toBe(TASK_ID);
  });

  it('parses numbered replies when options provided', () => {
    const event = parseSurfaceInteraction({
      surface: 'whatsapp',
      raw: '2',
      kindHint: 'text',
      numberedOptions: ['once', 'session', 'always', 'deny'],
    });
    expect(event?.kind).toBe('numbered_reply');
    expect(event?.choice).toBe('session');
    expect(event?.optionId).toBe('session');
  });

  it('returns unknown for noise (not null)', () => {
    const event = parseSurfaceInteraction({
      surface: 'telegram',
      raw: 'hello world',
    });
    expect(event?.kind).toBe('unknown');
    expect(event?.action).toBe('unknown');
    expect(isPermissionDecisionEvent(event!)).toBe(false);
  });

  it('returns null for empty input', () => {
    expect(parseSurfaceInteraction({ surface: 'cli', raw: '   ' })).toBeNull();
  });

  it('N inputs map to same once choice (interaction matrix)', () => {
    const inputs = [
      { surface: 'telegram', raw: `task:once:${TASK_ID}`, kindHint: 'callback' as const },
      { surface: 'telegram', raw: `task:approve:${TASK_ID}`, kindHint: 'callback' as const },
      { surface: 'cli', raw: `/approve ${TASK_ID} once`, kindHint: 'text' as const },
      { surface: 'cli', raw: `approve ${TASK_ID} once`, kindHint: 'text' as const },
      {
        surface: 'desktop',
        raw: JSON.stringify({ choice: 'once', approvalId: TASK_ID }),
        kindHint: 'api' as const,
      },
      { surface: 'web', raw: `once ${TASK_ID}`, kindHint: 'api' as const },
    ];

    for (const input of inputs) {
      const event = parseSurfaceInteraction(input);
      const args = toPermissionApprovalArgs(event!);
      expect(args).toEqual({ taskId: TASK_ID, choice: 'once' });
    }
  });

  describe('Semantic Approval Classification & Async Interaction (Pillar 1)', () => {
    it('clamps a confident free-text session request to a single-use once', async () => {
      const mockLlm: LLMAdapter = {
        complete: jest.fn().mockResolvedValue(
          JSON.stringify({ intent: 'APPROVE', confidence: 0.95, reasoning: 'go' }),
        ),
      } as unknown as LLMAdapter;
      const classifier = new SemanticApprovalClassifier(mockLlm);

      const event = await parseSurfaceInteractionAsync(
        {
          surface: 'telegram',
          raw: 'pode rodar sempre nessa sessao',
          metadata: { approvalId: TASK_ID, riskLevel: 'LOW', preferredScope: 'session' },
        },
        classifier,
      );

      // Governed pipeline: whatever scope the free text proposed, the
      // RiskGovernor clamps the grant to a single-use 'once'.
      expect(event?.action).toBe('approve');
      expect(event?.choice).toBe('once');
      expect(event?.metadata?.intent).toBe('APPROVE');
    });

    it('classifies multilingual natural approval and maps to permission event', async () => {
      const mockLlm: LLMAdapter = {
        complete: jest.fn().mockResolvedValue(
          JSON.stringify({ intent: 'APPROVE', confidence: 0.95, reasoning: 'go' }),
        ),
      } as unknown as LLMAdapter;
      const classifier = new SemanticApprovalClassifier(mockLlm);

      // English natural approve
      const enEvent = await parseSurfaceInteractionAsync(
        {
          surface: 'telegram',
          raw: 'yes please proceed and run it',
          metadata: { approvalId: TASK_ID, riskLevel: 'LOW' },
        },
        classifier,
      );
      expect(enEvent?.action).toBe('approve');
      expect(enEvent?.choice).toBe('once');
      expect(enEvent?.approvalId).toBe(TASK_ID);
      expect(enEvent?.metadata?.intent).toBe('APPROVE');

      // Portuguese natural approve
      const ptEvent = await parseSurfaceInteractionAsync(
        {
          surface: 'whatsapp',
          raw: 'sim pode aprovar',
          metadata: { approvalId: TASK_ID, riskLevel: 'LOW' },
        },
        classifier,
      );
      expect(ptEvent?.action).toBe('approve');
      expect(ptEvent?.choice).toBe('once');
      expect(ptEvent?.approvalId).toBe(TASK_ID);
    });

    it('classifies natural denial and maps to rejection event', async () => {
      const mockLlm: LLMAdapter = {
        complete: jest.fn().mockResolvedValue(
          JSON.stringify({ intent: 'REJECT', confidence: 0.95, directives: [] }),
        ),
      } as unknown as LLMAdapter;
      const classifier = new SemanticApprovalClassifier(mockLlm);

      const enDeny = await parseSurfaceInteractionAsync(
        {
          surface: 'slack',
          raw: 'no stop and cancel this immediately',
          metadata: { approvalId: TASK_ID },
        },
        classifier,
      );
      expect(enDeny?.action).toBe('reject');
      expect(enDeny?.choice).toBe('deny');
      expect(enDeny?.approvalId).toBe(TASK_ID);
      expect(enDeny?.metadata?.intent).toBe('REJECT');

      const ptDeny = await parseSurfaceInteractionAsync(
        {
          surface: 'telegram',
          raw: 'nao pode rejeitar',
          metadata: { approvalId: TASK_ID },
        },
        classifier,
      );
      expect(ptDeny?.action).toBe('reject');
      expect(ptDeny?.choice).toBe('deny');
    });

    it('classifies deferral intent and marks status deferred', async () => {
      const mockLlm: LLMAdapter = {
        complete: jest.fn().mockResolvedValue(
          JSON.stringify({ intent: 'INQUIRY', confidence: 0.9, directives: [] }),
        ),
      } as unknown as LLMAdapter;
      const classifier = new SemanticApprovalClassifier(mockLlm);

      const deferEvent = await parseSurfaceInteractionAsync(
        {
          surface: 'telegram',
          raw: 'wait pause this for later',
          metadata: { approvalId: TASK_ID },
        },
        classifier,
      );
      expect(deferEvent?.action).toBe('unknown');
      expect(deferEvent?.choice).toBeNull();
      expect(deferEvent?.metadata?.status).toBe('deferred');
      expect(deferEvent?.metadata?.intent).toBe('INQUIRY');
    });

    it('classifies change-request replies as INQUIRY and extracts the steering directives', async () => {
      const mockLlm: LLMAdapter = {
        complete: jest.fn().mockResolvedValue(
          JSON.stringify({
            intent: 'INQUIRY',
            confidence: 0.9,
            reasoning: 'user asked for changes instead of deciding',
            directives: ['change the timeout and modify port'],
          }),
        ),
      } as unknown as LLMAdapter;
      const classifier = new SemanticApprovalClassifier(mockLlm);

      const steerEvent = await parseSurfaceInteractionAsync(
        {
          surface: 'telegram',
          raw: 'change the timeout and modify port',
          metadata: { approvalId: TASK_ID },
        },
        classifier,
      );
      // Governed pipeline: a change request is an INQUIRY — undecided, the
      // menu stays live for the agent answer flow.
      expect(steerEvent?.metadata?.status).toBe('deferred');
      expect(steerEvent?.metadata?.intent).toBe('INQUIRY');
      // The steering directives ride the governed classifier result.
      const direct = await classifier.classifyDecision({
        text: 'change the timeout and modify port',
      });
      expect(direct.intent).toBe('INQUIRY');
      expect(direct.directives).toEqual(['change the timeout and modify port']);
    });

    it('returns an UNKNOWN clarification event when confidence is below governor grade', async () => {
      const mockLlm: LLMAdapter = {
        complete: jest.fn().mockResolvedValue(
          JSON.stringify({
            intent: 'UNKNOWN',
            confidence: 0.1,
            reasoning: 'noise',
          }),
        ),
      } as unknown as LLMAdapter;
      const classifier = new SemanticApprovalClassifier(mockLlm);

      const noiseEvent = await parseSurfaceInteractionAsync(
        {
          surface: 'telegram',
          raw: 'banana pancake strawberry',
          metadata: { approvalId: TASK_ID },
        },
        classifier,
      );
      expect(noiseEvent?.kind).toBe('unknown');
      expect(noiseEvent?.action).toBe('unknown');
      expect(noiseEvent?.metadata?.clarificationNeeded).toBe(true);
      expect(noiseEvent?.metadata?.intent).toBe('UNKNOWN');
    });

    it('immediately bypasses classifier for structured inputs (callbacks, numbered, slash)', async () => {
      const mockClassifier = {
        classifyDecision: jest.fn(),
      };

      const callbackEvent = await parseSurfaceInteractionAsync(
        {
          surface: 'telegram',
          raw: `task:once:${TASK_ID}`,
          kindHint: 'callback',
        },
        mockClassifier as never,
      );
      expect(callbackEvent?.kind).toBe('callback');
      expect(mockClassifier.classifyDecision).not.toHaveBeenCalled();

      const numberedEvent = await parseSurfaceInteractionAsync(
        {
          surface: 'whatsapp',
          raw: '1',
          numberedOptions: ['once', 'session', 'always', 'deny'],
        },
        mockClassifier as never,
      );
      expect(numberedEvent?.kind).toBe('numbered_reply');
      expect(mockClassifier.classifyDecision).not.toHaveBeenCalled();
    });
  });
});

