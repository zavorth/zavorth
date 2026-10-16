/**
 * Ingress pipeline steps for the central channel runtime.
 *
 * Pure, explicitly-parameterized stages of the canonical-event ingress:
 * trigger-policy and actor-access guards, served-profile RBAC, session
 * context assembly (affinity, interaction mode, lineage), actor command
 * interception, persona mention/pipeline routing and the provider
 * interview commands. The runtime facade orchestrates these in the
 * original order; every stage returns a skip result or null.
 */

import { v4 as uuidv4 } from 'uuid';
import { resolveChannelSurfaceOps } from '../../application/surface-ports/ChannelSurfaceOpsResolver.js';
import { defaultChannelGatewayRegistry } from '../../../../gateways/ChannelGatewayRegistry.js';
import { ProviderInterviewService } from '../../../../domain/providers/infrastructure/interview/ProviderInterviewService.js';
import { PersonaPipelineExecutor } from '../../../../runtime/agent/roster/PersonaPipelineExecutor.js';
import type { TriggerPolicyService } from '../../../../application/actors/TriggerPolicyService.js';
import type { ActorAccessService } from '../../../../application/actors/ActorAccessService.js';
import type { ActorCommandDispatcher } from '../../../../application/actors/ActorCommandDispatcher.js';
import type { PersonaRegistryService } from '../../../../runtime/agent/roster/PersonaRegistryService.js';
import type { PersonaTaskRunner } from '../../../../runtime/agent/roster/PersonaTaskRunnerContract.js';
import type { SurfaceRenderTarget } from '../../../../contracts/surface/SurfaceResponseContract.js';
import type {
  CanonicalAgentResponse,
  CanonicalActorIdentity,
  CanonicalChannelEvent,
  CanonicalChannelMessage,
  CanonicalEventDispatchResult,
  ChannelDeliveryReceipt,
  ChannelSessionContext,
  SessionInteractionMode,
  SessionLineageMeta,
} from './CentralChannelRuntimeContract.js';

type SendReplyFn = (
  session: ChannelSessionContext,
  response: CanonicalAgentResponse,
) => Promise<ChannelDeliveryReceipt>;

export function evaluateIngressTriggerPolicy(
  event: CanonicalChannelEvent,
  triggerPolicyService: TriggerPolicyService | null,
): { skip: CanonicalEventDispatchResult | null; processedMessage: CanonicalChannelMessage } {
  let processedMessage = event.message;
  if (triggerPolicyService && event.message.text) {
    const isDm = event.metadata?.isGroup === false;
    const isBot = Boolean(event.metadata?.isBot);
    const evalResult = triggerPolicyService.evaluateMessage({
      surface: event.surface,
      chatId: event.chatId,
      text: event.message.text,
      isOtherBot: isBot,
      isDirectMessage: isDm,
    });

    if (!evalResult.shouldTrigger) {
      return {
        skip: {
          handled: false,
          status: 'skipped',
          error: evalResult.reason,
        },
        processedMessage,
      };
    }

    if (evalResult.processedText !== event.message.text) {
      processedMessage = {
        ...event.message,
        text: evalResult.processedText,
      };
    }
  }
  return { skip: null, processedMessage };
}

export function evaluateIngressActorAccess(
  event: CanonicalChannelEvent,
  actor: CanonicalActorIdentity,
  actorAccessService: ActorAccessService | null,
): CanonicalEventDispatchResult | null {
  if (!actorAccessService) {
    return null;
  }
  const accessDecision = actorAccessService.evaluateAccess({
    surface: event.surface,
    platformActorRef: actor.channelUserId,
    action: 'message',
  });

  if (accessDecision.decision === 'deny') {
    return {
      handled: false,
      status: 'skipped',
      error: accessDecision.reason,
    };
  }
  return null;
}

export function evaluateIngressProfilePolicy(
  event: CanonicalChannelEvent,
  profileId: string,
): CanonicalEventDispatchResult | null {
  const profile = defaultChannelGatewayRegistry.resolveServedProfile(profileId);
  if (!profile) {
    return {
      handled: false,
      status: 'skipped',
      error: `Served profile "${profileId}" is not registered in gateway registry.`,
    };
  }

  if (profile.allowedChannels && profile.allowedChannels.length > 0) {
    const allowed = profile.allowedChannels.map((c) => String(c).trim().toLowerCase());
    if (!allowed.includes(String(event.channelId || '').trim().toLowerCase())) {
      return {
        handled: false,
        status: 'skipped',
        error: `Channel "${event.channelId}" is not permitted for profile "${profile.id}" by RBAC policy.`,
      };
    }
  }
  return null;
}

export interface IngressSessionContextBundle {
  sessionId: string;
  session: ChannelSessionContext;
  affinity: string | null;
}

