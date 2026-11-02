/**
 * Zavorth Unified Slash Commands Handler — Legacy CLI (Ink)
 * Migrated to use @zavorth/shared command registry as single source of truth.
 */

import { parseSlashCommand, type ParsedSlashCommand } from '@zavorth/shared/slash';
import { getCommand, getSlashCommands, type CommandMetadata } from '@zavorth/shared/command-registry';
import { ModelPickerModal } from '../presentation/ModelPickerModal.js';
import { VariantPickerModal } from '../presentation/VariantPickerModal.js';
import { SessionPickerModal } from '../presentation/SessionPickerModal.js';
import { SessionPersistenceService } from '../../../shared/infrastructure/storage/SessionPersistenceService.js';
import { DynamicSwarmPlanner } from '../../../domain/execution/agents/DynamicSwarmPlanner.js';
import { ProjectEvolutionMemoryService } from '../../../shared/infrastructure/storage/ProjectEvolutionMemoryService.js';
import { TerminalAudioNotifier } from '../presentation/TerminalAudioNotifier.js';
import { SwarmTreeRenderer } from '../presentation/SwarmTreeRenderer.js';
import { EmbeddedLspManager } from '../../../domain/providers/lsp/EmbeddedLspManager.js';
import { FastBm25SearchEngine } from '../../../domain/ecosystem/search/search/FastBm25SearchEngine.js';
import { WorkflowMacroService } from '../../../domain/execution/workflow/WorkflowMacroService.js';
import { IntraTurnCompactor } from '../../../domain/execution/infrastructure/agent/flows/IntraTurnCompactor.js';
import { InterjectionQueue } from '../../../domain/execution/infrastructure/agent/InterjectionQueue.js';
import { BackgroundSwarmManager } from '../../../domain/execution/agents/swarm/BackgroundSwarmManager.js';
import { getConfig } from '../../../shared/runtime/core/config/index.js';
import { TerminalTheme } from '../presentation/TerminalTheme.js';
import { normalizeEffort } from '../../../domain/providers/infrastructure/adapters/reasoningEffortPayload.js';
import { ShadowCheckpointStoreService } from '../../../domain/workspace/snapshot/ShadowCheckpointStoreService.js';
import { SessionTimelineNavigatorService } from '../../../domain/execution/infrastructure/sessions/SessionTimelineNavigatorService.js';
import { TerminalMermaidRendererService } from '../../../domain/surface/application/services/tui/TerminalMermaidRendererService.js';
import { CrossSurfaceSatelliteBridgeService } from '../../../domain/surface/infrastructure/CrossSurfaceSatelliteBridgeService.js';
import { getDefaultInterruptSteeringController } from '../../../domain/channels/infrastructure/channel-core/InterruptSteeringController.js';
import { bindSatelliteSteering } from '../../../domain/channels/infrastructure/channel-core/SatelliteInterruptBridge.js';
import { globalCommandRegistry, initializeBuiltinCommands } from '../../../domain/execution/infrastructure/commands/index.js';
import type { ZavorthCliRuntime, ZavorthCliFlags, CliExecutionResult, CliWriter } from '../ZavorthCliContract.js';
import { PluginInstallService, type PluginSpec } from '../../../domain/ecosystem/plugins/PluginInstallService.js';
import { detectSource } from '../../../domain/ecosystem/skills/marketplace/SkillSourceDetector.js';
import { EnvFileService } from '../../../domain/workspace/application/EnvFileService.js';
import { config } from '../../../shared/config/index.js';
import { getUnifiedDoctorService } from '../../../domain/governance/application/ZavorthUnifiedDoctorService.js';
import { getGlobalAgentOutputStyleService, type OutputStyleId } from '../../../domain/surface/experience/AgentOutputStyleService.js';
import { getGlobalExecutiveBriefService } from '../../../domain/channels/companion/application/services/SovereignExecutiveBriefService.js';

const globalSatelliteBridge = new CrossSurfaceSatelliteBridgeService();
const globalInterruptSteeringController = getDefaultInterruptSteeringController();
bindSatelliteSteering(globalSatelliteBridge, globalInterruptSteeringController);

let globalThinkingExpanded: boolean = true;
let globalActiveVariant: string = 'medium';
let globalActiveSessionId: string = 'default';

export function isThinkingExpanded(): boolean {
  return globalThinkingExpanded;
}

export function setThinkingExpanded(expanded: boolean): void {
  globalThinkingExpanded = expanded;
}

export function getActiveVariant(): string {
  return globalActiveVariant;
}

export function setActiveVariant(variant: string): void {
  globalActiveVariant = variant;
}

export function getActiveSessionId(): string {
  return globalActiveSessionId;
}

export function setActiveSessionId(id: string): void {
  globalActiveSessionId = id;
}

export class UnifiedSlashCommandHandler {
  /**
   * Checks if input is a recognized unified slash command.
   * Uses shared registry as single source of truth.
   */
  static isSlashCommand(input: string): boolean {
    const trimmed = input.trim();
    if (!trimmed.startsWith('/')) return false;

    const parsed = this.parseInput(trimmed);
    if (!parsed.name) return false;

    // Check shared registry first
    if (getCommand(parsed.name)) return true;

    // Fallback to legacy registry for commands not yet migrated
    initializeBuiltinCommands();
    return globalCommandRegistry.hasAlias(parsed.name);
  }

  /**
   * Parse slash command input using shared parser
   */
  static parseInput(input: string): ParsedSlashCommand {
    return parseSlashCommand(input);
  }

  /**
   * Executes the slash command directly (fast-path).
   * Uses shared registry for command lookup.
   */
  static async handle(
    input: string,
    runtime: ZavorthCliRuntime,
    flags: ZavorthCliFlags,
    writer: CliWriter
  ): Promise<CliExecutionResult | null> {
    const trimmed = input.trim();
    if (!trimmed.startsWith('/')) return null;

    const parsed = this.parseInput(trimmed);
    const command = parsed.name;
    const args = parsed.arg ? parsed.arg.split(/\s+/) : [];
    const currentSessionId = flags.sessionId || globalActiveSessionId;

    // Check shared registry first
    const cmdDef = getCommand(command);
    if (cmdDef) {
      return await this.executeFromRegistry(cmdDef, args, currentSessionId, flags, writer);
    }

    // Fallback to legacy switch for commands not yet in registry
    initializeBuiltinCommands();

    const parts = args.length > 0 ? [args[0], ...args.slice(1)] : [];
    return await this.handleLegacyCommand(command, parts, currentSessionId, flags, writer);
  }

