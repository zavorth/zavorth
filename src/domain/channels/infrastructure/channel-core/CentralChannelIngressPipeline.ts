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

import fs from 'node:fs';
import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import { resolveChannelSurfaceOps } from '../../application/surface-ports/ChannelSurfaceOpsResolver.js';
import { defaultChannelGatewayRegistry } from '../gateway/ChannelGatewayRegistry.js';
import { ProviderInterviewService } from '../../../../domain/providers/infrastructure/interview/ProviderInterviewService.js';
import { PersonaPipelineExecutor } from '../../../execution/infrastructure/agent/roster/PersonaPipelineExecutor.js';
import { safeFetch } from '../../../../domain/security/SafeFetchService.js';
import type { CentralChannelApprovalResolver } from './CentralChannelApprovalResolver.js';
import type { TriggerPolicyService } from '../../../../application/actors/TriggerPolicyService.js';
import type { ActorAccessService } from '../../../../application/actors/ActorAccessService.js';
import type { ActorCommandDispatcher } from '../../../../application/actors/ActorCommandDispatcher.js';
import type { PersonaRegistryService } from '../../../execution/infrastructure/agent/roster/PersonaRegistryService.js';
import type { PersonaTaskRunner } from '../../../execution/infrastructure/agent/roster/PersonaTaskRunnerContract.js';
import type { SparkRegistryService } from '../../../ecosystem/sparks/application/services/SparkRegistryService.js';
import { createSparkExecutor } from '../../../ecosystem/sparks/application/services/SparkExecutor.js';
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
import { logger } from '../../../../logger.js';

type SendReplyFn = (
  session: ChannelSessionContext,
  response: CanonicalAgentResponse,
) => Promise<ChannelDeliveryReceipt>;

export interface IngressAudioTranscriptionPort {
  transcribe(input: {
    audio: Buffer;
    mimeType: string;
    fileName?: string | null;
    sessionId?: string | null;
    language?: string | null;
  }): Promise<{
    ok: boolean;
    text: string | null;
    provider?: string | null;
    model?: string | null;
    error?: string | null;
  }>;
}

export interface IngressAudioTranscriptionResult {
  readonly processedMessage: CanonicalChannelMessage;
  readonly metadataUpdate?: Record<string, unknown>;
  readonly transcribed: boolean;
  readonly transcript?: string;
  readonly provider?: string | null;
}

export const MAX_AUDIO_PAYLOAD_BYTES = 25 * 1024 * 1024; // 25 MB guardrail

export interface DetectedAudioCodec {
  readonly mimeType: string;
  readonly format: string;
  readonly extension: string;
}

export function detectAudioCodecFromMagicBytes(buffer: Buffer): DetectedAudioCodec | null {
  if (!buffer || buffer.length < 4) {
    return null;
  }
  // 1. Ogg container (WhatsApp, Telegram voice, Opus): 'OggS' -> 0x4F, 0x67, 0x67, 0x53
  if (buffer[0] === 0x4f && buffer[1] === 0x67 && buffer[2] === 0x67 && buffer[3] === 0x53) {
    return { mimeType: 'audio/ogg; codecs=opus', format: 'ogg', extension: 'ogg' };
  }
  // 2. WebM / Matroska EBML ID: 0x1A, 0x45, 0xDF, 0xA3
  if (buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) {
    return { mimeType: 'audio/webm', format: 'webm', extension: 'webm' };
  }
  // 3. RIFF WAVE: 'RIFF' at 0 (0x52, 0x49, 0x46, 0x46) and 'WAVE' at 8 (0x57, 0x41, 0x56, 0x45)
  if (
    buffer.length >= 12 &&
    buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46 &&
    buffer[8] === 0x57 && buffer[9] === 0x41 && buffer[10] === 0x56 && buffer[11] === 0x45
  ) {
    return { mimeType: 'audio/wav', format: 'wav', extension: 'wav' };
  }
  // 4. MP3 ID3v2 tag: 'ID3' -> 0x49, 0x44, 0x33
  if (buffer[0] === 0x49 && buffer[1] === 0x44 && buffer[2] === 0x33) {
    return { mimeType: 'audio/mpeg', format: 'mp3', extension: 'mp3' };
  }
  // 5. MP3 frame sync without ID3: 0xFF followed by 0xFB, 0xF3, 0xF2, or 0xE0-0xFF
  if (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0 && (buffer[1] & 0x18) !== 0x08) {
    return { mimeType: 'audio/mpeg', format: 'mp3', extension: 'mp3' };
  }
  // 6. MP4 / M4A: ftyp box at offset 4: 'ftyp' -> 0x66, 0x74, 0x79, 0x70
  if (
    buffer.length >= 12 &&
    buffer[4] === 0x66 && buffer[5] === 0x74 && buffer[6] === 0x79 && buffer[7] === 0x70
  ) {
    return { mimeType: 'audio/mp4', format: 'm4a', extension: 'm4a' };
  }
  // 7. FLAC: 'fLaC' -> 0x66, 0x4C, 0x61, 0x43
  if (buffer[0] === 0x66 && buffer[1] === 0x4c && buffer[2] === 0x61 && buffer[3] === 0x43) {
    return { mimeType: 'audio/flac', format: 'flac', extension: 'flac' };
  }
  return null;
}

