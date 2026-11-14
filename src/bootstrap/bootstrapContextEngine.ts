import { logger } from '../logger.js';
/**
 * bootstrapContextEngine.ts - Context Engine + Cognitive Firewall initialization.
 *
 * Called during Zavorth bootstrap to:
 * 1. Load the canonical skill catalog (CanonicalSkillLoader, single loader)
 *    and project the Cognitive Firewall dynamic map from the same skills.
 * 2. Start the ContextEngine for short-term memory.
 * 3. Start UnifiedGatewayAdapter as the conversational fallback.
 * 4. Create the EpisodicMemoryBridge from short-term to long-term memory.
 * 5. Log discovered skill statistics.
 *
 * Called from bootstrapFoundation.ts after tool runtime creation.
 */

import { ConversationalAgent } from '../domain/execution/agents/ConversationalAgent.js';
import { ContextEngine } from '../domain/memory/application/context-engine/ContextEngine.js';
import { UnifiedGatewayAdapter } from '../domain/memory/application/context-engine/UnifiedGatewayAdapter.js';
import {
  resolveAnchorSurface,
  resolveProfileId,
} from '../domain/memory/application/scope/SessionAnchorService.js';
import { isWorkspaceAnchorSurface } from '../domain/memory/domain/scope/SessionAnchorResolver.js';
import { runtimeMemoryScope } from './memoryScopeComposition.js';
import { CanonicalSkillLoader } from '../domain/ecosystem/skills/CanonicalSkillLoader.js';
import {
  projectCognitiveFirewallSkillMap,
  type CognitiveFirewallSkillMap,
} from '../domain/ecosystem/skills/CognitiveFirewallSkillProjection.js';
import { setDynamicIntentToolMap } from '../domain/security/cognitive-firewall/ToolGatekeeper.js';
import { SessionAnchorService } from '../domain/memory/application/scope/SessionAnchorService.js';
import { MemoryScopeResolver } from '../domain/memory/application/scope/MemoryScopeResolver.js';
import { RepositorySignatureReader } from '../domain/memory/infrastructure/workspace/RepositorySignatureReader.js';
import { EpisodicMemoryBridge } from '../domain/memory/application/context-engine/EpisodicMemoryBridge.js';
import { canActorWriteLearning } from '../domain/security/application/ZavorthLearningWriteAuth.js';
import type { LlmRuntimeService } from '../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import type { ToolRuntimeService } from '../domain/ecosystem/tools/tools/ToolRuntimeService.js';
import type { LogRepository } from '../shared/infrastructure/storage/LogRepository.js';
import { readZavorthEnv } from '../shared/config/configHelpers.js';

export const GlobalContextReloadEvents = {
  reloadSkills: (): CognitiveFirewallSkillMap | null => null,
};

export interface ContextEngineRuntime {
  contextEngine: ContextEngine;
  unifiedGateway: UnifiedGatewayAdapter;
  skillLoader: CanonicalSkillLoader;
  skillLoadResult: CognitiveFirewallSkillMap;
  episodicMemoryBridge: EpisodicMemoryBridge;
  sessionAnchorService?: SessionAnchorService;
}

type UnifiedGatewayAgentRuntime = {
  getToolRuntime(): ToolRuntimeService;
  getLlmRuntime(): LlmRuntimeService;
};

