import type { UniversalCommandDescriptor } from '../../../../contracts/commands/UniversalCommandContract.js';
import type {
  ZavorthCliPostureOptions,
  ZavorthCliAgentOnboardingOptions,
} from './application/contracts/CliCommandOptionContract.js';
import * as path from 'node:path';
import { CrossSurfaceSatelliteBridgeService } from '../../../surface/infrastructure/CrossSurfaceSatelliteBridgeService.js';
import { ShadowCheckpointStoreService } from '../../../../domain/workspace/snapshot/ShadowCheckpointStoreService.js';
import { HashlineAnchorPatcherService } from '../../../../domain/surface/editor/HashlineAnchorPatcherService.js';
import { StagnationAndLoopBreakerService } from '../agent/StagnationAndLoopBreakerService.js';
import { TerminalMermaidRendererService } from '../../../surface/application/services/tui/TerminalMermaidRendererService.js';
import { SessionTimelineNavigatorService } from '../sessions/SessionTimelineNavigatorService.js';
import { TerminalDiffViewerComponent } from '../../../../presentation/cli/components/TerminalDiffViewerComponent.js';
import { SkillLifecycleCuratorService } from '../../../../domain/ecosystem/skills/skills/SkillLifecycleCuratorService.js';
import { ToolRuntimeCodeModeEngine } from '../../infrastructure/ToolRuntimeCodeModeEngine.js';
import { CommandSecurityStaticScannerService } from '../../../security/domain/services/CommandSecurityStaticScannerService.js';
import { PromptCachePrefixOptimizerService } from '../../../providers/domain/PromptCachePrefixOptimizerService.js';

// Lazy-loaded optional CLI commands (may not exist in all deployments).
//
// The module type is deliberately structural rather than
// `typeof import('<module>.js')`. A type-position import is erased by the
// TypeScript compiler but some bundlers and runners hoist it into a real
// require that runs at module load — outside the guard below. A deployment
// that does not ship these commands then fails to load the whole command
// catalog instead of degrading to the honest "command unavailable" answer the
// loaders already return.
/**
 * The option bags are compile-time contracts, not runtime values: the
 * descriptors only need them to type the command call. The command classes
 * are loaded lazily so a deployment without the CLI commands degrades to the
 * honest "command unavailable" answer instead of failing to load the catalog.
 */
type PostureCommandShape = {
  execute(
    args: string[],
    options: ZavorthCliPostureOptions,
  ): { exitCode: number; output: string };
};

type AgentOnboardingCommandShape = {
  execute(
    args: string[],
    options: ZavorthCliAgentOnboardingOptions,
  ): Promise<{ exitCode: number; output: string }>;
};

let ZavorthCliPostureCommand: (new () => PostureCommandShape) | null = null;
let ZavorthCliAgentOnboardingCommand: (new () => AgentOnboardingCommandShape) | null = null;

async function loadPostureCommand() {
  if (!ZavorthCliPostureCommand) {
    try {
      const mod = await import('../../../../presentation/cli/commands/ZavorthCliPostureCommand.js');
      ZavorthCliPostureCommand = mod.ZavorthCliPostureCommand;
    } catch {
      ZavorthCliPostureCommand = null;
    }
  }
}

async function loadAgentOnboardingCommand() {
  if (!ZavorthCliAgentOnboardingCommand) {
    try {
      const mod = await import('../../../../presentation/cli/commands/ZavorthCliAgentOnboardingCommand.js');
      ZavorthCliAgentOnboardingCommand = mod.ZavorthCliAgentOnboardingCommand;
    } catch {
      ZavorthCliAgentOnboardingCommand = null;
    }
  }
}
import { defaultRedeemCommandDescriptor } from './builtin/RedeemCommandDescriptor.js';
import { defaultResourceBudgetCommandDescriptor } from './builtin/ResourceBudgetCommandDescriptor.js';
import { defaultAutomationSchedulerCommandDescriptor } from './builtin/AutomationSchedulerCommandDescriptor.js';
import { createPtcRunCommandDescriptor } from './builtin/PtcRunCommandDescriptor.js';
import { defaultDistributedRelayCommandDescriptor } from './builtin/DistributedRelayCommandDescriptor.js';
import { defaultToolSearchCommandDescriptor } from './builtin/ToolSearchToolDescriptor.js';
import { defaultCompanionModeCommandDescriptor } from './builtin/CompanionModeCommandDescriptor.js';
import { defaultProviderAuthoringCommandDescriptor } from './builtin/ProviderAuthoringCommandDescriptor.js';

let cachedDescriptors: readonly UniversalCommandDescriptor[] | null = null;

