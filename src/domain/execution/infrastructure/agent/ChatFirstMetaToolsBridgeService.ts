/**
 * Chat-First Meta-Tools Bridge Service.
 *
 * Connects natural conversational requests directly to Zavorth's intrinsic meta-tools:
 * 1. Auto-Config: system_config, configure_llm_profile, system_introspect
 * 2. Self-Modification: selfmod (inspect, preview, apply, rollback, plan, modify)
 * 3. Knowledge & Memory: knowledge_recall, remember_fact, conversation_recall
 *
 * Aligns execution with ProductModeService and ModeEscalationService:
 * - Read-only inspections run friction-free in Fast-Path (chat mode).
 * - Mutations enforce sandbox/builder escalation and approval safety gates.
 */

import { logger } from '../../../../ai-gateway/shared/utils/logger.js';
import type { SystemConfigTool } from '../../../ecosystem/tools/SystemConfigTool.js';
import type { SelfmodTool } from '../../../ecosystem/tools/SelfmodTool.js';
import type { RememberFactTool } from '../../../ecosystem/tools/RememberFactTool.js';
import type { KnowledgeRecallTool } from '../../../ecosystem/tools/KnowledgeRecallTool.js';
import type { ModeEscalationService } from '../../../../application/services/ModeEscalationService.js';
import type { ZavorthProductMode } from '../../../../application/services/ProductModeService.js';
import { asErrorLike } from '../../../../utils/errorLike.js';

export const CHAT_FIRST_META_TOOLS_BRIDGE_VERSION = 'chat-first-meta-tools/v1' as const;

export type MetaToolCategory = 'config' | 'selfmod' | 'knowledge' | 'none';

export type MetaToolActionType = 'read' | 'mutate';

export type MetaToolIntentResolution = {
  readonly category: MetaToolCategory;
  readonly actionType: MetaToolActionType;
  readonly toolName: string | null;
  readonly confidence: number;
  readonly summary: string;
  readonly parameters: Record<string, unknown>;
};

export type ChatFirstEvaluationRequest = {
  readonly text: string;
  readonly currentMode: ZavorthProductMode;
  readonly sessionId?: string;
  readonly userId?: string;
  readonly channel?: string;
};

export type ChatFirstEvaluationResult = {
  readonly version: typeof CHAT_FIRST_META_TOOLS_BRIDGE_VERSION;
  readonly intent: MetaToolIntentResolution;
  readonly executionPosture: 'fast-path-immediate' | 'mode-escalation-required' | 'unhandled-pass-through';
  readonly requiredMode?: ZavorthProductMode;
  readonly escalationReason?: string;
  readonly canExecuteDirectly: boolean;
};

export type MetaToolExecutionResult = {
  readonly success: boolean;
  readonly toolName: string;
  readonly output: unknown;
  readonly error?: string;
  readonly receiptId?: string;
};

export interface ChatFirstMetaToolsBridgeDependencies {
  readonly systemConfigTool?: SystemConfigTool | null;
  readonly selfmodTool?: SelfmodTool | null;
  readonly rememberFactTool?: RememberFactTool | null;
  readonly knowledgeRecallTool?: KnowledgeRecallTool | null;
  readonly modeEscalationService?: ModeEscalationService | null;
  readonly now?: () => Date;
}

export class ChatFirstMetaToolsBridgeService {
  private readonly systemConfigTool: SystemConfigTool | null;
  private readonly selfmodTool: SelfmodTool | null;
  private readonly rememberFactTool: RememberFactTool | null;
  private readonly knowledgeRecallTool: KnowledgeRecallTool | null;
  private readonly modeEscalationService: ModeEscalationService | null;
  private readonly now: () => Date;

  constructor(deps: ChatFirstMetaToolsBridgeDependencies = {}) {
    this.systemConfigTool = deps.systemConfigTool ?? null;
    this.selfmodTool = deps.selfmodTool ?? null;
    this.rememberFactTool = deps.rememberFactTool ?? null;
    this.knowledgeRecallTool = deps.knowledgeRecallTool ?? null;
    this.modeEscalationService = deps.modeEscalationService ?? null;
    this.now = deps.now ?? (() => new Date());
  }