export function buildIngressSessionContext(
  event: CanonicalChannelEvent,
  actor: CanonicalActorIdentity,
  profileId: string,
): IngressSessionContextBundle {
  const affinity = (
    (typeof event.sessionAffinity === 'string' && event.sessionAffinity.trim().length > 0
      ? event.sessionAffinity.trim()
      : null)
    || (typeof event.metadata?.sessionAffinity === 'string' && (event.metadata.sessionAffinity as string).trim().length > 0
      ? (event.metadata.sessionAffinity as string).trim()
      : null)
    || (typeof event.metadata?.affinityId === 'string' && (event.metadata.affinityId as string).trim().length > 0
      ? (event.metadata.affinityId as string).trim()
      : null)
  );

  const sessionId = affinity || buildSessionKey(event.channelId, event.chatId, event.threadId, profileId);

  const rawMode = event.metadata?.interactionMode;
  const interactionMode: SessionInteractionMode =
    typeof rawMode === 'string' &&
    ['interactive', 'autonomous', 'supervised', 'read_only', 'paired_companion'].includes(rawMode)
      ? (rawMode as SessionInteractionMode)
      : 'interactive';

  const rawLineage = event.metadata?.lineage as Record<string, unknown> | undefined;
  const lineage: SessionLineageMeta | null =
    rawLineage && typeof rawLineage === 'object'
      ? {
          rootSessionId: String(rawLineage.rootSessionId || sessionId),
          parentSessionId: rawLineage.parentSessionId ? String(rawLineage.parentSessionId) : null,
          lineageDepth: Number(rawLineage.lineageDepth || 0),
          forkTurnIndex: typeof rawLineage.forkTurnIndex === 'number' ? rawLineage.forkTurnIndex : null,
          branchReason: rawLineage.branchReason ? String(rawLineage.branchReason) : null,
          spawnedAt: String(rawLineage.spawnedAt || new Date().toISOString()),
        }
      : null;

  const session: ChannelSessionContext = {
    sessionId,
    channelId: event.channelId,
    profileId,
    connectionId: event.connectionId ?? null,
    actor,
    chatId: event.chatId,
    threadId: event.threadId ?? null,
    sessionAffinity: affinity ?? sessionId,
    interactionMode,
    lineage,
  };

  return { sessionId, session, affinity };
}

export async function tryDispatchIngressActorCommand(input: {
  actorCommandDispatcher: ActorCommandDispatcher | null;
  processedMessage: CanonicalChannelMessage;
  actor: CanonicalActorIdentity;
  event: CanonicalChannelEvent;
  surfaceLocale: string | null;
  session: ChannelSessionContext;
  sendReply: SendReplyFn;
  mapChannelToRenderTarget: (channelId: string) => SurfaceRenderTarget;
}): Promise<CanonicalEventDispatchResult | null> {
  const { actorCommandDispatcher, processedMessage, event } = input;
  if (!actorCommandDispatcher || !processedMessage.text) {
    return null;
  }
  const surfaceResponse = await actorCommandDispatcher.dispatch({
    text: processedMessage.text,
    actor: input.actor,
    surface: event.surface,
    locale: input.surfaceLocale,
  });

  if (!surfaceResponse) {
    return null;
  }

  const target = input.mapChannelToRenderTarget(event.surface);
  const rendered = resolveChannelSurfaceOps().renderSurfaceResponseForTarget(target, surfaceResponse);

  const commandAgentResponse: CanonicalAgentResponse = {
    responseId: `cmd_resp_${Date.now()}`,
    text: rendered.text || surfaceResponse.summary || surfaceResponse.title,
    actions: surfaceResponse.actions?.map((a) => a.label),
    requiresConfirmation: false,
    surfaceResponse,
    rendered,
  };

  const receipt = await input.sendReply(input.session, commandAgentResponse);

  return {
    handled: true,
    status: 'success',
    receipt,
    response: commandAgentResponse,
  };
}