/**
 * Memory consolidation port owned by the execution command catalog. The
 * composition root constructs the memory context's consolidator and binds it
 * here; this module never imports the memory domain.
 */
export interface WaveCommandMemoryConsolidationResult {
  factsExtracted: readonly unknown[];
  newRulesPersisted: number;
}

export type WaveCommandMemoryConsolidationPort = {
  consolidate(input: { maxSessionsToScan?: number }): WaveCommandMemoryConsolidationResult;
};

let boundMemoryConsolidator: WaveCommandMemoryConsolidationPort | null = null;

/** Binds the memory consolidation port at the composition root. */
export function bindWaveCommandMemoryConsolidator(port: WaveCommandMemoryConsolidationPort): void {
  boundMemoryConsolidator = port;
}

function buildBuiltinCommandDescriptors(): readonly UniversalCommandDescriptor[] {
  const checkpointStore = new ShadowCheckpointStoreService();
  const anchorPatcher = new HashlineAnchorPatcherService();
  const loopBreaker = new StagnationAndLoopBreakerService();
  const mermaidRenderer = new TerminalMermaidRendererService();
  const timelineNavigator = new SessionTimelineNavigatorService();
  const diffViewer = new TerminalDiffViewerComponent();
  const memoryConsolidator: WaveCommandMemoryConsolidationPort = {
    consolidate(input) {
      if (!boundMemoryConsolidator) {
        throw new Error('Wave command memory consolidation port not bound; bind it at the composition root via bindWaveCommandMemoryConsolidator.');
      }
      return boundMemoryConsolidator.consolidate(input);
    },
  };
  const skillCurator = new SkillLifecycleCuratorService();
  const codeModeEngine = new ToolRuntimeCodeModeEngine();
  const securityScanner = new CommandSecurityStaticScannerService();
    const promptCacheOptimizer = new PromptCachePrefixOptimizerService();
  const satelliteBridge = new CrossSurfaceSatelliteBridgeService();

  return [
    {
      id: 'checkpoint.manage',
      name: 'Checkpoint & Snapshot Manager',
      description: 'Creates, inspects, or reverts workspace and session state checkpoints.',
      toolName: 'checkpoint_manage',
      slashAliases: ['/cp', '/snap'],
      group: 'workspace',
      riskLevel: 'sensitive_approval_required',
      requiresApproval: true,
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            description: 'The action to perform: create, list, or revert.',
            enum: ['create', 'list', 'revert'],
          },
          checkpointId: {
            type: 'string',
            description: 'Optional ID of the checkpoint to revert to.',
          },
          label: {
            type: 'string',
            description: 'Optional label when creating a checkpoint.',
          },
        },
        required: ['action'],
      },
      execute: async (args) => {
        const action = String(args.action || 'list');

        if (action === 'create') {
          const cp = checkpointStore.createCheckpoint(
            [process.cwd()],
            String(args.label || 'Manual checkpoint'),
          );
          return {
            success: true,
            message: `Created checkpoint ${cp.checkpointId}`,
            data: cp,
            formattedOutput: `[Checkpoint] Created: ${cp.checkpointId} (${cp.description})`,
          };
        }

        if (action === 'revert') {
          const targetId = String(args.checkpointId || '');
          const reverted = checkpointStore.rollbackCheckpoint(targetId);
          return {
            success: reverted.success,
            message: reverted.success
              ? `Reverted to checkpoint ${targetId}`
              : `Failed to rollback: ${reverted.errors.join(', ')}`,
            data: reverted,
            formattedOutput: reverted.success
              ? `[Checkpoint] Reverted to ${targetId} (${reverted.restoredFiles.length} files restored)`
              : `[Checkpoint] Error: ${reverted.errors.join(', ')}`,
          };
        }

        const history = checkpointStore.listCheckpoints(20);
        return {
          success: true,
          message: `Found ${history.length} checkpoints`,
          data: history,
          formattedOutput: `[Checkpoint] ${history.length} active checkpoint(s) available.`,
        };
      },
    },
    {
      id: 'patch.apply.anchored',
      name: 'Anchor Line Patcher',
      description: 'Applies drift-resistant fuzzy line-hash patch edits to source files and notebooks.',
      toolName: 'patch_apply_anchored',
      slashAliases: ['/patch', '/apply'],
      group: 'workspace',
      riskLevel: 'sensitive_approval_required',
      requiresApproval: true,
      parameters: {
        type: 'object',
        properties: {
          filePath: { type: 'string', description: 'Target file path' },
          targetContent: { type: 'string', description: 'Content to search and replace' },
          replacementContent: { type: 'string', description: 'New replacement content' },
        },
        required: ['filePath', 'targetContent', 'replacementContent'],
      },
      execute: async (args) => {
        const filePath = String(args.filePath || '');
        const targetContent = String(args.targetContent || '');
        const replacementContent = String(args.replacementContent || '');

        const result = anchorPatcher.applyPatchToFile(filePath, [
          {
            startLine: 1,
            endLine: targetContent.split('\n').length + 1,
            targetContent,
            replacementContent,
          },
        ]);

        return {
          success: result.success,
          message: result.success ? `Patch applied to ${filePath}` : (result.error || 'Patch failed'),
          data: result,
          formattedOutput: result.success
            ? `[Patcher] Applied (${result.appliedReplacements} replacements in ${filePath})`
            : `[Patcher] Failed: ${result.error}`,
        };
      },
    },
    {
      id: 'resilience.loopbreak',
      name: 'Loop & Stagnation Breaker',
      description: 'Diagnoses agent turn trajectory to detect infinite loops or repetitive tool calls and generates escape suggestions.',
      toolName: 'stagnation_diagnose',
      slashAliases: ['/loopbreak', '/unstick'],
      group: 'general',
      riskLevel: 'read_only',
      requiresApproval: false,
      parameters: {
        type: 'object',
        properties: {
          filePath: { type: 'string', description: 'File path being edited repeatedly' },
          contentSnippet: { type: 'string', description: 'Latest turn text content to evaluate' },
        },
      },
      execute: async (args) => {
        const filePath = String(args.filePath || 'generic.ts');
        const contentSnippet = String(args.contentSnippet || '');
        const trigger = loopBreaker.recordEdit(filePath, contentSnippet);

        return {
          success: true,
          message: trigger ? 'Stagnation detected' : 'Agent trajectory is healthy',
          data: trigger,
          formattedOutput: trigger
            ? `[LoopBreaker] Warning: ${trigger.reason}\nSuggested escape: ${trigger.reflectionGuidance}`
            : '[LoopBreaker] Execution trajectory healthy (0 loops detected).',
        };
      },
    },
    {
      id: 'diagram.mermaid',
      name: 'Terminal Mermaid Renderer',
      description: 'Renders architecture flowcharts, state machines, or sequence diagrams directly in ASCII/Unicode format for the terminal.',
      toolName: 'diagram_render_mermaid',
      slashAliases: [],
      group: 'general',
      riskLevel: 'read_only',
      requiresApproval: false,
      parameters: {
        type: 'object',
        properties: {
          source: { type: 'string', description: 'Mermaid diagram source code definition' },
        },
        required: ['source'],
      },
      execute: async (args) => {
        const rendered = mermaidRenderer.render(String(args.source || 'graph TD\nA-->B'));
        return {
          success: true,
          message: 'Diagram rendered',
          data: { rendered },
          formattedOutput: rendered,
        };
      },
    },
    {
      id: 'timeline.navigate',
      name: 'Session Timeline Navigator',
      description: 'Navigates turn history, inspects past tool executions, and hops across historical checkpoints.',
      toolName: 'session_timeline_navigate',
      slashAliases: ['/history'],
      group: 'memory',
      riskLevel: 'read_only',
      requiresApproval: false,
      parameters: {
        type: 'object',
        properties: {
          targetTurnIndex: { type: 'number', description: 'Optional specific turn index to jump to' },
        },
      },
      execute: async (_args, context) => {
        const sessionId = context?.sessionId || 'default';
        const timeline = timelineNavigator.getTimeline(sessionId);
        const turnsCount = timeline ? timeline.totalTurns : 0;
        return {
          success: true,
          message: `Timeline contains ${turnsCount} turns`,
          data: timeline,
          formattedOutput: `[Timeline] Session: ${sessionId} | Total turns: ${turnsCount}`,
        };
      },
    },
    {
      id: 'session.retry',
      name: 'Non-destructive Session Retry',
      description: 'Retries a past user turn by forking the session; the original stays intact and the fork keeps the earlier context.',
      toolName: 'session_retry',
      slashAliases: ['/retry'],
      group: 'memory',
      riskLevel: 'safe_mutation',
      requiresApproval: false,
      parameters: {
        type: 'object',
        properties: {
          turnIndex: { type: 'number', description: 'Optional turn index to retry from; defaults to the latest user turn.' },
        },
      },
      execute: async (args, context) => {
        const sessionId = context?.sessionId || 'default';
        const timeline = timelineNavigator.getTimeline(sessionId);
        if (!timeline || timeline.totalTurns === 0) {
          return {
            success: false,
            message: `Session '${sessionId}' has no turns to retry yet.`,
            error: 'NOTHING_TO_RETRY',
          };
        }
        const requested = Number(args.turnIndex);
        const atTurnIndex = Number.isFinite(requested) && requested >= 1 ? requested : timeline.totalTurns;
        const result = timelineNavigator.retryFromTurn(sessionId, atTurnIndex);
        if (!result.success) {
          return {
            success: false,
            message: result.error || 'Retry failed.',
            error: 'RETRY_FAILED',
          };
        }
        return {
          success: true,
          message: `Retried turn ${result.retriedTurnIndex} into fork ${result.newSessionId}.`,
          data: result,
          formattedOutput: [
            `[Retry] Fork: ${result.newSessionId}`,
            `Retried turn: ${result.retriedTurnIndex} (retained context: ${result.retainedTurns})`,
            'Original session is untouched.',
            `Re-send text: ${result.userText}`,
          ].join('\n'),
        };
      },
    },
    {
      id: 'diff.view',
      name: 'Terminal Diff Viewer',
      description: 'Generates syntax-highlighted unified or side-by-side terminal diffs before making changes.',
      toolName: 'terminal_diff_view',
      slashAliases: ['/diff', '/preview'],
      group: 'workspace',
      riskLevel: 'read_only',
      requiresApproval: false,
      parameters: {
        type: 'object',
        properties: {
          diffText: { type: 'string', description: 'Unified diff text to render' },
        },
        required: ['diffText'],
      },
      execute: async (args) => {
        const formatted = diffViewer.render(String(args.diffText || '--- a/file\n+++ b/file\n@@ -1 +1 @@\n-old\n+new'));
        return {
          success: true,
          message: 'Diff rendered',
          data: { formatted },
          formattedOutput: formatted,
        };
      },
    },
    {
      id: 'memory.consolidate',
      name: 'Autonomous Memory Consolidator',
      description: 'Distills short-term session insights and user preferences into procedural long-term memory.',
      toolName: 'memory_consolidate',
      slashAliases: ['/consolidate', '/learn'],
      group: 'memory',
      riskLevel: 'safe_mutation',
      requiresApproval: false,
      execute: async () => {
        const result = memoryConsolidator.consolidate({ maxSessionsToScan: 10 });
        return {
          success: true,
          message: `Consolidated ${result.factsExtracted.length} procedural insights`,
          data: result,
          formattedOutput: `[Memory] Consolidated ${result.factsExtracted.length} insights into long-term memory (${result.newRulesPersisted} new rules).`,
        };
      },
    },
    {
      id: 'skills.curate',
      name: 'Skill Lifecycle Curator',
      description: 'Audits skill usage scores, prunes obsolete tools, and promotes emerging automation patterns.',
      toolName: 'skill_lifecycle_curate',
      slashAliases: ['/curate', '/skills-clean'],
      group: 'general',
      riskLevel: 'safe_mutation',
      requiresApproval: false,
      execute: async () => {
        const report = skillCurator.auditSkillLifecycles();
        return {
          success: true,
          message: `Curator audited ${report.totalSkills} skills`,
          data: report,
          formattedOutput: `[Skills] Audited ${report.totalSkills} skills: ${report.activeCount} active, ${report.staleCount} stale, ${report.archivedCount} archived.`,
        };
      },
    },
    {
      id: 'tool.batch.codemode',
      name: 'Tool Code Mode Engine',
      description: 'Executes chained multi-tool operations in a sandboxed JavaScript runtime in a single round-trip.',
      toolName: 'tool_batch_codemode',
      slashAliases: ['/codemode', '/batch'],
      group: 'general',
      riskLevel: 'sensitive_approval_required',
      requiresApproval: true,
      parameters: {
        type: 'object',
        properties: {
          script: { type: 'string', description: 'JavaScript code orchestrating tools via tools.call()' },
        },
        required: ['script'],
      },
      execute: async (args) => {
        const script = String(args.script || '');
        const execution = await codeModeEngine.executeScript({ script });
        return {
          success: execution.success,
          message: execution.success ? 'Code mode execution completed' : (execution.error || 'Code mode failed'),
          data: execution,
          formattedOutput: execution.success
            ? `[CodeMode] Completed in ${execution.executionTimeMs}ms (${execution.executedToolCallsCount} tool calls).`
            : `[CodeMode] Error: ${execution.error}`,
        };
      },
    },
    {
      id: 'security.scan',
      name: 'Command Security Static Scanner',
      description: 'Pre-scans shell commands for homoglyph spoofing, pipe-to-interpreter, and destructive patterns.',
      toolName: 'command_security_scan',
      slashAliases: ['/scan', '/sec-check'],
      group: 'general',
      riskLevel: 'read_only',
      requiresApproval: false,
      parameters: {
        type: 'object',
        properties: {
          commandLine: { type: 'string', description: 'Shell command line to scan' },
        },
        required: ['commandLine'],
      },
      execute: async (args) => {
        const scan = securityScanner.scan(String(args.commandLine || ''));
        return {
          success: true,
          message: scan.safe ? 'Command is clean and safe' : `Security violation: ${scan.violations.map((v) => v.message).join(', ')}`,
          data: scan,
          formattedOutput: scan.safe ? '[Security] Command is safe.' : `[Security] VIOLATIONS: ${scan.violations.map((v) => v.message).join(', ')}`,
        };
      },
    },
    {
      id: 'mesh.cache.optimize',
      name: 'Prompt Cache Optimizer',
      description: 'Inspects and aligns static prompt prefix blocks to maximize provider prompt caching hit rate.',
      toolName: 'prompt_cache_optimize',
      slashAliases: ['/cache-opt', '/prefix'],
      group: 'general',
      riskLevel: 'read_only',
      requiresApproval: false,
      parameters: {
        type: 'object',
        properties: {
          systemPrompt: { type: 'string', description: 'System prompt content to optimize' },
        },
        required: ['systemPrompt'],
      },
      execute: async (args) => {
        const optimized = promptCacheOptimizer.buildOptimizedPrompt({
          systemPrompt: String(args.systemPrompt || ''),
          conversationHistory: [],
          currentTurnPrompt: '',
        });
        return {
          success: true,
          message: `Optimized prompt prefix (${optimized.cachedPrefixTokensEstimate} prefix tokens)`,
          data: optimized,
          formattedOutput: `[PromptCache] Prefix Tokens: ${optimized.cachedPrefixTokensEstimate} | Dynamic Suffix: ${optimized.dynamicSuffixTokensEstimate}`,
        };
      },
    },
    {
      id: 'satellite.pair',
      name: 'Satellite Device Pairing',
      description: 'Generates pairing tokens and establishes WebRemote companion sessions with mobile/browser devices.',
      toolName: 'satellite_device_pair',
      slashAliases: ['/satellite'],
      group: 'network',
      riskLevel: 'sensitive_approval_required',
      requiresApproval: true,
      execute: async () => {
        const token = satelliteBridge.getPairingToken();
        return {
          success: true,
          message: `Pairing token: ${token}`,
          data: { pairingToken: token },
          formattedOutput: `[Satellite] Active pairing token: ${token}`,
        };
      },
    },
    {
      id: 'bot.manage',
      name: 'Autonomous Bot & Persona Manager',
      description: 'Lists, creates, inspects, and manages specialized autonomous personas.',
      toolName: 'bot_manage',
      slashAliases: ['/bot', '/persona', '/bots', '/review'],
      group: 'general',
      riskLevel: 'safe_mutation',
      requiresApproval: false,
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            description: 'Action to perform: list, create, inspect, delete, chat, review, posture, memory, or pipeline',
            enum: ['list', 'create', 'inspect', 'delete', 'chat', 'review', 'posture', 'memory', 'pipeline'],
          },
          target: {
            type: 'string',
            description: 'Persona ID, topic, or pipeline chain',
          },
        },
        required: ['action'],
      },
      execute: async (args: Record<string, unknown>) => {
        const { DynamicPersonaCompilerService } = await import('../agent/roster/DynamicPersonaCompilerService.js');
        const { createPersonasRuntime } = await import('../../../../infrastructure/personas/createPersonasRuntime.js');
        const runtime = createPersonasRuntime({ defaultPersonaId: 'executor', taskRunner: null });
        await runtime.personaStore.initialize();
        await runtime.circleStore.initialize();
        const registry = runtime.personas;
        const action = String(args.action || 'list').toLowerCase();
        const target = String(args.target || '').trim();

        if (action === 'review') {
          const { PeerReviewAdvisoryService } = await import('../agent/advisory/PeerReviewAdvisoryService.js');
          const advisory = new PeerReviewAdvisoryService();
          const debate = await advisory.conductDialecticDebate(target || 'Proposed changes');
          return {
            success: true,
            message: `Peer review debate completed on "${debate.topic}".`,
            data: debate,
            formattedOutput: `[Peer Review: "${debate.topic}"]\nThesis (${debate.thesis.name}): ${debate.thesis.position}\nAntithesis (${debate.antithesis.name}): ${debate.antithesis.position}\nRecommendation: ${debate.synthesis.actionableRecommendation}`,
          };
        }

        if (action === 'create') {
          const { legacyCreateToCanonical } = await import('../../../../infrastructure/personas/LegacyPersonaAdapter.js');
          const compiler = new DynamicPersonaCompilerService();
          const compiled = await compiler.compileFromIntent({ userIntent: target });
          const persona = await registry.bringIntoBeing(legacyCreateToCanonical(compiled));
          return {
            success: true,
            message: `Created persona @${persona.id} (${persona.displayName}) with isolation: ${persona.isolationMode}`,
            data: persona,
            formattedOutput: `[Bot] Created persona @${persona.id} (${persona.displayName})\nRole: ${persona.vocation}\nMode: ${persona.isolationMode}`,
          };
        }

        if (action === 'inspect') {
          let persona;
          try { persona = await registry.describe(target.replace(/^@+/, '').toLowerCase()); } catch { return { success: false, message: `Persona @${target} not found.`, error: `Persona @${target} not found.` }; }
          return {
            success: true,
            message: `Persona @${persona.id} details retrieved.`,
            data: persona,
            formattedOutput: `[Bot: @${persona.id}] ${persona.displayName}\nRole: ${persona.vocation}\nMode: ${persona.isolationMode}\nTools: ${persona.allowedTools?.join(', ') || 'all'}`,
          };
        }

        if (action === 'delete') {
          try {
            await registry.dismiss(target.replace(/^@+/, '').toLowerCase());
            return { success: true, message: `Deleted @${target}`, formattedOutput: `[Bot] Deleted persona @${target}` };
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            return { success: false, message: `Failed to delete @${target}: ${message}`, formattedOutput: `[Bot] Failed to delete @${target}: ${message}` };
          }
        }

        if (action === 'chat') {
          const { EnsemblePersonaTaskRunner } = await import('../agent/roster/EnsemblePersonaTaskRunner.js');
          const { getRuntimeCompositionRoot } = await import('../agent/RuntimeCompositionRoot.js');
          const { createPersonasRuntime: createRuntime } = await import('../../../../infrastructure/personas/createPersonasRuntime.js');
          let persona;
          try { persona = await registry.describe(target.replace(/^@+/, '').toLowerCase()); } catch { return { success: false, message: `Persona @${target} not found.`, error: `Persona @${target} not found.` }; }
          const runner = new EnsemblePersonaTaskRunner(null, getRuntimeCompositionRoot('cli').getLlmRuntimeService());
          const prompt = String(args.prompt || target || 'status check');
          const canonical = createRuntime({ defaultPersonaId: 'executor', taskRunner: runner });
          const result = await canonical.personas.invokePersona(persona.id, prompt);
          return {
            success: true,
            message: `Persona @${persona.id} response received.`,
            data: result,
            formattedOutput: `[Bot: @${persona.id}]\n${result.output}`,
          };
        }

        if (action === 'posture') {
          const { LivingPersonaEntity } = await import('../agent/roster/LivingPersonaEntity.js');
          const { PersonaDiskMemoryProvider } = await import('../agent/roster/PersonaMemoryProvider.js');
          let persona;
          try { persona = await registry.describe(target.replace(/^@+/, '').toLowerCase()); } catch { return { success: false, message: `Persona @${target} not found.`, error: `Persona @${target} not found.` }; }
          const memoryProvider = new PersonaDiskMemoryProvider((runtime.personaStore as unknown as { personasDir: string }).personasDir);
          const entity = new LivingPersonaEntity(
            {
              id: persona.id,
              name: persona.displayName,
              posture: persona.posture && Object.keys(persona.posture).length > 0 ? { ...persona.posture } : { caution: 0.5, directness: 0.8 },
              memoryNamespace: `persona:${persona.id}`,
              isolationMode: (persona.isolationMode === 'desktop' || persona.isolationMode === 'microvm' ? 'direct' : persona.isolationMode) as 'direct',
              allowedTools: persona.allowedTools ? [...persona.allowedTools] : [],
            },
            memoryProvider,
          );
          if (args.delta && typeof args.delta === 'object') {
            entity.updatePosture(args.delta as Record<string, number>);
            await registry.revise(persona.id, { posture: entity.getPosture() });
          }
          const currentPosture = entity.getPosture();
          return {
            success: true,
            message: `Posture for @${persona.id} retrieved/updated.`,
            data: currentPosture,
            formattedOutput: `[Bot Posture: @${persona.id}] caution: ${currentPosture.caution}, directness: ${currentPosture.directness}`,
          };
        }

        if (action === 'memory') {
          const { LivingPersonaEntity } = await import('../agent/roster/LivingPersonaEntity.js');
          const { PersonaDiskMemoryProvider } = await import('../agent/roster/PersonaMemoryProvider.js');
          let persona;
          try { persona = await registry.describe(target.replace(/^@+/, '').toLowerCase()); } catch { return { success: false, message: `Persona @${target} not found.`, error: `Persona @${target} not found.` }; }
          const memoryProvider = new PersonaDiskMemoryProvider((runtime.personaStore as unknown as { personasDir: string }).personasDir);
          const entity = new LivingPersonaEntity(
            {
              id: persona.id,
              name: persona.displayName,
              posture: persona.posture && Object.keys(persona.posture).length > 0 ? { ...persona.posture } : { caution: 0.5, directness: 0.8 },
              memoryNamespace: `persona:${persona.id}`,
              isolationMode: (persona.isolationMode === 'desktop' || persona.isolationMode === 'microvm' ? 'direct' : persona.isolationMode) as 'direct',
              allowedTools: persona.allowedTools ? [...persona.allowedTools] : [],
            },
            memoryProvider,
          );
          const op = String(args.op || 'query').toLowerCase();
          if (op === 'clear') {
            await entity.clearMemories();
            return {
              success: true,
              message: `Cleared memories for @${persona.id}.`,
              formattedOutput: `[Bot Memory: @${persona.id}] All memories cleared.`,
            };
          }
          if (op === 'store' && args.fact) {
            await entity.storeMemory(String(args.fact));
          }
          const memories = await entity.queryMemories(String(args.query || ''), 10);
          return {
            success: true,
            message: `Retrieved ${memories.length} memories for @${persona.id}.`,
            data: memories,
            formattedOutput: `[Bot Memory: @${persona.id}] ${memories.length} entries found.`,
          };
        }

        if (action === 'pipeline') {
          const { EnsemblePersonaTaskRunner } = await import('../agent/roster/EnsemblePersonaTaskRunner.js');
          const { getRuntimeCompositionRoot } = await import('../agent/RuntimeCompositionRoot.js');
          const { createPersonasRuntime: createRuntime2 } = await import('../../../../infrastructure/personas/createPersonasRuntime.js');
          const runner = new EnsemblePersonaTaskRunner(null, getRuntimeCompositionRoot('cli').getLlmRuntimeService());
          const pipelineExecutor = createRuntime2({ defaultPersonaId: 'executor', taskRunner: runner }).pipeline!;
          const chainParts = target.split(/\s*->\s*/).map((s) => s.replace(/^@+/, '').trim()).filter(Boolean);
          if (chainParts.length < 2) {
            return { success: false, message: 'Pipeline requires at least two stages connected with ->', error: 'Invalid pipeline' };
          }
          const res = await pipelineExecutor.execute({
            chain: chainParts,
            initialPrompt: String(args.prompt || 'Execute pipeline'),
          });
          return {
            success: res.ok,
            message: res.ok ? 'Pipeline executed successfully.' : 'Pipeline failed.',
            data: res,
            formattedOutput: `[Pipeline: ${chainParts.join(' -> ')}]\n${res.finalOutput}`,
            error: res.error ?? undefined,
          };
        }

        const personas = await registry.listPersonas();
        const summary = personas.map((p) => `• @${p.id} (${p.displayName}) - ${p.vocation} [${p.isolationMode}]`).join('\n');
        return {
          success: true,
          message: `Roster has ${personas.length} registered persona(s).`,
          data: personas,
          formattedOutput: `[Zavorth Personas Roster]\n${summary}`,
        };
      },
    },
    {
      id: 'governance.posture',
      name: 'Governance Posture Inspector',
      description: 'Evaluates and displays Zavorth unified fail-closed approval posture for tools and actions.',
      toolName: 'governance_posture',
      slashAliases: ['/posture', '/governance', 'posture', 'governance'],
      group: 'general',
      riskLevel: 'read_only',
      requiresApproval: false,
      parameters: {
        type: 'object',
        properties: {
          tool: {
            type: 'string',
            description: 'Optional tool name to evaluate specific posture (e.g. shell.exec, provider.secret). If omitted, evaluates default tools.',
          },
          profileId: {
            type: 'string',
            description: 'Optional profile policy ID (e.g. personal, developer).',
          },
          autonomyLevel: {
            type: 'string',
            description: 'Autonomy level to evaluate against.',
            enum: ['conservative', 'balanced', 'advanced', 'business', 'owner'],
          },
          riskBudgetMode: {
            type: 'string',
            description: 'Risk budget mode to evaluate against.',
            enum: ['observer', 'operator', 'autopilot'],
          },
          workspace: {
            type: 'string',
            description: 'Workspace root path for approval leases.',
          },
          json: {
            type: 'boolean',
            description: 'Output machine-readable JSON format.',
          },
        },
      },
      execute: async (args) => {
        await loadPostureCommand();
        if (!ZavorthCliPostureCommand) {
          return {
            success: false,
            message: 'Posture command not available (CLI commands not deployed)',
            error: 'COMMAND_UNAVAILABLE',
          };
        }
        const postureCmd = new ZavorthCliPostureCommand();
        const tool = args.tool ? String(args.tool) : (Array.isArray(args._) ? String(args._[0] || '') : '');
        const argv: string[] = [];
        if (tool && tool !== 'posture' && tool !== '/posture') {
          argv.push(tool);
        }
        if (args.json) {
          argv.push('--json');
        }
        const options: ZavorthCliPostureOptions = {
          json: Boolean(args.json),
          profileId: args.profileId ? String(args.profileId) : undefined,
          autonomyLevel: args.autonomyLevel as ZavorthCliPostureOptions['autonomyLevel'],
          riskBudgetMode: args.riskBudgetMode as ZavorthCliPostureOptions['riskBudgetMode'],
          workspace: args.workspace ? String(args.workspace) : undefined,
        };
        const result = postureCmd.execute(argv, options);
        return {
          success: result.exitCode === 0,
          message: result.exitCode === 0 ? 'Posture evaluation succeeded.' : 'Posture evaluation failed.',
          formattedOutput: result.output,
          data: result.output,
        };
      },
    },
    {
      id: 'agent.harness',
      name: 'External Agent Harness & Onboarding',
      description: 'Discovers, probes, and onboards candidate external agents into the supervised Zavorth harness.',
      toolName: 'external_agent_harness',
      slashAliases: ['/agent', '/harness', 'agent', 'harness', '/agents', 'agents'],
      group: 'local_control',
      riskLevel: 'sensitive_approval_required',
      requiresApproval: true,
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            description: 'Action to perform: add (probe and onboard agent), discover (scan standard runtimes), list, or inspect.',
            enum: ['add', 'discover', 'list', 'inspect'],
          },
          command: {
            type: 'string',
            description: 'Target command or executable to probe (required for add and inspect).',
          },
          cwd: {
            type: 'string',
            description: 'Working directory for discovery probe.',
          },
          json: {
            type: 'boolean',
            description: 'Output machine-readable JSON format.',
          },
        },
        required: ['action'],
      },
      execute: async (args) => {
        await loadAgentOnboardingCommand();
        if (!ZavorthCliAgentOnboardingCommand) {
          return {
            success: false,
            message: 'Agent onboarding command not available (CLI commands not deployed)',
            error: 'COMMAND_UNAVAILABLE',
          };
        }
        const agentCmd = new ZavorthCliAgentOnboardingCommand();
        const action = args.action ? String(args.action).toLowerCase() : (Array.isArray(args._) ? String(args._[0] || 'discover').toLowerCase() : 'discover');
        const targetCommand = args.command ? String(args.command) : (Array.isArray(args._) && args._.length > 1 ? args._.slice(1).join(' ') : '');
        const argv: string[] = [action];
        if (targetCommand) {
          argv.push(targetCommand);
        }
        if (args.json) {
          argv.push('--json');
        }
        const options: ZavorthCliAgentOnboardingOptions = {
          json: Boolean(args.json),
          cwd: args.cwd ? String(args.cwd) : undefined,
        };
        const result = await agentCmd.execute(argv, options);
        return {
          success: result.exitCode === 0,
          message: result.exitCode === 0 ? 'External agent action succeeded.' : 'External agent action failed.',
          formattedOutput: result.output,
          data: result.output,
        };
      },
    },
    defaultRedeemCommandDescriptor,
    defaultResourceBudgetCommandDescriptor,
    defaultAutomationSchedulerCommandDescriptor,
    defaultDistributedRelayCommandDescriptor,
    defaultToolSearchCommandDescriptor,
    defaultCompanionModeCommandDescriptor,
    defaultProviderAuthoringCommandDescriptor,
    createPtcRunCommandDescriptor(),
  ];
}

export function getBuiltinCommandDescriptors(): readonly UniversalCommandDescriptor[] {
  if (!cachedDescriptors) {
    cachedDescriptors = buildBuiltinCommandDescriptors();
  }
  return cachedDescriptors;
}

export const getBuiltinWaveCommandDescriptors = getBuiltinCommandDescriptors;