function finalizeAudioBuffer(
  buffer: Buffer,
  providedMime: string,
  providedFileName: string,
): { buffer: Buffer; mimeType: string; fileName: string } | null {
  if (buffer.length > MAX_AUDIO_PAYLOAD_BYTES) {
    return null;
  }
  const detected = detectAudioCodecFromMagicBytes(buffer);
  const mimeType = detected ? detected.mimeType : providedMime;
  const ext = path.extname(providedFileName);
  const fileName = detected && !ext
    ? `${providedFileName}.${detected.extension}`
    : providedFileName;
  return { buffer, mimeType, fileName };
}

const AUDIO_MIME_REGEX = /^(audio\/|video\/webm|application\/ogg)/i;
const AUDIO_EXT_REGEX = /\.(ogg|oga|mp3|wav|m4a|webm|opus|flac|aac|amr|3gp)$/i;

function isAudioCandidate(candidate: {
  mimeType?: string | null;
  fileName?: string | null;
  path?: string | null;
  url?: string | null;
  data?: string | null;
}): boolean {
  const mime = String(candidate.mimeType || '').trim();
  const name = String(candidate.fileName || candidate.path || candidate.url || '').trim();
  if (mime && AUDIO_MIME_REGEX.test(mime)) return true;
  if (name && AUDIO_EXT_REGEX.test(name)) return true;
  return false;
}

async function extractAudioBuffer(candidate: {
  mimeType?: string | null;
  fileName?: string | null;
  path?: string | null;
  url?: string | null;
  data?: string | null;
  buffer?: Buffer | null;
}): Promise<{ buffer: Buffer; mimeType: string; fileName: string } | null> {
  const fileName = String(candidate.fileName || (candidate.path ? path.basename(candidate.path) : '') || 'voice.ogg');
  const mimeType = String(candidate.mimeType || 'audio/ogg');

  if (Buffer.isBuffer(candidate.buffer)) {
    return finalizeAudioBuffer(candidate.buffer, mimeType, fileName);
  }

  const candidatePath =
    candidate.path ||
    (typeof candidate.data === 'string' &&
    !candidate.data.startsWith('data:') &&
    !candidate.data.startsWith('http://') &&
    !candidate.data.startsWith('https://')
      ? candidate.data
      : null);

  if (candidatePath && fs.existsSync(candidatePath)) {
    try {
      const buffer = await fs.promises.readFile(candidatePath);
      return finalizeAudioBuffer(buffer, mimeType, fileName);
    } catch (error) { logger.debug('Fall through to next extraction methods', error); }
  }

  if (typeof candidate.data === 'string' && candidate.data.length > 0) {
    if (candidate.data.startsWith('data:')) {
      const commaIdx = candidate.data.indexOf(',');
      if (commaIdx >= 0) {
        const base64Data = candidate.data.slice(commaIdx + 1);
        return finalizeAudioBuffer(Buffer.from(base64Data, 'base64'), mimeType, fileName);
      }
    } else if (candidate.data.startsWith('http://') || candidate.data.startsWith('https://')) {
      try {
        const res = await safeFetch(candidate.data, { method: 'GET' }, { serviceName: 'Universal Audio Ingress' });
        if (res.ok) {
          const ab = await res.arrayBuffer();
          return finalizeAudioBuffer(Buffer.from(ab), mimeType, fileName);
        }
      } catch (error) { logger.debug('Fall through', error); }
    } else if (candidate.data.length > 0 && /^[A-Za-z0-9+/=\r\n]+$/.test(candidate.data.trim())) {
      try {
        return finalizeAudioBuffer(Buffer.from(candidate.data.trim(), 'base64'), mimeType, fileName);
      } catch (error) { logger.debug('Fall through', error); }
    }
  }

  if (typeof candidate.url === 'string' && (candidate.url.startsWith('http://') || candidate.url.startsWith('https://'))) {
    try {
      const res = await safeFetch(candidate.url, { method: 'GET' }, { serviceName: 'Universal Audio Ingress' });
      if (res.ok) {
        const ab = await res.arrayBuffer();
        return finalizeAudioBuffer(Buffer.from(ab), mimeType, fileName);
      }
    } catch (error) { logger.debug('Fall through', error); }
  }

  return null;
}

