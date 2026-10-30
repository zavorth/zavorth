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
 *
 * Consumed by the web conversation turn (`WebAppConversationService`): a turn
 * whose text maps to a meta-tool either executes through the agent tool
 * runtime or surfaces the pending mode-escalation request, instead of being
 * forwarded to the model as free text.
 */

import { logger } from '../../../../ai-gateway/shared/utils/logger.js';
import type { ModeEscalationService } from '../../../../application/services/ModeEscalationService.js';
import type { ZavorthProductMode } from '../../../../application/services/ProductModeService.js';
import type { ModeEscalationEvaluation } from '../../../../contracts/core/ModeEscalationContract.js';
import type { ProofLedgerService } from '../proof/ProofLedgerService.js';
import type { UniversalAgentToolRuntime } from './flows/AgentRunToolRuntimeHandsExecutor.js';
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
  /** Pending mode-escalation request the operator must resolve, when one exists. */
  readonly approvalRequestId?: string | null;
};

export type MetaToolExecutionResult = {
  readonly success: boolean;
  readonly toolName: string;
  readonly output: unknown;
  readonly error?: string;
  readonly receiptId?: string;
};

export interface ChatFirstMetaToolsBridgeDependencies {
  /** Canonical agent tool runtime; meta-tools are resolved and executed through it. */
  readonly toolRuntime?: Pick<UniversalAgentToolRuntime, 'executeTool' | 'hasTool'> | null;
  readonly modeEscalationService?: Pick<ModeEscalationService, 'evaluateEscalation'> | null;
  /** Central proof ledger; every executed meta-action leaves a durable receipt. */
  readonly receiptLedger?: Pick<ProofLedgerService, 'append'> | null;
}

export class ChatFirstMetaToolsBridgeService {
  private readonly toolRuntime: Pick<UniversalAgentToolRuntime, 'executeTool' | 'hasTool'> | null;
  private readonly modeEscalationService: Pick<ModeEscalationService, 'evaluateEscalation'> | null;
  private readonly receiptLedger: Pick<ProofLedgerService, 'append'> | null;

  constructor(deps: ChatFirstMetaToolsBridgeDependencies = {}) {
    this.toolRuntime = deps.toolRuntime ?? null;
    this.modeEscalationService = deps.modeEscalationService ?? null;
    this.receiptLedger = deps.receiptLedger ?? null;
  }