export async function tryDispatchIngressPersona(input: {
  personaRegistry: PersonaRegistryService | null;
  personaRunner: PersonaTaskRunner | null;
  pipelineExecutor: PersonaPipelineExecutor | null;
  /** Already-trimmed inbound text. */
  text: string;
  sessionId: string;
  session: ChannelSessionContext;
  sendReply: SendReplyFn;
}): Promise<CanonicalEventDispatchResult | null> {
  const { personaRegistry, text: trimmedText, sessionId, session } = input;
  if (!personaRegistry || !trimmedText) {
    return null;
  }

  const validPersonaIds = new Set(personaRegistry.listPersonas().map((p) => p.id.toLowerCase()));
  const pipelineStages = resolveChannelSurfaceOps().parsePipelineChainWithPrompts(trimmedText, validPersonaIds);
  if (pipelineStages && pipelineStages.length >= 2) {
    const executor =
      input.pipelineExecutor ||
      (input.personaRunner ? new PersonaPipelineExecutor(personaRegistry, input.personaRunner) : null);
    if (executor) {
      const pipelineResult = await executor.executePipeline({
        chain: pipelineStages,
        sessionId,
      });
      const formattedChain = pipelineStages.map((s) => `@${s.personaId}`).join(' -> ');
      const responseText = pipelineResult.ok
        ? `[Pipeline completed: ${formattedChain}]\n\n${pipelineResult.finalOutput}`
        : `[Pipeline failed: ${formattedChain}]\n\n${pipelineResult.error || 'Execution failed'}`;
      const agentResponse: CanonicalAgentResponse = {
        responseId: `pipeline_resp_${Date.now()}`,
        text: responseText,
        requiresConfirmation: false,
      };
      const receipt = await input.sendReply(session, agentResponse);
      return {
        handled: true,
        status: pipelineResult.ok ? 'success' : 'error',
        receipt,
        response: agentResponse,
      };
    }
  }

  if (trimmedText.startsWith('@')) {
    const mention = personaRegistry.resolveMention(trimmedText);
    if (mention && input.personaRunner) {
      const runResult = await input.personaRunner.runPersonaTask({
        persona: mention.persona,
        prompt: mention.strippedPrompt,
        sessionId,
      });
      const responseText = runResult.ok
        ? runResult.output
        : `[Persona @${mention.persona.id} error: ${runResult.error || 'Execution failed'}]`;
      const agentResponse: CanonicalAgentResponse = {
        responseId: `persona_resp_${Date.now()}`,
        text: responseText,
        requiresConfirmation: false,
      };
      const receipt = await input.sendReply(session, agentResponse);
      return {
        handled: true,
        status: runResult.ok ? 'success' : 'error',
        receipt,
        response: agentResponse,
      };
    }
  }

  return null;
}

export async function tryDispatchIngressInterviewCommand(input: {
  message: CanonicalChannelMessage;
  session: ChannelSessionContext;
  mapChannelToRenderTarget: (channelId: string) => SurfaceRenderTarget;
}): Promise<CanonicalAgentResponse | null> {
  const text = String(input.message.text || '').trim();
  if (text.startsWith('/interview') || text.startsWith('/provider ') || text.startsWith('/providers ')) {
    const interviewService = new ProviderInterviewService();

    const projectRoot = (input.session as { projectRoot?: string }).projectRoot;

    if (text.startsWith('/interview')) {
      const parts = text.split(/\s+/);
      const sessionId = parts[1] || '';
      const choiceId = parts[2] || '';
      const inputValue = parts.slice(3).join(' ') || undefined;
      try {
        const res = await interviewService.processAnswer(sessionId, choiceId, inputValue, { projectRoot });
        const responseId = uuidv4();
        const renderTarget = input.mapChannelToRenderTarget(input.session.channelId);
        const rendered = resolveChannelSurfaceOps().renderSurfaceResponseForTarget(renderTarget, res.surfaceResponse);
        return {
          responseId,
          text: res.surfaceResponse.title + '\n' + (res.surfaceResponse.summary || ''),
          surfaceResponse: res.surfaceResponse,
          rendered,
          requiresConfirmation: false,
        };
      } catch (err: unknown) {
        const responseId = uuidv4();
        const msg = err instanceof Error ? err.message : String(err);
        return {
          responseId,
          text: `Interview Error: ${msg}`,
          requiresConfirmation: false,
        };
      }
    }

    if (text.startsWith('/provider add ') || text.startsWith('/providers add ')) {
      const parts = text.replace(/^\/providers?\s+add\s+/, '').split(/\s+/);
      const providerId = parts[0] || '';
      const baseUrl = parts[1] || '';
      if (providerId && baseUrl) {
        const started = await interviewService.startInterview({ providerId, baseUrl, projectRoot });
        const responseId = uuidv4();
        const renderTarget = input.mapChannelToRenderTarget(input.session.channelId);
        const rendered = resolveChannelSurfaceOps().renderSurfaceResponseForTarget(renderTarget, started.surfaceResponse);
        return {
          responseId,
          text: started.surfaceResponse.title + '\n' + (started.surfaceResponse.summary || ''),
          surfaceResponse: started.surfaceResponse,
          rendered,
          requiresConfirmation: false,
        };
      }
    }
  }
  return null;
}

function buildSessionKey(
  channelId: string,
  chatId: string,
  threadId?: string | null,
  profileId?: string | null,
): string {
  const normalizedProfile = String(profileId || 'default').trim().toLowerCase();
  const normalizedChannel = String(channelId || '').trim().toLowerCase();
  const normalizedChat = String(chatId || '').trim();
  const normalizedThread = threadId ? String(threadId).trim() : null;

  const base = normalizedThread
    ? `${normalizedChannel}:${normalizedChat}:${normalizedThread}`
    : `${normalizedChannel}:${normalizedChat}`;

  return normalizedProfile && normalizedProfile !== 'default'
    ? `${normalizedProfile}:${base}`
    : base;
}