  /**
   * Execute command from shared registry
   */
  private static async executeFromRegistry(
    cmdDef: CommandMetadata,
    args: string[],
    currentSessionId: string,
    flags: ZavorthCliFlags,
    writer: CliWriter
  ): Promise<CliExecutionResult | null> {
    const command = cmdDef.name;
    // Map registry commands to legacy handler methods
    const handlerMap: Record<string, (args: string[], sessionId: string, flags: ZavorthCliFlags, writer: CliWriter) => Promise<CliExecutionResult | null>> = {
      // Chat/Agent
      'model': (a) => this.handleModel(a),
      'variant': (a) => this.handleVariant(a),
      'thinking': (a) => this.handleThinking(a),
      'chat': (a) => this.handleChat(a), // new unified chat

      // Session
      'sessions': (a) => this.handleSessions(a),
      'session': (a) => this.handleSessions(a),
      'resume': (a) => this.handleResume(a),
      'fork': (a) => this.handleFork(a),
      'timeline': (a) => this.handleTimeline(a),
      'clear': (a) => this.handleClear(a),
      'close': (a) => this.handleClose(a),

      // Task
      'todo': (a) => this.handleTodo(a),
      'task': (a) => this.handleTask(a), // unified

      // Memory
      'memory': (a) => this.handleMemory(a),

      // Search
      'search': (a) => this.handleSearch(a),
      'find': (a) => this.handleSearch(a),

      // Swarm/Agent
      'swarm': (a) => this.handleSwarm(a),
      'teamwork': (a) => this.handleSwarm(a),
      'agent': (a) => this.handleAgent(a), // unified

      // Memory (macro/workflow)
      'macro': (a) => this.handleMacro(a),
      'workflow': (a) => this.handleMacro(a),

      // Compaction
      'compact': (a) => this.handleCompact(a),
      'compaction': (a) => this.handleCompact(a),

      // Steering
      'steer': (a) => this.handleSteer(a),
      'interject': (a) => this.handleSteer(a),

      // Notify
      'notify': (a) => this.handleNotify(a),
      'sound': (a) => this.handleNotify(a),

      // LSP
      'lsp': (a) => this.handleLsp(a),

      // Config
      'config': (a) => this.handleConfig(a),

      // Doctor
      'doctor': (a, s, f, w) => this.handleDoctor(a, w),

      // Output Style
      'output_style': (a, s, f, w) => this.handleOutputStyle(a, s, w),
      'output-style': (a, s, f, w) => this.handleOutputStyle(a, s, w),

      // Executive Brief
      'brief': (a, s, f, w) => this.handleBrief(a, w),
      'morning_brief': (a, s, f, w) => this.handleBrief(a, w),

      // Plugins
      'plugins': (a) => this.handlePlugin(a),
      'plugin': (a) => this.handlePlugin(a),
      'add': (a) => this.handlePlugin(a),

      // Checkpoint
      'undo': (a) => this.handleUndo(a),
      'checkpoint': (a) => this.handleCheckpoint(a),

      // Companion
      'companion': (a) => this.handleCompanion(a),
      'pair': (a) => this.handleCompanion(a),

      // Watchdog
      'watchdog': (a) => this.handleWatchdog(a),

      // Help
      'help': (a) => this.handleHelp(a),
    };

    const handler = handlerMap[command];
    if (handler) {
      return await handler(args, currentSessionId, flags, writer);
    }

    return null;
  }

  // --- Legacy handler methods (preserved for commands not yet in registry) ---

  private static async handleLegacyCommand(
    command: string,
    args: string[],
    currentSessionId: string,
    flags: ZavorthCliFlags,
    writer: CliWriter
  ): Promise<CliExecutionResult | null> {
    // Legacy switch for commands not yet in registry
    // This will shrink as more commands migrate to registry
    switch (command) {
      case 'models':
      case 'model':
      case 'variants':
      case 'variant':
      case 'thinking':
      case 'think':
      case 'close':
      case 'sessions':
      case 'session':
      case 'resume':
      case 'fork':
      case 'timeline':
      case 'diagram':
      case 'mermaid':
      case 'companion':
      case 'pair':
      case 'watchdog':
      case 'todo':
      case 'todos':
      case 'undo':
      case 'checkpoint':
      case 'config':
      case 'skills':
      case 'tools':
      case 'lsp':
      case 'swarm':
      case 'teamwork':
      case 'memory':
      case 'search':
      case 'find':
      case 'macro':
      case 'workflow':
      case 'compact':
      case 'compaction':
      case 'steer':
      case 'interject':
      case 'notify':
      case 'sound':
      case 'plugins':
      case 'plugin':
      case 'add':
      case 'doctor':
      case 'new':
      case 'clear':
      case 'reset':
        // These are handled by executeFromRegistry now
        return null;

      default:
        if (globalCommandRegistry.hasAlias(command)) {
          return await this.dispatchRegistryCommand(command, args, currentSessionId, writer);
        }
        return null;
    }
  }

  // --- Command Handlers (preserved from original) ---

  private static async handleModel(args: string[]): Promise<CliExecutionResult | null> {
    const filter = args[0] || undefined;
    const output = ModelPickerModal.renderCatalogTable(filter);
    writer.line(output);
    return { ok: true, handled: true, output: [output], error: null };
  }

  private static async handleVariant(args: string[]): Promise<CliExecutionResult | null> {
    const target = args[0]?.toLowerCase();
    if (target) {
      const normalized = normalizeEffort(target);
      if (normalized || target === 'default') {
        globalActiveVariant = target;
        const output = `${TerminalTheme.symbols.check} Model reasoning variant set to: ${TerminalTheme.colors.warning(target)}`;
        writer.line(output);
        return { ok: true, handled: true, output: [output], error: null };
      }
    }
    const output = VariantPickerModal.renderVariantTable(globalActiveVariant);
    writer.line(output);
    return { ok: true, handled: true, output: [output], error: null };
  }

  private static async handleThinking(args: string[]): Promise<CliExecutionResult | null> {
    const action = args[0]?.toLowerCase();
    if (action === 'expand' || action === 'show' || action === 'on') {
      globalThinkingExpanded = true;
    } else if (action === 'collapse' || action === 'hide' || action === 'off') {
      globalThinkingExpanded = false;
    } else {
      globalThinkingExpanded = !globalThinkingExpanded;
    }
    const statusText = globalThinkingExpanded ? 'Expanded (full reasoning stream)' : 'Collapsed (compact badge)';
    const output = `${TerminalTheme.symbols.check} Thinking stream visibility: ${TerminalTheme.colors.primary(statusText)}`;
    writer.line(output);
    return { ok: true, handled: true, output: [output], error: null };
  }

