import { RiskPolicyPostureService } from '../../../../domain/security/RiskPolicyPostureService.js';
import { VoiceSensitiveActionAuthorizationService, type VoiceAuthorizationLlmPort } from '../../../../domain/channels/voice/VoiceSensitiveActionAuthorizationService.js';
import { getRuntimeCompositionRoot } from '../agent/RuntimeCompositionRoot.js';
import { logger } from '../../../../logger.js';
import { type ZavorthActionHandlerInput, type ZavorthActionResult } from './ZavorthActionContracts.js';

const servicesByRoot = new Map<string, VoiceSensitiveActionAuthorizationService>();

function resolveVoiceLlmPort(): VoiceAuthorizationLlmPort | undefined {
  try {
    const llm = getRuntimeCompositionRoot().getLlmRuntimeService();
    return {
      chat: async (messages) => {
        const res = await llm.chat(messages);
        return { content: res.content ?? '' };
      },
    };
  } catch (error: unknown) {
    logger.debug('[VoiceAuthorization] Failed resolving LLM runtime port', error);
    return undefined;
  }
}

function result(input: Omit<ZavorthActionResult, 'actionId' | 'operation'> & { actionId: string; operation: ZavorthActionResult['operation'] }): ZavorthActionResult {
  return input;
}

export async function voiceSensitiveAuthorizationHandler(input: ZavorthActionHandlerInput): Promise<ZavorthActionResult> {
  const root = input.root;
  const posture = new RiskPolicyPostureService({ projectRoot: root });
  let service = servicesByRoot.get(root);
  if (!service) {
    service = new VoiceSensitiveActionAuthorizationService({
      postureSource: posture,
      audit: posture.getAuditLedger(),
      llmRuntime: resolveVoiceLlmPort(),
    });
    servicesByRoot.set(root, service);
  }
  const category = String(input.args.category || '').trim() as never;

  if (input.operation === 'action.status') {
    const pending = service.listPending();
    return result({
      ok: true,
      actionId: input.actionId,
      operation: input.operation,
      status: 'ok',
      summary: `${pending.length} voice authorization challenge(s) pending.`,
      lines: pending.map((challenge) => `${challenge.challengeId}: ${challenge.prompt}`),
      data: { pending },
    });
  }

  if (input.operation === 'action.preview') {
    const prepared = service.prepare({
      category,
      actionSummary: String(input.args.actionSummary || input.args.action || '').trim(),
      target: String(input.args.target || '').trim(),
      amount: input.args.amount ? String(input.args.amount) : null,
      actorId: input.actorId || null,
      sourceSurface: input.sourceSurface || 'voice',
      locale: input.args.locale ? String(input.args.locale) : null,
    });
    return result({
      ok: prepared.ok,
      actionId: input.actionId,
      operation: input.operation,
      status: prepared.status === 'blocked' ? 'blocked' : 'preview',
      summary: prepared.summary,
      lines: [prepared.reason, prepared.challenge?.prompt || 'No challenge created.'],
      data: { challenge: prepared.challenge },
    });
  }

  if (input.operation !== 'action.apply') {
    return result({ ok: false, actionId: input.actionId, operation: input.operation, status: 'blocked', summary: 'Unsupported voice authorization operation.', lines: [input.operation] });
  }

  const rawDecision = String(input.args.decision || '').trim().toLowerCase();
  const decision = rawDecision === 'accept' || rawDecision === 'reject' ? rawDecision : undefined;
  const confirmation = await service.confirmAsync({
    challengeId: String(input.args.challengeId || '').trim(),
    confirmationText: String(input.args.confirmationText || input.args.text || '').trim(),
    decision,
    actorId: input.actorId || null,
    sourceSurface: input.sourceSurface || 'voice',
  });
  return result({
    ok: confirmation.ok,
    actionId: input.actionId,
    operation: input.operation,
    status: confirmation.status === 'accepted' ? 'applied' : confirmation.status === 'ambiguous' ? 'approval_required' : confirmation.status === 'blocked' ? 'blocked' : 'not_found',
    summary: confirmation.summary,
    lines: [confirmation.reason, confirmation.authorizationToken ? `Authorization token: ${confirmation.authorizationToken}` : 'No authorization token issued.'],
    data: { challenge: confirmation.challenge, authorizationToken: confirmation.authorizationToken },
  });
}