export async function processIngressAudioTranscription(
  event: CanonicalChannelEvent,
  sttService?: IngressAudioTranscriptionPort | null,
): Promise<IngressAudioTranscriptionResult> {
  if (!sttService) {
    return { processedMessage: event.message, transcribed: false };
  }

  const attachments = event.message.attachments || [];
  let audioCandidate: {
    mimeType?: string | null;
    fileName?: string | null;
    path?: string | null;
    url?: string | null;
    data?: string | null;
    buffer?: Buffer | null;
  } | null = null;

  for (const att of attachments) {
    const rawAtt = att as unknown as Record<string, unknown>;
    const c = {
      mimeType: typeof rawAtt.mimeType === 'string' ? rawAtt.mimeType : undefined,
      fileName:
        typeof rawAtt.fileName === 'string'
          ? rawAtt.fileName
          : typeof rawAtt.filename === 'string'
            ? rawAtt.filename
            : undefined,
      path: typeof rawAtt.path === 'string' ? rawAtt.path : undefined,
      url: typeof rawAtt.url === 'string' ? rawAtt.url : undefined,
      data: typeof rawAtt.data === 'string' ? rawAtt.data : undefined,
      buffer: Buffer.isBuffer(rawAtt.buffer) ? rawAtt.buffer : undefined,
    };
    if (isAudioCandidate(c)) {
      audioCandidate = c;
      break;
    }
  }

  if (!audioCandidate && event.metadata) {
    const meta = event.metadata as Record<string, unknown>;
    if (typeof meta.audioPath === 'string') {
      audioCandidate = { path: meta.audioPath, mimeType: 'audio/ogg' };
    } else if (typeof meta.audioUrl === 'string') {
      audioCandidate = { url: meta.audioUrl, mimeType: 'audio/ogg' };
    } else if (Buffer.isBuffer(meta.audioBuffer)) {
      audioCandidate = { buffer: meta.audioBuffer, mimeType: 'audio/ogg' };
    }
  }

  if (!audioCandidate) {
    return { processedMessage: event.message, transcribed: false };
  }

  const extracted = await extractAudioBuffer(audioCandidate);
  if (!extracted || extracted.buffer.length === 0) {
    return { processedMessage: event.message, transcribed: false };
  }

  try {
    const sessionId = `${event.surface || event.channelId}:${event.actor.channelUserId || event.actor.actorId}`;
    const result = await sttService.transcribe({
      audio: extracted.buffer,
      mimeType: extracted.mimeType,
      fileName: extracted.fileName,
      sessionId,
    });

    if (result && result.ok && result.text && result.text.trim().length > 0) {
      const transcript = result.text.trim();
      const transcribedNotice = `[Audio transcribed]: "${transcript}"`;
      const originalText = String(event.message.text || '').trim();
      const isPlaceholder = !originalText || /^\[Attachment:.*?\]$/i.test(originalText);
      const newText = isPlaceholder ? transcribedNotice : `${originalText}\n\n${transcribedNotice}`;

      return {
        processedMessage: {
          ...event.message,
          text: newText,
        },
        metadataUpdate: {
          audioTranscription: {
            transcribed: true,
            transcript,
            provider: result.provider || null,
            model: result.model || null,
            fileName: extracted.fileName,
          },
        },
        transcribed: true,
        transcript,
        provider: result.provider || null,
      };
    }
  } catch (error) { logger.debug('Fail safe / graceful degradation: never crash ingress on STT exception', error); }

  return { processedMessage: event.message, transcribed: false };
}