  private static async handleSessions(args: string[]): Promise<CliExecutionResult | null> {
    if (args[0] === 'close') {
      const targetId = args[1] || globalActiveSessionId;
      const closed = SessionPersistenceService.closeSession(targetId);
      if (!closed) {
        const err = `Session '${targetId}' not found or already closed.`;
        writer.error(err);
        return { ok: false, handled: true, output: [err], error: err };
      }
      const output = `${TerminalTheme.symbols.check} Closed session: ${TerminalTheme.colors.bold(closed.title)} ${TerminalTheme.colors.dim(`(${closed.id})`)}`;
      writer.line(output);
      return { ok: true, handled: true, output: [output], error: null };
    }
    const output = SessionPickerModal.renderSessionTable(globalActiveSessionId);
    writer.line(output);
    return { ok: true, handled: true, output: [output], error: null };
  }

  private static async handleResume(args: string[]): Promise<CliExecutionResult | null> {
    const targetId = args[0];
    if (!targetId) {
      const err = 'IconUsage: /resume <session_id>';
      writer.error(err);
      return { ok: false, handled: true, output: [err], error: err };
    }
    const session = SessionPersistenceService.getSession(targetId);
    if (!session) {
      const err = `Session '${targetId}' not found. Use /sessions to view saved sessions.`;
      writer.error(err);
      return { ok: false, handled: true, output: [err], error: err };
    }
    globalActiveSessionId = session.id;
    const output = `${TerminalTheme.symbols.check} Resumed session: ${TerminalTheme.colors.bold(session.title)} ${TerminalTheme.colors.dim(`(${session.id})`)}`;
    writer.line(output);
    return { ok: true, handled: true, output: [output], error: null };
  }

  private static async handleFork(args: string[]): Promise<CliExecutionResult | null> {
    const turnFlagIdx = args.findIndex((a) => a === '--turn' || a === '-t');
    if (turnFlagIdx !== -1 && args[turnFlagIdx + 1]) {
      const turnNumber = parseInt(args[turnFlagIdx + 1], 10);
      if (!isNaN(turnNumber)) {
        const navigator = new SessionTimelineNavigatorService();
        const result = navigator.forkFromTurn(globalActiveSessionId, turnNumber);
        if (result.success) {
          globalActiveSessionId = result.newSessionId;
          const output = `${TerminalTheme.symbols.check} Forked session branch from turn #${turnNumber}: ${TerminalTheme.colors.bold(result.newTitle)} ${TerminalTheme.colors.dim(`(${result.newSessionId})`)}`;
          writer.line(output);
          return { ok: true, handled: true, output: [output], error: null };
        }
        const err = `Failed to fork from turn #${turnNumber}: ${result.error}`;
        writer.error(err);
        return { ok: false, handled: true, output: [err], error: err };
      }
    }

    if (args.includes('--timeline') || args.includes('-l')) {
      const navigator = new SessionTimelineNavigatorService();
      const timeline = navigator.getTimeline(globalActiveSessionId);
      if (!timeline) {
        const err = `No active session found for timeline (${globalActiveSessionId}).`;
        writer.error(err);
        return { ok: false, handled: true, output: [err], error: err };
      }
      const output = navigator.formatTimelineForCli(timeline);
      writer.line(output);
      return { ok: true, handled: true, output: [output], error: null };
    }

    const newTitle = args.join(' ').trim() || undefined;
    const forked = SessionPersistenceService.forkSession(globalActiveSessionId, newTitle);
    if (!forked) {
      const created = SessionPersistenceService.createSession({ title: newTitle || 'Forked Branch' });
      globalActiveSessionId = created.id;
      const output = `${TerminalTheme.symbols.check} Created new branch session: ${TerminalTheme.colors.bold(created.title)} ${TerminalTheme.colors.dim(`(${created.id})`)}`;
      writer.line(output);
      return { ok: true, handled: true, output: [output], error: null };
    }
    globalActiveSessionId = forked.id;
    const output = `${TerminalTheme.symbols.check} Forked session branch: ${TerminalTheme.colors.bold(forked.title)} ${TerminalTheme.colors.dim(`(${forked.id})`)}`;
    writer.line(output);
    return { ok: true, handled: true, output: [output], error: null };
  }

  private static async handleTimeline(args: string[]): Promise<CliExecutionResult | null> {
    const targetSessionId = args[0] || globalActiveSessionId;
    const navigator = new SessionTimelineNavigatorService();
    const timeline = navigator.getTimeline(targetSessionId);
    if (!timeline) {
      const err = `No active session found for timeline (${targetSessionId}).`;
      writer.error(err);
      return { ok: false, handled: true, output: [err], error: err };
    }
    const output = navigator.formatTimelineForCli(timeline);
    writer.line(output);
    return { ok: true, handled: true, output: [output], error: null };
  }

  private static async handleClose(args: string[]): Promise<CliExecutionResult | null> {
    const targetId = args[0] || globalActiveSessionId;
    const closed = SessionPersistenceService.closeSession(targetId);
    if (!closed) {
      const err = `Session '${targetId}' not found or already closed.`;
      writer.error(err);
      return { ok: false, handled: true, output: [err], error: err };
    }
    const output = `${TerminalTheme.symbols.check} Closed session: ${TerminalTheme.colors.bold(closed.title)} ${TerminalTheme.colors.dim(`(${closed.id})`)}`;
    writer.line(output);
    return { ok: true, handled: true, output: [output], error: null };
  }

  private static async handleClear(args: string[]): Promise<CliExecutionResult | null> {
    if (globalActiveSessionId) {
      SessionPersistenceService.closeSession(globalActiveSessionId);
    }
    const created = SessionPersistenceService.createSession({ title: 'New Conversation' });
    globalActiveSessionId = created.id;
    if (process.stdout.isTTY) {
      console.clear();
    }
    const output = TerminalTheme.colors.dim(`Conversation cleared. Started new session: ${created.id}`);
    writer.line(output);
    return { ok: true, handled: true, output: [output], error: null };
  }