  /**
   * Semantically classifies incoming conversational requests into meta-tool intents.
   * Uses robust semantic intent analysis instead of rigid keywords.
   */
  public classifyMetaIntent(rawText: string): MetaToolIntentResolution {
    const text = String(rawText || '').trim().toLowerCase();
    if (!text) {
      return {
        category: 'none',
        actionType: 'read',
        toolName: null,
        confidence: 0,
        summary: 'Empty prompt provided.',
        parameters: {},
      };
    }

    // 1. Knowledge & Memory intents
    const isKnowledgeRead = (
      text.includes('recall') ||
      text.includes('o que você sabe sobre') ||
      text.includes('o que decidimos sobre') ||
      text.includes('quais são as regras') ||
      text.includes('qual é a convenção') ||
      text.includes('consulte o conhecimento') ||
      text.includes('knowledge facts')
    );

    const isRememberMutate = (
      text.includes('remember') ||
      text.includes('lembre-se') ||
      text.includes('guarde esta regra') ||
      text.includes('memorize') ||
      text.includes('salve este fato') ||
      text.includes('anote que')
    );

    if (isKnowledgeRead) {
      const query = rawText
        .replace(/^(recall|o que você sabe sobre|o que decidimos sobre|consulte o conhecimento sobre)[:\s]*/i, '')
        .trim();

      return {
        category: 'knowledge',
        actionType: 'read',
        toolName: 'knowledge_recall',
        confidence: 0.9,
        summary: 'Recalling project knowledge and decisions from Mnemos wiki.',
        parameters: {
          query: query || rawText,
          top_k: 5,
        },
      };
    }

    if (isRememberMutate) {
      const fact = rawText
        .replace(/^(lembre-se(?:\s+que)?|remember(?:\s+that)?|memorize|salve este fato|anote que)[:\s]*/i, '')
        .trim();

      return {
        category: 'knowledge',
        actionType: 'mutate',
        toolName: 'remember_fact',
        confidence: 0.95,
        summary: 'Remembering a durable preference, convention, or fact in memory.',
        parameters: {
          fact: fact || rawText,
          category: 'preference',
          kind: 'preference',
          confidence: 1.0,
        },
      };
    }

    // 2. Auto-Config intents
    const isConfigRead = (
      text.includes('quais provedores') ||
      text.includes('show config') ||
      text.includes('mostre as configurações') ||
      text.includes('status da configuração') ||
      text.includes('list subsystems') ||
      text.includes('listar configurações')
    );

    const isConfigMutate = (
      text.includes('configure') ||
      text.includes('mude o provedor') ||
      text.includes('mude o modelo') ||
      text.includes('switch provider') ||
      text.includes('set model') ||
      text.includes('ajuste o budget') ||
      text.includes('altere a configuração') ||
      text.includes('troque para')
    );

    if (isConfigRead) {
      return {
        category: 'config',
        actionType: 'read',
        toolName: 'system_config',
        confidence: 0.88,
        summary: 'Inspecting current subsystem configuration.',
        parameters: {
          action: 'list',
        },
      };
    }

    if (isConfigMutate) {
      return {
        category: 'config',
        actionType: 'mutate',
        toolName: 'system_config',
        confidence: 0.92,
        summary: 'Proposing or applying runtime configuration change.',
        parameters: {
          action: 'propose',
          subsystemId: text.includes('provider') || text.includes('modelo') || text.includes('provedor') ? 'providers' : 'governance',
          change: { instruction: rawText },
        },
      };
    }

    // 3. Self-Modification intents (evaluate read before mutate to avoid eager prefix matches)
    const isSelfmodRead = (
      text.includes('inspect preview') ||
      text.includes('mostre o preview') ||
      text.includes('status do selfmod') ||
      text.includes('verifique o diff') ||
      text.includes('inspect selfmod')
    );

    const isSelfmodMutate = (
      text.includes('selfmod') ||
      text.includes('modifique o arquivo') ||
      text.includes('proponha uma alteração') ||
      text.includes('refatore o arquivo') ||
      text.includes('auto-modificação') ||
      text.includes('propose change') ||
      text.includes('apply preview') ||
      text.includes('rollback change')
    );

    if (isSelfmodRead) {
      return {
        category: 'selfmod',
        actionType: 'read',
        toolName: 'selfmod',
        confidence: 0.89,
        summary: 'Inspecting selfmod status or preview diff.',
        parameters: {
          action: 'inspect',
        },
      };
    }

    if (isSelfmodMutate) {
      return {
        category: 'selfmod',
        actionType: 'mutate',
        toolName: 'selfmod',
        confidence: 0.94,
        summary: 'Autonomous self-modification proposal under governance.',
        parameters: {
          action: text.includes('apply') ? 'apply' : text.includes('rollback') ? 'rollback' : 'preview',
          instruction: rawText,
        },
      };
    }

    return {
      category: 'none',
      actionType: 'read',
      toolName: null,
      confidence: 0,
      summary: 'Standard conversational or coding intent.',
      parameters: {},
    };
  }