export async function tryDispatchIngressApproval(input: {
  event: CanonicalChannelEvent;
  processedMessage: CanonicalChannelMessage;
  actor: CanonicalActorIdentity;
  session: ChannelSessionContext;
  approvalResolver: CentralChannelApprovalResolver;
  sendReply: SendReplyFn;
  mapChannelToRenderTarget: (channelId: string) => SurfaceRenderTarget;
}): Promise<CanonicalEventDispatchResult | null> {
  const { event, processedMessage, actor, session, approvalResolver } = input;
  const rawText = String(processedMessage.text || '').trim();
  const rawCallback = String(event.metadata?.callbackData || event.metadata?.interaction || '').trim();
  const targetRaw = rawCallback || rawText;

  if (!targetRaw) {
    return null;
  }

  const pendingList = approvalResolver.getPendingApprovals(session.profileId || undefined);
  if (pendingList.length === 0) {
    return null;
  }

  let isApprovalAction = false;
  let isApproved = false;
  let targetIntentId: string | null = null;

  const trimmed = targetRaw.trim();

  // 1. Explicit command syntax with required approvalId (e.g. /approve <id>, /deny <id>, /aprovar <id>, /rejeitar <id>)
  const explicitApproveMatch = /^\/?(?:approve|aprovar|accept|aceitar)(?:@\w+)?\s+([^\s]+)(?:\s+(once|session|always))?$/i.exec(trimmed);
  const explicitRejectMatch = /^\/?(?:reject|rejeitar|deny|negar)(?:@\w+)?\s+([^\s]+)/i.exec(trimmed);

  if (explicitApproveMatch) {
    isApprovalAction = true;
    isApproved = true;
    targetIntentId = explicitApproveMatch[1];
  } else if (explicitRejectMatch) {
    isApprovalAction = true;
    isApproved = false;
    targetIntentId = explicitRejectMatch[1];
  } else {
    // 2. Semantic interaction parser (callback data, structured buttons, JSON payloads)
    const interaction = resolveChannelSurfaceOps().parseSurfaceInteraction({
      surface: event.surface,
      raw: targetRaw,
      actorId: actor.actorId,
      sessionId: session.sessionId,
      metadata: event.metadata as Record<string, unknown> | undefined,
    });

    if (interaction && interaction.action) {
      if (
        interaction.action === 'approve' ||
        interaction.action === 'reject' ||
        interaction.choice === 'once' ||
        interaction.choice === 'session' ||
        interaction.choice === 'always' ||
        interaction.choice === 'deny'
      ) {
        // Enforce explicit approvalId: never fallback to pendingList[0] without explicit ID
        if (interaction.approvalId) {
          isApprovalAction = true;
          isApproved = interaction.action !== 'reject' && interaction.choice !== 'deny';
          targetIntentId = interaction.approvalId;
        }
      }
    }
  }

  if (!isApprovalAction || !targetIntentId) {
    return null;
  }

  const matchingIntent = pendingList.find(
    (p) => p.intentId === targetIntentId || p.actionName === targetIntentId,
  );
  if (!matchingIntent) {
    return null;
  }

  const resolution = await approvalResolver.resolvePendingApproval(
    matchingIntent.intentId,
    {
      approved: isApproved,
      resolvedBy: actor.channelUserId || actor.actorId,
      reason: `Resolved via ${event.surface} by ${actor.actorId}`,
    },
    session.profileId || undefined,
  );

  if (!resolution) {
    return null;
  }

  const statusText = isApproved ? 'approved successfully' : 'rejected';
  const confirmationText = `✅ Decision recorded: action "${targetIntentId}" was ${statusText}.`;
  const responseId = `appr_${Date.now()}`;

  const renderTarget = input.mapChannelToRenderTarget(event.surface);
  const commandAgentResponse: CanonicalAgentResponse = {
    responseId,
    text: confirmationText,
    requiresConfirmation: false,
  };

  const receipt = await input.sendReply(input.session, commandAgentResponse);

  return {
    handled: true,
    status: 'success',
    receipt,
    response: commandAgentResponse,
  };
}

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
  /** Spark registry for @thea/@spark mentions. */
  sparkRegistry: SparkRegistryService | null;
  /** Already-trimmed inbound text. */
  text: string;
  sessionId: string;
  session: ChannelSessionContext;
  executionMode?: string;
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
    // First try Spark mentions (@thea, @coder, etc.)
    if (input.sparkRegistry) {
      const sparkMention = input.sparkRegistry.resolveMention(trimmedText);
      if (sparkMention) {
        const executor = await createSparkExecutor();
        
        const sessionModeRaw = String(input.executionMode ?? '').trim().toLowerCase();
        const isReadOnlyOrPlan =
          sessionModeRaw === 'read_only' ||
          sessionModeRaw === 'read-only' ||
          sessionModeRaw === 'plan' ||
          sessionModeRaw === 'plan_mode' ||
          sessionModeRaw === 'chat' ||
          String(sparkMention.spark.isolationMode ?? '').trim().toLowerCase() === 'read_only';
        const result = await executor.executeSparkTask(
          sparkMention.spark.id,
          sparkMention.spark.name,
          sparkMention.spark.isolationMode,
          sparkMention.strippedPrompt || 'Continue the task.',
          {
            allowedTools: sparkMention.spark.allowedTools,
            allowedDomains: sparkMention.spark.allowedDomains,
            timeoutMs: 300000,
            allowMutatingTools: !isReadOnlyOrPlan,
          }
        );

        const responseText = result.error
          ? `[Spark @${sparkMention.spark.id} error: ${result.error}]`
          : result.output;

        const agentResponse: CanonicalAgentResponse = {
          responseId: `spark_resp_${Date.now()}`,
          text: responseText,
          requiresConfirmation: false,
        };
        const receipt = await input.sendReply(session, agentResponse);
        return {
          handled: true,
          status: result.error ? 'error' : 'success',
          receipt,
          response: agentResponse,
        };
      }
    }

    // Then try Persona mentions (@persona)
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