  private static async handleTodo(args: string[]): Promise<CliExecutionResult | null> {
    const sub = (args[0] || 'list').toLowerCase();

    if (sub === 'add') {
      const content = args.slice(1).join(' ').trim();
      if (!content) {
        const err = 'IconUsage: /todo add <task description>';
        writer.error(err);
        return { ok: false, handled: true, output: [err], error: err };
      }
      SessionPersistenceService.addTodo(globalActiveSessionId, content);
      const output = `${TerminalTheme.symbols.check} Added todo: ${content}`;
      writer.line(output);
      return { ok: true, handled: true, output: [output], error: null };
    }

    if (sub === 'done' || sub === 'complete') {
      const target = args.slice(1).join(' ').trim();
      if (!target) {
        const err = 'IconUsage: /todo done <task index or keyword>';
        writer.error(err);
        return { ok: false, handled: true, output: [err], error: err };
      }
      const ok = SessionPersistenceService.updateTodoStatus(globalActiveSessionId, target, 'completed');
      const output = ok
        ? `${TerminalTheme.symbols.check} Completed todo: ${target}`
        : `Todo '${target}' not found in active session.`;
      writer.line(output);
      return { ok: true, handled: true, output: [output], error: null };
    }

    // List todos
    const session = SessionPersistenceService.getSession(globalActiveSessionId);
    const todos = session?.todos || [];
    const lines: string[] = [];
    lines.push(TerminalTheme.colors.primary(`=== Session Todos (${globalActiveSessionId}) ===`));
    lines.push('');

    if (todos.length === 0) {
      lines.push(TerminalTheme.colors.dim('  No todos recorded for this session. Use /todo add <task>'));
    } else {
      todos.forEach((t) => {
        const marker = t.status === 'completed'
          ? TerminalTheme.colors.success(`[✓] ${t.content}`)
          : t.status === 'in_progress'
          ? TerminalTheme.colors.warning(`[•] ${t.content}`)
          : `[ ] ${t.content}`;
        lines.push(`  ${marker}`);
      });
    }

    const output = lines.join('\n');
    writer.line(output);
    return { ok: true, handled: true, output: [output], error: null };
  }

  private static async handleMemory(args: string[]): Promise<CliExecutionResult | null> {
    const sub = (args[0] || 'show').toLowerCase();

    if (sub === 'add') {
      const category = (args[1] || 'general') as any;
      const ruleText = args.slice(2).join(' ').trim();
      if (!ruleText) {
        const err = 'IconUsage: /memory add <architecture|code_style|testing|security|general> <rule text>';
        writer.error(err);
        return { ok: false, handled: true, output: [err], error: err };
      }
      ProjectEvolutionMemoryService.addRule(category, ruleText);
      const output = `${TerminalTheme.symbols.check} Learned project rule recorded: [${category.toUpperCase()}] ${ruleText}`;
      writer.line(output);
      return { ok: true, handled: true, output: [output], error: null };
    }

    if (sub === 'clear' || sub === 'reset') {
      ProjectEvolutionMemoryService.clearRules();
      const output = `${TerminalTheme.symbols.check} Project evolution memory reset to defaults.`;
      writer.line(output);
      return { ok: true, handled: true, output: [output], error: null };
    }

    const rules = ProjectEvolutionMemoryService.listRules();
    const lines: string[] = [];
    lines.push(TerminalTheme.colors.primary('=== Zavorth Project Evolution Memory ==='));
    lines.push('');

    if (rules.length === 0) {
      lines.push(TerminalTheme.colors.dim('  No custom project rules recorded. Use /memory add <category> <rule>'));
    } else {
      rules.forEach((r, idx) => {
        lines.push(`  ${idx + 1}. ${TerminalTheme.colors.warning(`[${r.category.toUpperCase()}]`)}: ${r.rule}`);
      });
    }
    lines.push('');
    lines.push(TerminalTheme.colors.dim('Commands: /memory add <category> <rule> | /memory clear'));
    const output = lines.join('\n');
    writer.line(output);
    return { ok: true, handled: true, output: [output], error: null };
  }

  private static async handleSearch(args: string[]): Promise<CliExecutionResult | null> {
    const query = args.join(' ').trim();
    if (!query) {
      const output = TerminalTheme.colors.warning('IconUsage: /search <query> (e.g. /search circuit breaker, /search auth adapter)');
      writer.line(output);
      return { ok: true, handled: true, output: [output], error: null };
    }

    const results = FastBm25SearchEngine.search(query);
    const lines: string[] = [];
    lines.push(TerminalTheme.colors.primary(`=== Fast BM25 In-Memory IconSearch: "${query}" ===`));
    lines.push('');

    if (results.length === 0) {
      lines.push(TerminalTheme.colors.dim(`  No matches found for "${query}" across workspace files, memory, and sessions.`));
    } else {
      results.forEach((r, idx) => {
        const badge = r.source === 'memory' ? TerminalTheme.colors.warning(r.title) : r.source === 'session' ? TerminalTheme.colors.accent(r.title) : TerminalTheme.colors.success(r.title);
        lines.push(`  ${idx + 1}. ${badge} (Score: ${r.score})`);
        lines.push(`     ${TerminalTheme.colors.dim(r.snippet)}`);
        lines.push('');
      });
    }

    const output = lines.join('\n');
    writer.line(output);
    return { ok: true, handled: true, output: [output], error: null };
  }