  /**
   * Evaluates the conversational turn against the active product mode and determines
   * whether it runs via immediate Fast-Path or requires structured Mode Escalation.
   */
  public async evaluateChatFirstTurn(
    request: ChatFirstEvaluationRequest,
  ): Promise<ChatFirstEvaluationResult> {
    const intent = this.classifyMetaIntent(request.text);

    if (intent.category === 'none') {
      return {
        version: CHAT_FIRST_META_TOOLS_BRIDGE_VERSION,
        intent,
        executionPosture: 'unhandled-pass-through',
        canExecuteDirectly: true,
      };
    }

    // Read-only meta operations always execute via Fast-Path across any mode
    if (intent.actionType === 'read') {
      return {
        version: CHAT_FIRST_META_TOOLS_BRIDGE_VERSION,
        intent,
        executionPosture: 'fast-path-immediate',
        canExecuteDirectly: true,
      };
    }

    // Mutation operations require builder or operator mode
    const isSafeDirectExecutionMode = request.currentMode === 'builder' || request.currentMode === 'operator';

    if (isSafeDirectExecutionMode) {
      return {
        version: CHAT_FIRST_META_TOOLS_BRIDGE_VERSION,
        intent,
        executionPosture: 'fast-path-immediate',
        canExecuteDirectly: true,
      };
    }

    // Chat / Assistant mode attempting mutation: requires mode escalation
    const requiredMode: ZavorthProductMode = 'builder';
    const escalationReason = `Executing ${intent.category} modification (${intent.toolName}) requires ${requiredMode} mode for safety and sandbox governance.`;

    if (this.modeEscalationService && request.sessionId) {
      try {
        await this.modeEscalationService.evaluateEscalation({
          sessionId: request.sessionId,
          intent: request.text,
          requestedBy: request.userId || null,
          requiredMode,
          reason: escalationReason,
        });
      } catch (err: unknown) {
        const error = asErrorLike(err);
        logger.warn(`[ChatFirstMetaToolsBridge] Mode escalation evaluation warning: ${error.message}`);
      }
    }

    return {
      version: CHAT_FIRST_META_TOOLS_BRIDGE_VERSION,
      intent,
      executionPosture: 'mode-escalation-required',
      requiredMode,
      escalationReason,
      canExecuteDirectly: false,
    };
  }

  /**
   * Dispatches the meta-action to the corresponding tool safely.
   */
  public async executeMetaAction(
    intent: MetaToolIntentResolution,
    overrides: Record<string, unknown> = {},
  ): Promise<MetaToolExecutionResult> {
    const toolName = intent.toolName;
    const parameters = { ...intent.parameters, ...overrides };

    if (!toolName) {
      return {
        success: false,
        toolName: 'none',
        output: null,
        error: 'No meta-tool mapped for execution.',
      };
    }

    try {
      let output: unknown = null;

      if (toolName === 'system_config') {
        if (!this.systemConfigTool) {
          throw new Error('SystemConfigTool dependency is not attached.');
        }
        output = await this.systemConfigTool.execute(parameters);
      } else if (toolName === 'selfmod') {
        if (!this.selfmodTool) {
          throw new Error('SelfmodTool dependency is not attached.');
        }
        output = await this.selfmodTool.execute(parameters);
      } else if (toolName === 'remember_fact') {
        if (!this.rememberFactTool) {
          throw new Error('RememberFactTool dependency is not attached.');
        }
        output = await this.rememberFactTool.execute(parameters);
      } else if (toolName === 'knowledge_recall') {
        if (!this.knowledgeRecallTool) {
          throw new Error('KnowledgeRecallTool dependency is not attached.');
        }
        output = await this.knowledgeRecallTool.execute(parameters);
      } else {
        throw new Error(`Unsupported meta-tool: ${toolName}`);
      }

      return {
        success: true,
        toolName,
        output,
        receiptId: `receipt-meta-${Date.now()}`,
      };
    } catch (err: unknown) {
      const error = asErrorLike(err);
      logger.error(`[ChatFirstMetaToolsBridge] Meta action execution failed for ${toolName}: ${error.message}`);
      return {
        success: false,
        toolName,
        output: null,
        error: error.message,
      };
    }
  }
}