export function createContextEngineRuntime(logRepo: LogRepository): ContextEngineRuntime {
  // 1. Load the canonical skill catalog (single loader) and project the
  // Cognitive Firewall dynamic intent map from the same loaded skills.
  const skillLoader = new CanonicalSkillLoader({ quiet: true });
  const skillLoadResult = projectCognitiveFirewallSkillMap(skillLoader.loadAll());
  setDynamicIntentToolMap(skillLoadResult.categoryMap);
  GlobalContextReloadEvents.reloadSkills = () => {
    const reloaded = projectCognitiveFirewallSkillMap(skillLoader.loadAll({ quiet: true }));
    setDynamicIntentToolMap(reloaded.categoryMap);
    return reloaded;
  };

  logRepo.log(
    'info',
    'ContextEngine',
    `Discovered skills: ${skillLoadResult.totalSkills} skills, ${skillLoadResult.totalTools} tools (${skillLoadResult.skillIds.join(', ')})`,
  );

  for (const [category, toolNames] of Object.entries(skillLoadResult.categoryMap)) {
    logRepo.log('info', 'ContextEngine', `  Category [${category}]: ${toolNames.join(', ')}`);
  }

  // 2. Create the ContextEngine with all cognitive firewall improvements enabled.
  // The scope of a session is decided by the shared resolver of the runtime:
  // the anchor of a session and the scope of an operation come from the same
  // instance, so a surface and a tool call never disagree about where a
  // memory belongs.
  const memoryScope = runtimeMemoryScope();
  const contextEngine = new ContextEngine({
    compactMode: true, // Lazy tool definitions (~80% fewer tokens per tool)
    clusterMode: true, // Tool clustering (group related tools)
    cacheEnabled: true, // Tool result caching (avoid re-execution)
    scopeResolver: memoryScope.resolver,
    sessionAnchorService: memoryScope.anchorService,
  });

  // 3. Create the conversational gateway adapter connected to ContextEngine.
  const unifiedGateway = new UnifiedGatewayAdapter(contextEngine);

  // 4. Create the EpisodicMemoryBridge and attach it to ContextEngine.
  const episodicMemoryBridge = new EpisodicMemoryBridge();
  contextEngine.attachEpisodicBridge(episodicMemoryBridge);

  logRepo.log(
    'info',
    'ContextEngine',
    'ContextEngine + UnifiedGatewayAdapter + SkillScanner + EpisodicMemoryBridge initialized. Cognitive Firewall active.',
  );

  logger.info('[BOOT] context-engine-ready');

  return {
    contextEngine,
    unifiedGateway,
    skillLoader,
    skillLoadResult,
    episodicMemoryBridge,
    sessionAnchorService: memoryScope.anchorService,
  };
}