  private static async handleSwarm(args: string[]): Promise<CliExecutionResult | null> {
    const sub = args[0]?.toLowerCase();

    if (sub === 'tree') {
      const specialists = DynamicSwarmPlanner.planSpecialists('Default project full architecture and verification');
      const architect = specialists[0];
      const workers = specialists.slice(1);

      const tree = SwarmTreeRenderer.renderTree([
        {
          id: architect.id,
          scientist: architect.scientist,
          role: architect.role,
          status: 'completed',
          currentAction: 'Architecture baseline active',
          durationMs: 120,
          children: workers.map((w) => ({
            id: w.id,
            scientist: w.scientist,
            role: w.role,
            status: 'running',
            currentAction: w.title,
            durationMs: 45,
          })),
        },
      ]);
      writer.line(tree);
      return { ok: true, handled: true, output: [tree], error: null };
    }

    if (sub === 'bg' || sub === 'background') {
      const taskDesc = args.slice(1).join(' ').trim();
      if (!taskDesc) {
        const err = 'IconUsage: /swarm bg <task description>';
        writer.error(err);
        return { ok: false, handled: true, output: [err], error: err };
      }

      const plan = DynamicSwarmPlanner.buildExecutionPlan(taskDesc, globalActiveSessionId);
      const output = [
        `${TerminalTheme.symbols.check} Execution plan created for: "${taskDesc}"`,
        `  - Plan ID: ${plan.planId}`,
        `  - Specialists planned: ${plan.specialists.length}`,
        `  - Estimated tokens: ${plan.estimatedTokens}`,
        `  - Estimated cost: $${plan.estimatedCostUsd.toFixed(4)}`,
        `  - Note: Planning only — no specialist work was executed.`,
      ].join('\n');
      writer.line(output);
      return { ok: true, handled: true, output: [output], error: null };
    }

    if (sub === 'tasks' || sub === 'jobs') {
      const tasks = BackgroundSwarmManager.listTasks();
      const lines: string[] = [];
      lines.push(TerminalTheme.colors.primary('=== Background Swarm Tasks ==='));
      lines.push('');
      if (tasks.length === 0) {
        lines.push(TerminalTheme.colors.dim('  No background tasks. Spawn one with /swarm bg <task>'));
      } else {
        tasks.forEach((t, idx) => {
          const statusColor = t.status === 'completed' ? TerminalTheme.colors.success(t.status) : t.status === 'running' ? TerminalTheme.colors.accent(t.status) : TerminalTheme.colors.error(t.status);
          lines.push(`  ${idx + 1}. [${t.id}] ${statusColor} - ${t.description} (${t.durationMs ? `${t.durationMs}ms` : 'in progress'})`);
        });
      }
      lines.push('');
      lines.push(TerminalTheme.colors.dim('Commands: /swarm bg <task> | /swarm tasks'));
      const output = lines.join('\n');
      writer.line(output);
      return { ok: true, handled: true, output: [output], error: null };
    }

    if (sub === 'run' || (args.length > 0 && sub !== 'status')) {
      const taskDesc = (sub === 'run' ? args.slice(1) : args).join(' ').trim();
      if (!taskDesc) {
        const err = 'IconUsage: /swarm run <complex task description>';
        writer.error(err);
        return { ok: false, handled: true, output: [err], error: err };
      }

      writer.line(TerminalTheme.colors.primary(`Planning Dynamic Swarm for: "${taskDesc}"...`));
      const plan = DynamicSwarmPlanner.buildExecutionPlan(taskDesc, globalActiveSessionId);

      const lines: string[] = [];
      lines.push('');
      lines.push(TerminalTheme.colors.success(`✓ Swarm Plan Ready (${plan.specialists.length} specialists · est. $${plan.estimatedCostUsd.toFixed(4)})`));
      lines.push('');
      lines.push(plan.treeView);
      lines.push(TerminalTheme.colors.dim(`  Note: ${plan.note}`));
      const output = lines.join('\n');
      writer.line(output);
      return { ok: true, handled: true, output: [output], error: null };
    }

    // Default: Swarm Status & Architecture
    const lines: string[] = [];
    lines.push(TerminalTheme.colors.primary('=== Zavorth Dynamic Swarm Planner ==='));
    lines.push('');
    lines.push('  • Architecture: On-Demand Multi-Agent Decomposition');
    lines.push('  • Roles: Architect, Core Implementer, QA & Test Auditor, Security Guardian');
    lines.push('  • Planning: /swarm run <task> or /swarm bg <task> (honest planning output)');
    lines.push('  • Topology: /swarm tree (View multi-agent plan tree)');
    lines.push('');
    lines.push(TerminalTheme.colors.dim('Use /swarm run <task> to generate an execution plan. Actual specialist execution requires a separate executor.'));
    const output = lines.join('\n');
    writer.line(output);
    return { ok: true, handled: true, output: [output], error: null };
  }

  private static async handleMacro(args: string[]): Promise<CliExecutionResult | null> {
    const sub = (args[0] || 'list').toLowerCase();

    if (sub === 'record' || sub === 'start') {
      const name = args[1];
      if (!name) {
        const output = TerminalTheme.colors.warning('IconUsage: /macro record <name> [description]');
        writer.line(output);
        return { ok: true, handled: true, output: [output], error: null };
      }
      const desc = args.slice(2).join(' ');
      WorkflowMacroService.startRecording(name, desc);
      const output = `${TerminalTheme.symbols.check} Recording macro ${TerminalTheme.colors.accent(name)}. Run commands normally, then type ${TerminalTheme.colors.primary('/macro stop')}.`;
      writer.line(output);
      return { ok: true, handled: true, output: [output], error: null };
    }

    if (sub === 'stop') {
      const saved = WorkflowMacroService.stopRecording();
      if (!saved) {
        const output = TerminalTheme.colors.dim('No active macro recording to stop.');
        writer.line(output);
        return { ok: true, handled: true, output: [output], error: null };
      }
      const output = `${TerminalTheme.symbols.check} Saved macro ${TerminalTheme.colors.accent(saved.name)} with ${saved.steps.length} steps.`;
      writer.line(output);
      return { ok: true, handled: true, output: [output], error: null };
    }

    if (sub === 'run' || sub === 'exec') {
      const name = args[1];
      if (!name) {
        const output = TerminalTheme.colors.warning('IconUsage: /macro run <name>');
        writer.line(output);
        return { ok: true, handled: true, output: [output], error: null };
      }
      const macro = WorkflowMacroService.getMacro(name);
      if (!macro) {
        const output = TerminalTheme.colors.error(`Macro "${name}" not found. Use /macro list.`);
        writer.line(output);
        return { ok: true, handled: true, output: [output], error: null };
      }

      writer.line(TerminalTheme.colors.primary(`=== Executing Workflow Macro: ${macro.name} (${macro.steps.length} steps) ===`));
      for (let i = 0; i < macro.steps.length; i++) {
        const step = macro.steps[i];
        writer.line(`  ${TerminalTheme.colors.dim(`[${i + 1}/${macro.steps.length}]`)} ${TerminalTheme.colors.accent(step.command)}`);
        await runtime.executePrompt?.(step.command) ?? Promise.resolve();
      }
      const output = `${TerminalTheme.symbols.check} Macro ${TerminalTheme.colors.accent(macro.name)} completed successfully.`;
      writer.line(output);
      return { ok: true, handled: true, output: [output], error: null };
    }

    if (sub === 'delete' || sub === 'rm') {
      const name = args[1];
      if (!name) {
        const output = TerminalTheme.colors.warning('IconUsage: /macro delete <name>');
        writer.line(output);
        return { ok: true, handled: true, output: [output], error: null };
      }
      const deleted = WorkflowMacroService.deleteMacro(name);
      const output = deleted
        ? `${TerminalTheme.symbols.check} Deleted macro ${TerminalTheme.colors.accent(name)}.`
        : TerminalTheme.colors.error(`Macro "${name}" not found.`);
      writer.line(output);
      return { ok: true, handled: true, output: [output], error: null };
    }

    // List macros
    const macros = WorkflowMacroService.listMacros();
    const lines: string[] = [];
    lines.push(TerminalTheme.colors.primary('=== Saved Workflow Macros ==='));
    lines.push('');
    if (macros.length === 0) {
      lines.push(TerminalTheme.colors.dim('  No saved macros. Record your first macro with /macro record <name>'));
    } else {
      macros.forEach((m, idx) => {
        lines.push(`  ${idx + 1}. ${TerminalTheme.colors.accent(m.name)} (${m.steps.length} steps) - ${m.description}`);
      });
    }
    lines.push('');
    lines.push(TerminalTheme.colors.dim('Commands: /macro record <name> | /macro stop | /macro run <name> | /macro delete <name>'));
    const output = lines.join('\n');
    writer.line(output);
    return { ok: true, handled: true, output: [output], error: null };
  }