  /**
   * Classifies a conversational turn into a meta-tool intent.
   *
   * This is a deterministic keyword/phrase table, not a semantic model: each
   * category below matches explicit operator phrasings (English and
   * Portuguese). Free-form coding requests intentionally match nothing and
   * pass through to the agent runtime.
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

    // 3. Container Engine intents (read/set active CRM engine)
    const isEngineRead = (
      text.includes('qual engine') ||
      text.includes('qual container engine') ||
      text.includes('engine ativa') ||
      text.includes('engine activa') ||
      text.includes('mostre as engines') ||
      text.includes('liste as engines') ||
      text.includes('engine disponível') ||
      text.includes('engine disponiveis') ||
      text.includes('container engine')
    );

    const isEngineMutate = (
      text.includes('troque para') ||
      text.includes('trocar para') ||
      text.includes('mude a engine') ||
      text.includes('mudar a engine') ||
      text.includes('defina a engine') ||
      text.includes('use docker') ||
      text.includes('use podman') ||
      text.includes('use local-jail') ||
      text.includes('use firecracker') ||
      text.includes('use wasm') ||
      text.includes('set engine') ||
      text.includes('engine para')
    );

    if (isEngineRead) {
      return {
        category: 'config',
        actionType: 'read',
        toolName: 'system_config',
        confidence: 0.9,
        summary: 'Inspecting container engines available in the CRM.',
        parameters: {
          action: 'list',
          subsystemId: 'container-engine',
        },
      };
    }

    if (isEngineMutate) {
      // Extract engine name from common phrasings
      const engineMatch = rawText.match(/(?:troque para|trocar para|mude a engine|mudar a engine|defina a engine|use|set engine|engine para)\s+(\S+)/i);
      const engineName = engineMatch ? engineMatch[1] : undefined;

      return {
        category: 'config',
        actionType: 'mutate',
        toolName: 'system_config',
        confidence: 0.92,
        summary: 'Proposing or applying container engine change.',
        parameters: {
          action: 'configure',
          subsystemId: 'container-engine',
          change: {
            action: 'set',
            engineName: engineName || '',
          },
          rationale: rawText,
          expectedOutcome: engineName
            ? `Active container engine changed to "${engineName}".`
            : 'Active container engine changed.',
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

    const escalation = await this.evaluateEscalation(request, requiredMode, escalationReason);

    // The mode service owns the decision. When the session already holds a
    // grant covering this mutation the turn proceeds; otherwise the pending
    // request is surfaced so the operator resolves it explicitly — the
    // evaluation result is the contract, not a side effect.
    if (escalation?.allowed) {
      return {
        version: CHAT_FIRST_META_TOOLS_BRIDGE_VERSION,
        intent,
        executionPosture: 'fast-path-immediate',
        requiredMode: (escalation.request?.requiredMode ?? requiredMode) as ZavorthProductMode,
        canExecuteDirectly: true,
        approvalRequestId: null,
      };
    }

    return {
      version: CHAT_FIRST_META_TOOLS_BRIDGE_VERSION,
      intent,
      executionPosture: 'mode-escalation-required',
      requiredMode: (escalation?.request?.requiredMode ?? requiredMode) as ZavorthProductMode,
      escalationReason,
      canExecuteDirectly: false,
      approvalRequestId: escalation?.request?.id ?? null,
    };
  }

  private async evaluateEscalation(
    request: ChatFirstEvaluationRequest,
    requiredMode: ZavorthProductMode,
    reason: string,
  ): Promise<ModeEscalationEvaluation | null> {
    if (!this.modeEscalationService || !request.sessionId) {
      return null;
    }
    try {
      return await this.modeEscalationService.evaluateEscalation({
        sessionId: request.sessionId,
        intent: request.text,
        requestedBy: request.userId || null,
        requiredMode,
        reason,
      });
    } catch (err: unknown) {
      const error = asErrorLike(err);
      logger.warn(`[ChatFirstMetaToolsBridge] Mode escalation evaluation failed: ${error.message}`);
      return null;
    }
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

    if (!this.toolRuntime) {
      return {
        success: false,
        toolName,
        output: null,
        error: 'Agent tool runtime is not attached.',
      };
    }

    if (this.toolRuntime.hasTool && !this.toolRuntime.hasTool(toolName)) {
      return {
        success: false,
        toolName,
        output: null,
        error: `Meta-tool ${toolName} is not registered in the agent tool runtime.`,
      };
    }

    try {
      const output = await this.toolRuntime.executeTool(toolName, parameters);
      const receiptId = this.recordReceipt(intent, toolName, 'ok', null);
      return {
        success: true,
        toolName,
        output,
        receiptId: receiptId ?? undefined,
      };
    } catch (err: unknown) {
      const error = asErrorLike(err);
      logger.error(`[ChatFirstMetaToolsBridge] Meta action execution failed for ${toolName}: ${error.message}`);
      this.recordReceipt(intent, toolName, 'failed', error.message);
      return {
        success: false,
        toolName,
        output: null,
        error: error.message,
      };
    }
  }

  /**
   * Writes the governed receipt for an executed meta-action into the central
   * proof ledger. Returns the durable event id, or null when no ledger is
   * attached (a missing ledger never blocks the action it is describing).
   */
  private recordReceipt(
    intent: MetaToolIntentResolution,
    toolName: string,
    status: 'ok' | 'failed',
    error: string | null,
  ): string | null {
    if (!this.receiptLedger) {
      return null;
    }
    try {
      const event = this.receiptLedger.append({
        runId: null,
        kind: intent.category === 'knowledge' ? 'memory' : intent.category === 'config' ? 'system' : 'action',
        surface: 'chat-first',
        title: `chat-first meta-tool: ${toolName}`,
        summary: intent.summary,
        status,
        riskLevel: intent.actionType === 'mutate' ? 'medium' : 'low',
        approvalId: null,
        artifacts: [],
        source: 'ChatFirstMetaToolsBridgeService',
        metadata: {
          category: intent.category,
          actionType: intent.actionType,
          confidence: intent.confidence,
          error,
        },
      });
      return event.id;
    } catch (err: unknown) {
      const failure = asErrorLike(err);
      logger.warn(`[ChatFirstMetaToolsBridge] Receipt write failed for ${toolName}: ${failure.message}`);
      return null;
    }
  }
}