export function wireUnifiedGatewayAgentCallback(input: {
  logRepo: Pick<LogRepository, 'log'>;
  contextEngine: ContextEngine;
  unifiedGateway: UnifiedGatewayAdapter;
  runtimeComposition: UnifiedGatewayAgentRuntime;
  /**
   * The anchor service of the runtime.
   *
   * A channel that arrives with the project it belongs to is anchored on
   * that project; a channel that arrives with nothing lands on the personal
   * scope of the profile. The anchor is decided once per session, so the
   * agent can walk into other folders without moving the memory of the
   * session.
   */
  sessionAnchorService?: SessionAnchorService;
}): void {
  const { logRepo, contextEngine, unifiedGateway, runtimeComposition } = input;

  unifiedGateway.setAgentCallback(async (message, userId, chatId, surface, _tools, inlineData, metadata) => {
    const isVoiceInput =
      metadata?.isVoiceInput === true ||
      Boolean(inlineData?.some((entry) => String(entry.mimeType || '').startsWith('audio/')));
    const voiceFlow =
      metadata?.voiceFlow && typeof metadata.voiceFlow === 'object'
        ? (metadata.voiceFlow as Record<string, unknown>)
        : null;
    // Structured flags only (voice UI / slash / session mode / dictation ingress). Free text alone never enables voice-reply product behavior.
    const voiceReplyRequested = isExplicitVoiceReplyRequest({
      preferVoiceReply: metadata?.preferVoiceReply === true,
      replyWithAudio: metadata?.replyWithAudio === true,
      forceVoice: metadata?.forceVoice === true,
      ttsReplyDesired: metadata?.ttsReplyDesired === true,
      voiceMode: typeof metadata?.voiceMode === 'string' ? metadata.voiceMode : null,
      voiceFlow,
    });
    const preferredLanguageCode =
      typeof metadata?.preferredLanguageCode === 'string' && metadata.preferredLanguageCode.trim().length > 0
        ? metadata.preferredLanguageCode.trim()
        : null;
    const convAgent = new ConversationalAgent({
      llmRuntime: runtimeComposition.getLlmRuntime(),
      toolRuntime: runtimeComposition.getToolRuntime(),
      contextEngine,
    });
    const resolvedSurface = String(surface || 'unknown');
    const profileId = typeof metadata?.profileId === 'string' && metadata.profileId.trim().length > 0
      ? metadata.profileId.trim()
      : String(userId || 'default').trim() || 'default';

    const boundProjectId =
      typeof metadata?.projectId === 'string' && metadata.projectId.trim().length > 0
        ? metadata.projectId.trim()
        : (typeof metadata?.workspaceContext === 'string' && metadata.workspaceContext.trim().length > 0
            ? metadata.workspaceContext.trim()
            : null);

    const cwd = typeof metadata?.cwd === 'string' && metadata.cwd.trim().length > 0 ? metadata.cwd.trim() : null;

    const anchor = input.sessionAnchorService
      ? await input.sessionAnchorService.anchorFor({
          sessionId: chatId,
          surface: resolvedSurface,
          profileId,
          boundProjectId,
          cwd,
        })
      : null;

    const sessionContext = anchor
      ? {
          sessionId: chatId,
          surface: resolvedSurface,
          profileId,
          boundProjectId,
          cwd,
        }
      : null;

    const response = await convAgent.chat(message, inlineData, {
      mode: 'direct',
      requireContextEngine: true,
      userId,
      chatId,
      surface: resolvedSurface,
      allowLearningWrite: canActorWriteLearning({
        surface: resolvedSurface,
        userId,
        chatId,
        // The gateway callback carries a surface-supplied userId with no
        // loopback/auth proof here, so no role is claimed and the gate denies.
        actorRole: null,
      }),
      // The anchor of the session comes from the facts of the session. The
      // core derives it: no surface names the workspace it wants to read.
      sessionContext: {
        sessionId: chatId,
        surface: resolvedSurface,
        profileId: resolveProfileId(readZavorthEnv('ZAVORTH_PROFILE')),
        cwd: sessionWorkspaceRoot(resolvedSurface),
      },
      styleHints: [
        ...(isVoiceInput
          ? [
              "Reply in the same language as the user's current audio transcript unless explicitly asked otherwise.",
              'Your final answer must be monolingual and stay in the user language from start to finish unless the user explicitly asked for bilingual output.',
              'Do not switch languages mid-response unless the user did.',
              'Do not address the user by a proper name unless explicitly confirmed in this turn.',
              'Do not infer or repeat a person name from a noisy transcript.',
              ...(preferredLanguageCode ? [`Use ${preferredLanguageCode} as the reply language for this turn.`] : []),
              'Treat voice as natural language, not as a small command grammar. The same tool access and reasoning standards used for text also apply to audio.',
            ]
          : []),
        ...(voiceReplyRequested
          ? [
              'The Telegram output stage can synthesize your final answer as a voice message. If the user asks for audio or voice, do not claim you cannot send audio; answer normally and keep the answer concise for speech.',
            ]
          : []),
      ],
    });

    return {
      text: String(response.text || '').trim() || 'No agent response.',
      action: response.action,
    };
  });

  logRepo.log('info', 'ContextEngine', 'UnifiedGatewayAdapter agent callback connected in central bootstrap.');
}

/**
 * The workspace of a session, for the surfaces that work inside one.
 *
 * A channel has no workspace: nobody opened a folder, so its anchor is the
 * active project of the profile, never the folder the runtime happens to run
 * from. A surface that works in a folder anchors on that folder, which is the
 * boundary the runtime already enforces.
 */
function sessionWorkspaceRoot(surface: string): string | null {
  return isWorkspaceAnchorSurface(resolveAnchorSurface(surface)) ? process.cwd() : null;
}

/**
 * Voice-reply product activation is structured-only.
 * Free-text phrases like "reply in audio" must not flip voice mode.
 */
function isExplicitVoiceReplyRequest(
  options: {
    preferVoiceReply?: boolean;
    replyWithAudio?: boolean;
    forceVoice?: boolean;
    ttsReplyDesired?: boolean;
    voiceMode?: string | null;
    voiceFlow?: Record<string, unknown> | null;
  } = {},
): boolean {
  if (options.preferVoiceReply === true) return true;
  if (options.replyWithAudio === true) return true;
  if (options.forceVoice === true) return true;
  if (options.ttsReplyDesired === true) return true;
  if (options.voiceMode === 'conversation') return true;

  const flow = options.voiceFlow || {};
  if (flow.preferVoiceReply === true) return true;
  if (flow.replyWithAudio === true) return true;
  if (flow.forceVoice === true) return true;
  if (flow.ttsReplyDesired === true) return true;
  if (flow.dictationMode === 'conversation') return true;

  return false;
}