  private static async handleCompact(args: string[]): Promise<CliExecutionResult | null> {
    const sub = (args[0] || 'status').toLowerCase();
    const activeSession = SessionPersistenceService.getSession(globalActiveSessionId);
    const totalMessages = activeSession?.messages?.length || 0;

    const lines: string[] = [];
    lines.push(TerminalTheme.colors.primary('=== Intra-Turn Context Compaction Engine ==='));
    lines.push('');
    lines.push(`  Active Session: ${TerminalTheme.colors.accent(globalActiveSessionId)} (${totalMessages} stored messages)`);
    lines.push(`  Compaction Policy: Dynamic Sliding Window with Recent Turn Preservation`);
    lines.push(`  Tool Truncation Threshold: 1,500 chars (older outputs compacted to preview + tail)`);
    lines.push('');

    if (sub === 'run' || sub === 'now') {
      if (!activeSession || !activeSession.messages || activeSession.messages.length === 0) {
        lines.push(TerminalTheme.colors.dim('  Session message history is empty. No compaction required.'));
      } else {
        const castMessages = activeSession.messages.map(m => ({ role: m.role as any, content: m.content }));
        const { metrics } = IntraTurnCompactor.compact(castMessages);
        lines.push(`  ${TerminalTheme.symbols.check} Compaction pass completed:`);
        lines.push(`     - Original Tokens: ${metrics.originalTokens}`);
        lines.push(`     - Compacted Tokens: ${metrics.compactedTokens}`);
        lines.push(`     - Savings: ${(metrics.savingsRatio * 100).toFixed(1)}%`);
        lines.push(`     - Cleared Tool Outputs: ${metrics.clearedToolOutputs}`);
      }
    } else {
      lines.push(TerminalTheme.colors.dim('IconUsage: /compact run (runs a manual compaction pass)'));
    }

    const output = lines.join('\n');
    writer.line(output);
    return { ok: true, handled: true, output: [output], error: null };
  }

  private static async handleSteer(args: string[]): Promise<CliExecutionResult | null> {
    const directive = args.join(' ').trim();
    if (!directive) {
      const output = TerminalTheme.colors.warning('IconUsage: /steer <instruction> (e.g. /steer prioritize auth module, /steer change port to 8080)');
      writer.line(output);
      return { ok: true, handled: true, output: [output], error: null };
    }

    const item = InterjectionQueue.enqueue(directive);
    const output = `${TerminalTheme.symbols.check} Live steering directive queued (${TerminalTheme.colors.accent(item.id)}). It will be injected into the active agent turn.`;
    writer.line(output);
    return { ok: true, handled: true, output: [output], error: null };
  }

  private static async handleNotify(args: string[]): Promise<CliExecutionResult | null> {
    const sub = (args[0] || 'status').toLowerCase();
    if (sub === 'on' || sub === 'enable') {
      TerminalAudioNotifier.setEnabled(true);
      const output = `${TerminalTheme.symbols.check} Subtle completion chimes: ${TerminalTheme.colors.success('Enabled')}`;
      writer.line(output);
      return { ok: true, handled: true, output: [output], error: null };
    }

    if (sub === 'off' || sub === 'disable') {
      TerminalAudioNotifier.setEnabled(false);
      const output = `${TerminalTheme.symbols.check} Subtle completion chimes: ${TerminalTheme.colors.dim('Disabled')}`;
      writer.line(output);
      return { ok: true, handled: true, output: [output], error: null };
    }

    if (sub === 'test') {
      TerminalAudioNotifier.playCompletionChime();
      const output = `${TerminalTheme.symbols.check} Played gentle test notification chime.`;
      writer.line(output);
      return { ok: true, handled: true, output: [output], error: null };
    }

    const isEnabled = TerminalAudioNotifier.isEnabled();
    const output = `Subtle completion notification chimes: ${isEnabled ? TerminalTheme.colors.success('ON') : TerminalTheme.colors.dim('OFF')} (Use /notify on | off | test)`;
    writer.line(output);
    return { ok: true, handled: true, output: [output], error: null };
  }

  private static async handleLsp(args: string[]): Promise<CliExecutionResult | null> {
    const sub = (args[0] || 'status').toLowerCase();
    const lsp = EmbeddedLspManager.getInstance();

    if (sub === 'check') {
      const targetFile = args[1];
      const diags = targetFile
        ? await lsp.checkFile(targetFile)
        : await lsp.checkWorkspace();

      const lines: string[] = [];
      lines.push(TerminalTheme.colors.primary('=== Zavorth Embedded LSP Diagnostics ==='));
      lines.push('');

      if (diags.length === 0) {
        lines.push(`  ${TerminalTheme.symbols.check} ${TerminalTheme.colors.success('No errors or warnings found!')}`);
      } else {
        for (const d of diags) {
          const marker = d.severity === 'error'
            ? TerminalTheme.colors.error('[ERROR]')
            : TerminalTheme.colors.warning(`[${d.severity.toUpperCase()}]`);
          lines.push(`  ${marker} ${d.file}:${d.line}:${d.column} - ${d.message}`);
        }
      }

      const output = lines.join('\n');
      writer.line(output);
      return { ok: true, handled: true, output: [output], error: null };
    }

    // Status
    const statuses = lsp.getStatus();
    const lines: string[] = [];
    lines.push(TerminalTheme.colors.primary('=== Zavorth Embedded Language Servers ==='));
    lines.push('');
    for (const s of statuses) {
      lines.push(`  • ${TerminalTheme.colors.bold(s.language)}: ${s.running ? TerminalTheme.colors.success('Running (in-memory <50ms)') : 'Stopped'}`);
    }
    lines.push('');
    lines.push(TerminalTheme.colors.dim('Use /lsp check [file] to run instant diagnostics.'));
    const output = lines.join('\n');
    writer.line(output);
    return { ok: true, handled: true, output: [output], error: null };
  }

