import { logger } from '../logger.js';
/**
 * bootstrapContextEngine.ts - Context Engine + Cognitive Firewall initialization.
 *
 * Called during Zavorth bootstrap to:
 * 1. Load the canonical skill catalog (CanonicalSkillLoader, single loader)
 *    and project the Cognitive Firewall dynamic map from the same skills.
 * 2. Start the ContextEngine for short-term memory.
 * 3. Start LegacyUnifiedGatewayAdapter as the legacy conversational fallback.
 * 4. Create the EpisodicMemoryBridge from short-term to long-term memory.
 * 5. Log discovered skill statistics.
 *
 * Called from bootstrapFoundation.ts after tool runtime creation.
 */

import { ConversationalAgent } from '../domain/execution/agents/ConversationalAgent.js';
import { ContextEngine } from '../domain/memory/application/context-engine/ContextEngine.js';
import { LegacyUnifiedGatewayAdapter } from '../domain/memory/application/context-engine/LegacyUnifiedGatewayAdapter.js';
import { CanonicalSkillLoader } from '../domain/ecosystem/skills/CanonicalSkillLoader.js';
import {
  projectCognitiveFirewallSkillMap,
  type CognitiveFirewallSkillMap,
} from '../domain/ecosystem/skills/CognitiveFirewallSkillProjection.js';
import { setDynamicIntentToolMap } from '../domain/security/cognitive-firewall/ToolGatekeeper.js';
import { SessionAnchorService } from '../domain/memory/application/scope/SessionAnchorService.js';
import { MemoryScopeResolver } from '../domain/memory/application/scope/MemoryScopeResolver.js';
import { RepositorySignatureReader } from '../domain/memory/infrastructure/workspace/RepositorySignatureReader.js';
import { CognitiveScopeEvaluationService } from '../domain/memory/application/scope/CognitiveScopeEvaluationService.js';
import { EpisodicMemoryBridge } from '../domain/memory/application/context-engine/EpisodicMemoryBridge.js';
import { canActorWriteLearning } from '../domain/security/application/ZavorthLearningWriteAuth.js';
import type { LlmRuntimeService } from '../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import type { ToolRuntimeService } from '../domain/ecosystem/tools/tools/ToolRuntimeService.js';
import type { LogRepository } from '../shared/infrastructure/storage/LogRepository.js';

export const GlobalContextReloadEvents = {
  reloadSkills: (): CognitiveFirewallSkillMap | null => null,
};

export interface ContextEngineRuntime {
  contextEngine: ContextEngine;
  legacyUnifiedGateway: LegacyUnifiedGatewayAdapter;
  skillLoader: CanonicalSkillLoader;
  skillLoadResult: CognitiveFirewallSkillMap;
  episodicMemoryBridge: EpisodicMemoryBridge;
  sessionAnchorService?: SessionAnchorService;
  cognitiveScopeEvaluator?: CognitiveScopeEvaluationService;
}

type LegacyUnifiedGatewayAgentRuntime = {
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
  const scopeResolver = new MemoryScopeResolver();
  const repositorySignatures = new RepositorySignatureReader();
  const sessionAnchorService = new SessionAnchorService(
    scopeResolver,
    null,
    repositorySignatures,
  );
  const cognitiveScopeEvaluator = new CognitiveScopeEvaluationService();

  const contextEngine = new ContextEngine({
    compactMode: true,
    clusterMode: true,
    cacheEnabled: true,
    sessionAnchorService,
    scopeResolver,
    cognitiveScopeEvaluator,
  });

  // 3. Create the legacy conversational adapter connected to ContextEngine.
  const legacyUnifiedGateway = new LegacyUnifiedGatewayAdapter(contextEngine);

  // 4. Create the EpisodicMemoryBridge and attach it to ContextEngine.
  const episodicMemoryBridge = new EpisodicMemoryBridge();
  contextEngine.attachEpisodicBridge(episodicMemoryBridge);

  logRepo.log(
    'info',
    'ContextEngine',
    'ContextEngine + LegacyUnifiedGatewayAdapter + SkillScanner + EpisodicMemoryBridge initialized. Cognitive Firewall active.',
  );

  logger.info('[BOOT] context-engine-ready');

  return {
    contextEngine,
    legacyUnifiedGateway,
    skillLoader,
    skillLoadResult,
    episodicMemoryBridge,
    sessionAnchorService,
    cognitiveScopeEvaluator,
  };
}

export function wireLegacyUnifiedGatewayAgentCallback(input: {
  logRepo: Pick<LogRepository, 'log'>;
  contextEngine: ContextEngine;
  legacyUnifiedGateway: LegacyUnifiedGatewayAdapter;
  runtimeComposition: LegacyUnifiedGatewayAgentRuntime;
  sessionAnchorService?: SessionAnchorService;
  cognitiveScopeEvaluator?: CognitiveScopeEvaluationService;
}): void {
  const { logRepo, contextEngine, legacyUnifiedGateway, runtimeComposition, sessionAnchorService, cognitiveScopeEvaluator } = input;

  legacyUnifiedGateway.setAgentCallback(async (message, userId, chatId, surface, _tools, inlineData, metadata) => {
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
        actorRole: null,
      }),
      sessionContext,
      workspaceContext: anchor ? anchor.canonicalScopeId : null,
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

  logRepo.log('info', 'ContextEngine', 'LegacyUnifiedGatewayAdapter agent callback connected in central bootstrap.');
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