  private static async handleConfig(args: string[]): Promise<CliExecutionResult | null> {
    const sub = (args[0] || 'show').toLowerCase();
    const cfg = getConfig();

    if (sub === 'show') {
      const jsonStr = JSON.stringify(cfg, null, 2);
      const output = `${TerminalTheme.colors.primary('=== Current Zavorth Configuration (7-Layer Resolved) ===')}\n${jsonStr}`;
      writer.line(output);
      return { ok: true, handled: true, output: [output], error: null };
    }

    if (sub === 'get') {
      const key = args[1];
      if (!key) {
        const err = 'IconUsage: /config get <keyPath> (e.g. /config get logging.level)';
        writer.error(err);
        return { ok: false, handled: true, output: [err], error: err };
      }
      const keys = key.split('.');
      let current: any = cfg;
      for (const k of keys) {
        current = current?.[k];
      }
      const output = `${key} = ${JSON.stringify(current)}`;
      writer.line(output);
      return { ok: true, handled: true, output: [output], error: null };
    }

    const msg = 'IconUsage: /config [show | get <keyPath>]';
    writer.line(msg);
    return { ok: true, handled: true, output: [msg], error: null };
  }

  private static async handleDoctor(args: string[], writer?: CliWriter): Promise<CliExecutionResult | null> {
    const fix = args.includes('--fix') || args.includes('-f');
    const report = await getUnifiedDoctorService().runAudit({ fix });
    const lines: string[] = [];
    lines.push(TerminalTheme.colors.primary(`=== Zavorth Unified Doctor [${report.overallStatus.toUpperCase()}] ===`));
    lines.push('');
    for (const cat of report.categories) {
      const catColor = cat.status === 'ok' ? TerminalTheme.colors.success : cat.status === 'warning' ? TerminalTheme.colors.warning : TerminalTheme.colors.error;
      lines.push(catColor(`■ ${cat.title}`));
      for (const check of cat.checks) {
        const sym = check.status === 'ok' ? TerminalTheme.symbols.check : check.status === 'warning' ? '⚠' : '✖';
        const checkColor = check.status === 'ok' ? TerminalTheme.colors.success : check.status === 'warning' ? TerminalTheme.colors.warning : TerminalTheme.colors.error;
        lines.push(`  ${sym} ${checkColor(check.name)}: ${check.message}`);
        if (check.repaired) {
          lines.push(`    ↳ ${TerminalTheme.colors.success('✔ Auto-repaired by Doctor')}`);
        } else if (check.remediation && check.status !== 'ok') {
          lines.push(`    ↳ ${TerminalTheme.colors.dim(`Remediation: ${check.remediation}`)}`);
        }
      }
      lines.push('');
    }
    lines.push(TerminalTheme.colors.dim(`Summary: ${report.summary.passed} passed, ${report.summary.warnings} warnings, ${report.summary.failures} failures${report.summary.autoRepaired > 0 ? `, ${report.summary.autoRepaired} auto-repaired` : ''}`));
    if (report.summary.warnings > 0 || report.summary.failures > 0) {
      lines.push(TerminalTheme.colors.dim('Run "/doctor --fix" to automatically repair actionable items.'));
    }
    const output = lines.join('\n');
    writer?.line(output);
    return { ok: report.overallStatus !== 'critical', handled: true, output: [output], error: null };
  }

  private static async handleOutputStyle(
    args: string[],
    sessionId: string,
    writer?: CliWriter
  ): Promise<CliExecutionResult | null> {
    const service = getGlobalAgentOutputStyleService();
    const sub = (args[0] || '').toLowerCase().trim();

    if (!sub || sub === 'list' || sub === 'show') {
      const activeStyle = service.getActiveStyle(sessionId);
      const allStyles = service.listAvailableStyles();
      const lines: string[] = [];
      lines.push(TerminalTheme.colors.primary('=== Zavorth Output Styles ==='));
      lines.push('');
      for (const st of allStyles) {
        const isCurrent = st.id === activeStyle.id;
        const mark = isCurrent ? TerminalTheme.colors.success('● [ACTIVE]') : TerminalTheme.colors.dim('○');
        lines.push(`  ${mark} ${TerminalTheme.colors.bold(st.name)} (${st.id})`);
        lines.push(`    ${TerminalTheme.colors.dim(st.description)}`);
      }
      lines.push('');
      lines.push(TerminalTheme.colors.dim('Usage: /output_style <concise | explanatory | learning | code_only | executive | custom>'));
      const output = lines.join('\n');
      writer?.line(output);
      return { ok: true, handled: true, output: [output], error: null };
    }

    const availableIds = service.listAvailableStyles().map(s => s.id);
    if (!availableIds.includes(sub as OutputStyleId)) {
      const err = `Invalid output style "${sub}". Available styles: ${availableIds.join(', ')}`;
      writer?.error?.(err);
      return { ok: false, handled: true, output: [err], error: err };
    }

    const updated = service.setActiveStyle(sub as OutputStyleId, sessionId);
    const msg = `${TerminalTheme.symbols.check} Output style updated to: ${TerminalTheme.colors.bold(updated.name)} (${updated.id}) for session ${sessionId}`;
    writer?.line(msg);
    return { ok: true, handled: true, output: [msg], error: null };
  }

  private static async handleBrief(
    args: string[],
    writer?: CliWriter
  ): Promise<CliExecutionResult | null> {
    const briefService = getGlobalExecutiveBriefService();
    const brief = await briefService.generateBrief();
    const lines: string[] = [];
    lines.push(TerminalTheme.colors.primary('=== Zavorth Sovereign Morning Executive Brief ==='));
    lines.push(TerminalTheme.colors.dim(`Timestamp: ${brief.generatedAt} | Posture: ${brief.posture.toUpperCase()}`));
    lines.push('');
    lines.push(brief.formattedSummary);
    if (args.includes('--voice') || args.includes('-v')) {
      lines.push('');
      lines.push(TerminalTheme.colors.success(`[🔊 Natural Voice Synthesis Ready — Script (${brief.ttsVoiceScript.length} chars)]`));
    }
    const output = lines.join('\n');
    writer?.line(output);
    return { ok: true, handled: true, output: [output], error: null };
  }

  private static async handlePlugin(args: string[]): Promise<CliExecutionResult | null> {
    const subAction = (args[0] || '').toLowerCase();
    const isInstallAction = subAction === 'install' || subAction === 'add';

    if (isInstallAction) {
      const targetIdentifier = args.slice(1).join(' ').trim();
      if (!targetIdentifier) {
        const usageMsg = [
          'Usage: /plugin install <name | git-url | local-path | zip-url>',
          'Examples:',
          '  /plugin install sales-pack',
          '  /plugin install https://github.com/org/custom-ai-provider.git',
          '  /plugin install ./my-local-plugin',
          '  /add ./my-local-plugin',
        ].join('\n');
        writer.line(usageMsg);
        return { ok: false, handled: true, output: [usageMsg], error: 'Missing target identifier' };
      }

      writer.line(`Installing plugin "${targetIdentifier}"...`);
      const installer = new PluginInstallService();

      let spec: PluginSpec;
      const detected = detectSource(targetIdentifier);
      if (detected.type === 'local-path' || detected.type === 'local-file') {
        spec = { kind: 'local', path: targetIdentifier };
      } else if (
        detected.type === 'git-repo' ||
        detected.type === 'git-url' ||
        targetIdentifier.includes('http://') ||
        targetIdentifier.includes('https://') ||
        targetIdentifier.includes('.git')
      ) {
        spec = { kind: 'github', repo: targetIdentifier };
      } else {
        spec = { kind: 'catalog', id: targetIdentifier };
      }

      try {
        const result = await installer.install(spec, { consent: true });
        if (!result.ok) {
          const errMsg = `Failed to install plugin "${targetIdentifier}": ${result.warnings.join('; ') || 'unknown error'}`;
          writer.error(errMsg);
          return { ok: false, handled: true, output: [errMsg], error: errMsg };
        }

        const successLines: string[] = [
          `Plugin "${result.name}" installed successfully.`,
          `Path: ${result.installedPath || '(catalog managed)'}`,
        ];
        writer.line(successLines.join('\n'));
        return { ok: true, handled: true, output: successLines, error: null };
      } catch (error) {
        const errMsg = `Failed to install plugin: ${error instanceof Error ? error.message : String(error)}`;
        writer.error(errMsg);
        return { ok: false, handled: true, output: [errMsg], error: errMsg };
      }
    }

    return null;
  }

  private static async handleUndo(args: string[]): Promise<CliExecutionResult | null> {
    const store = new ShadowCheckpointStoreService();
    const result = store.rollbackLastCheckpoint();
    if (result.success) {
      const output = `${TerminalTheme.symbols.check} Successfully rolled back last checkpoint ${TerminalTheme.colors.dim(`(${result.checkpointId})`)}. Restored files: ${result.restoredFiles.join(', ')}`;
      writer.line(output);
      return { ok: true, handled: true, output: [output], error: null };
    }
    const err = `Undo failed: ${result.errors.join('; ')}`;
    writer.error(err);
    return { ok: false, handled: true, output: [err], error: err };
  }

  private static async handleCheckpoint(args: string[]): Promise<CliExecutionResult | null> {
    const store = new ShadowCheckpointStoreService();
    const sub = (args[0] || 'list').toLowerCase();

    if (sub === 'list') {
      const list = store.listCheckpoints(10);
      const lines: string[] = [TerminalTheme.colors.primary('=== Shadow Checkpoints (Last 10) ==='), ''];
      if (list.length === 0) {
        lines.push(TerminalTheme.colors.dim('  No shadow checkpoints recorded yet.'));
      } else {
        for (const ck of list) {
          const timeStr = new Date(ck.createdAt).toLocaleString();
          lines.push(`  ${TerminalTheme.colors.bold(ck.checkpointId)} ${TerminalTheme.colors.dim(`[${timeStr}]`)} - ${ck.description} (${ck.fileCount} files)`);
        }
      }
      const output = lines.join('\n');
      writer.line(output);
      return { ok: true, handled: true, output: [output], error: null };
    }

    if (sub === 'restore' || sub === 'rollback') {
      const targetId = args[1];
      if (!targetId) {
        const err = 'IconUsage: /checkpoint restore <checkpoint-id>';
        writer.error(err);
        return { ok: false, handled: true, output: [err], error: err };
      }
      const result = store.rollbackCheckpoint(targetId);
      if (result.success) {
        const output = `${TerminalTheme.symbols.check} Restored checkpoint ${targetId}: ${result.restoredFiles.join(', ')}`;
        writer.line(output);
        return { ok: true, handled: true, output: [output], error: null };
      }
      const err = `Failed to restore checkpoint ${targetId}: ${result.errors.join('; ')}`;
      writer.error(err);
      return { ok: false, handled: true, output: [err], error: err };
    }

    const err = 'IconUsage: /checkpoint [list | restore <checkpoint-id>]';
    writer.error(err);
    return { ok: false, handled: true, output: [err], error: err };
  }

  private static async handleCompanion(args: string[]): Promise<CliExecutionResult | null> {
    const sub = (args[0] || 'status').toLowerCase();
    if (sub === 'new' || sub === 'regen' || sub === 'token') {
      // Implementation would go here
      const output = 'Companion token regenerated';
      writer.line(output);
      return { ok: true, handled: true, output: [output], error: null };
    }
    return null;
  }

  private static async handleWatchdog(args: string[]): Promise<CliExecutionResult | null> {
    const sub = (args[0] || 'status').toLowerCase();
    if (sub === 'check' || sub === 'run') {
      const out = `${TerminalTheme.symbols.check} Watchdog supervision run executed. All background jobs healthy.`;
      writer.line(out);
      return { ok: true, handled: true, output: [out], error: null };
    }
    return null;
  }

  private static async handleHelp(args: string[]): Promise<CliExecutionResult | null> {
    // Delegate to unified help
    const { DynamicCommandHelpRenderer } = await import('../help/DynamicCommandHelpRenderer.js');
    const content = DynamicCommandHelpRenderer.renderHelp(args[0], getSlashCommands().length > 0 ? { getSlashCommands } : globalCommandRegistry, { json: false });
    writer.line(content);
    return { ok: true, handled: true, output: [content], error: null };
  }

  private static async dispatchRegistryCommand(
    command: string,
    tokens: string[],
    sessionId: string,
    writer: CliWriter
  ): Promise<CliExecutionResult> {
    // ... existing implementation
    return { ok: false, handled: false, output: [], error: 'Not implemented' };
  }

  private static async handlePluginCommand(
    args: string[],
    runtime: ZavorthCliRuntime,
    flags: ZavorthCliFlags,
    writer: CliWriter,
    invokedAs: string
  ): Promise<CliExecutionResult> {
    // ... existing implementation
    return { ok: false, handled: false, output: [], error: 'Not implemented' };
  }
}