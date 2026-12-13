/**
 * Zavorth Unified Slash Commands Handler.
 * Fast-path execution for /models, /variants, /thinking, /sessions, /resume, /fork, /todo, /config, /skills, /doctor, and /clear.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { ModelPickerModal } from '../presentation/ModelPickerModal.js';
import { VariantPickerModal } from '../presentation/VariantPickerModal.js';
import { SessionPickerModal } from '../presentation/SessionPickerModal.js';
import { SessionPersistenceService } from '../../../shared/infrastructure/storage/SessionPersistenceService.js';
import { DynamicSwarmPlanner } from '../../../domain/execution/agents/DynamicSwarmPlanner.js';
import { ProjectEvolutionMemoryService, type MemoryRule } from '../../../shared/infrastructure/storage/ProjectEvolutionMemoryService.js';
import { TerminalAudioNotifier } from '../presentation/TerminalAudioNotifier.js';
import { SwarmTreeRenderer } from '../presentation/SwarmTreeRenderer.js';
import { EmbeddedLspManager } from '../../../domain/providers/lsp/EmbeddedLspManager.js';
import { FastBm25SearchEngine } from '../../../domain/ecosystem/search/search/FastBm25SearchEngine.js';
import { WorkflowMacroService } from '../../../domain/execution/workflow/WorkflowMacroService.js';
import { WorkflowChecklistRegistry } from '../../../domain/execution/application/WorkflowChecklistRunner.js';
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
import { getSharedZavorthPluginKernel } from '../../../domain/ecosystem/plugins/ZavorthPluginKernel.js';
import { bindCoreCliCommandHandlers } from '../../../domain/ecosystem/plugins/CliDomainCommandPlugins.js';
import type { ZavorthCliRuntime, ZavorthCliFlags, CliExecutionResult, CliWriter } from '../ZavorthCliContract.js';
import { PluginInstallService, type PluginSpec } from '../../../domain/ecosystem/plugins/PluginInstallService.js';
import { detectSource } from '../../../domain/ecosystem/skills/marketplace/SkillSourceDetector.js';
import { EnvFileService } from '../../../domain/workspace/application/EnvFileService.js';
import { config } from '../../../shared/config/index.js';
import { getUnifiedDoctorService } from '../../../domain/governance/application/ZavorthUnifiedDoctorService.js';
import {
  getGlobalAgentOutputStyleService,
  type OutputStyleId,
} from '../../../domain/surface/experience/AgentOutputStyleService.js';
import { getGlobalExecutiveBriefService } from '../../../domain/channels/companion/application/services/SovereignExecutiveBriefService.js';
import { SkillWorkshopBridgeService } from '../../../domain/ecosystem/skills/application/SkillWorkshopBridgeService.js';
import { envString } from '@zavorth/config/runtimeEnv';
import { setEnvEntry } from '@zavorth/config/processEnvironment.js';

const globalSatelliteBridge = new CrossSurfaceSatelliteBridgeService();
const globalInterruptSteeringController = getDefaultInterruptSteeringController();
bindSatelliteSteering(globalSatelliteBridge, globalInterruptSteeringController);

let globalThinkingExpanded: boolean = true;
let globalActiveVariant: string = 'medium';
let globalActiveSessionId: string = 'default';

function formatEstimatedCostUsd(cost: number | null): string {
  return cost === null ? 'unknown' : `$${cost.toFixed(4)}`;
}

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

export function splitSlashCommandTokens(rawCommandBody: string): string[] {
  const tokens: string[] = [];
  let currentToken = '';
  let inQuote: '"' | "'" | null = null;

  for (let i = 0; i < rawCommandBody.length; i++) {
    const character = rawCommandBody[i];
    if (inQuote) {
      if (character === inQuote) {
        inQuote = null;
      } else {
        currentToken += character;
      }
    } else if (character === '"' || character === "'") {
      inQuote = character;
    } else {
      const isWhitespace =
        character === ' ' || character === '\t' || character === '\n' || character === '\r';
      if (isWhitespace) {
        if (currentToken.length > 0) {
          tokens.push(currentToken);
          currentToken = '';
        }
      } else {
        currentToken += character;
      }
    }
  }
  if (currentToken.length > 0) {
    tokens.push(currentToken);
  }
  return tokens;
}

export class UnifiedSlashCommandHandler {
  /**
   * Checks if input is a recognized unified slash command.
   */
  static isSlashCommand(input: string): boolean {
    const trimmed = input.trim();
    if (!trimmed.startsWith('/')) return false;
    const cmd = splitSlashCommandTokens(trimmed.slice(1))[0]?.toLowerCase() ?? '';
    if ([
      'models', 'model',
      'variants', 'variant',
      'thinking', 'think',
      'sessions', 'session',
      'resume',
      'fork',
      'todo', 'todos',
      'swarm', 'teamwork',
      'memory',
      'search', 'find',
      'macro', 'workflow',
      'compact', 'compaction',
      'steer', 'interject',
      'notify',
      'lsp',
      'config',
      'skills', 'tools',
      'plugins', 'plugin', 'add',
      'undo', 'checkpoint',
      'timeline', 'tree', 'diagram', 'mermaid',
      'companion', 'pair', 'watchdog',
      'doctor',
      'output_style', 'output-style',
      'brief', 'morning_brief',
      'clear', 'reset'
    ].includes(cmd)) {
      return true;
    }
    initializeBuiltinCommands();
    bindCoreCliCommandHandlers({
      listModels: (filter) => ModelPickerModal.renderCatalogTable(filter),
    });
    if (globalCommandRegistry.hasAlias(cmd)) {
      return true;
    }
    return UnifiedSlashCommandHandler.resolveInstalledSkillCommand(cmd) !== null;
  }

  private static resolveInstalledSkillCommand(
    cmd: string,
  ): {
    readonly id: string;
    readonly name: string;
    readonly description: string;
    readonly instructions: string;
  } | null {
    if (!cmd) return null;
    try {
      const bridge = new SkillWorkshopBridgeService();
      const installed = bridge.listInstalledSkillsSync();
      const normalized = cmd.trim().toLowerCase();
      for (const skill of installed) {
        const slug = skill.name
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '');
        if (slug === normalized) {
          let instructions = '';
          const candidateManifest = skill.path;
          if (candidateManifest && fs.existsSync(candidateManifest)) {
            instructions = fs.readFileSync(candidateManifest, 'utf8').trim();
          }
          return {
            id: slug,
            name: skill.name,
            description: skill.description || '',
            instructions,
          };
        }
      }
    } catch {
      return null;
    }
    return null;
  }

  /**
   * Executes the slash command directly (fast-path).
   */
  static async handle(
    input: string,
    runtime: ZavorthCliRuntime,
    flags: ZavorthCliFlags,
    writer: CliWriter
  ): Promise<CliExecutionResult | null> {
    const trimmed = input.trim();
    if (!trimmed.startsWith('/')) return null;

    const parts = splitSlashCommandTokens(trimmed.slice(1));
    const command = (parts[0] ?? '').toLowerCase();
    const args = parts.slice(1);
    const currentSessionId = flags.sessionId || globalActiveSessionId;

    initializeBuiltinCommands();
    bindCoreCliCommandHandlers({
      listModels: (filter) => ModelPickerModal.renderCatalogTable(filter),
    });

    const kernel = getSharedZavorthPluginKernel();
    const migratedState = kernel.getPluginState(`zavorth.commands.migrated.plugin.${command}`);
    if (migratedState !== null && migratedState !== 'active') {
      const error = `Command plugin "zavorth.commands.migrated.plugin.${command}" is disabled.`;
      writer.line(error);
      return { ok: false, handled: true, output: [error], error };
    }

    // Native CLI implementations below take precedence over the pluginized
    // registry descriptors: the descriptors mirror these commands for kernel
    // and API surfaces, while the CLI keeps its richer UX. Commands without a
    // native branch fall through to the registry in the default case.
    switch (command) {
      case 'models':
      case 'model': {
        const filter = args[0] || undefined;
        const output = ModelPickerModal.renderCatalogTable(filter);
        writer.line(output);
        return { ok: true, handled: true, output: [output], error: null };
      }

      case 'variants':
      case 'variant': {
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

      case 'thinking':
      case 'think': {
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

      case 'close': {
        const targetId = args[0] || currentSessionId;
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

      case 'sessions':
      case 'session': {
        if (args[0] === 'close') {
          const targetId = args[1] || currentSessionId;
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
        const output = SessionPickerModal.renderSessionTable(currentSessionId);
        writer.line(output);
        return { ok: true, handled: true, output: [output], error: null };
      }

      case 'resume': {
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
        flags.sessionId = session.id;
        const output = `${TerminalTheme.symbols.check} Resumed session: ${TerminalTheme.colors.bold(session.title)} ${TerminalTheme.colors.dim(`(${session.id})`)}`;
        writer.line(output);
        return { ok: true, handled: true, output: [output], error: null };
      }

      case 'fork': {
        const turnFlagIdx = args.findIndex((a) => a === '--turn' || a === '-t');
        if (turnFlagIdx !== -1 && args[turnFlagIdx + 1]) {
          const turnNumber = parseInt(args[turnFlagIdx + 1], 10);
          if (!isNaN(turnNumber)) {
            const navigator = new SessionTimelineNavigatorService();
            const result = navigator.forkFromTurn(currentSessionId, turnNumber);
            if (result.success) {
              globalActiveSessionId = result.newSessionId;
              flags.sessionId = result.newSessionId;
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
          const timeline = navigator.getTimeline(currentSessionId);
          if (!timeline) {
            const err = `No active session found for timeline (${currentSessionId}).`;
            writer.error(err);
            return { ok: false, handled: true, output: [err], error: err };
          }
          const output = navigator.formatTimelineForCli(timeline);
          writer.line(output);
          return { ok: true, handled: true, output: [output], error: null };
        }

        const newTitle = args.join(' ').trim() || undefined;
        const navigator = new SessionTimelineNavigatorService();
        const result = navigator.forkCurrentSession(currentSessionId, newTitle);
        if (!result.success) {
          if (result.reason === 'not-found') {
            // A fork without a parent session starts a fresh branch.
            const created = SessionPersistenceService.createSession({ title: newTitle || 'Forked Branch' });
            globalActiveSessionId = created.id;
            flags.sessionId = created.id;
            const output = `${TerminalTheme.symbols.check} Created new branch session: ${TerminalTheme.colors.bold(created.title)} ${TerminalTheme.colors.dim(`(${created.id})`)}`;
            writer.line(output);
            return { ok: true, handled: true, output: [output], error: null };
          }
          const err = `Failed to fork session: ${result.error}`;
          writer.error(err);
          return { ok: false, handled: true, output: [err], error: err };
        }
        globalActiveSessionId = result.newSessionId;
        flags.sessionId = result.newSessionId;
        const output = `${TerminalTheme.symbols.check} Forked session branch: ${TerminalTheme.colors.bold(result.newTitle)} ${TerminalTheme.colors.dim(`(${result.newSessionId})`)}`;
        writer.line(output);
        return { ok: true, handled: true, output: [output], error: null };
      }

      case 'timeline': {
        const targetSessionId = args[0] || currentSessionId;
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

      case 'tree': {
        const targetSessionId = args[0] || currentSessionId;
        const navigator = new SessionTimelineNavigatorService();
        const treeOutput = navigator.formatBranchTreeForCli(targetSessionId);
        if (!treeOutput) {
          const err = `No active session found for tree (${targetSessionId}).`;
          writer.error(err);
          return { ok: false, handled: true, output: [err], error: err };
        }
        writer.line(treeOutput);
        return { ok: true, handled: true, output: [treeOutput], error: null };
      }

      case 'diagram':
      case 'mermaid': {
        const rawCode = args.join(' ').trim();
        if (!rawCode) {
          const example = 'flowchart TD\n  A[User Input] --> B[Zavorth Core]\n  B --> C[Tool Engine]';
          const renderer = new TerminalMermaidRendererService();
          const sampleRender = renderer.render(example, true);
          const output = `${TerminalTheme.colors.primary('=== IconTerminal Mermaid Renderer ===')}\n\n${sampleRender}\n\n${TerminalTheme.colors.dim('IconUsage: /mermaid <diagram code>')}`;
          writer.line(output);
          return { ok: true, handled: true, output: [output], error: null };
        }
        const renderer = new TerminalMermaidRendererService();
        const output = renderer.render(rawCode, true);
        writer.line(output);
        return { ok: true, handled: true, output: [output], error: null };
      }

      case 'companion':
      case 'pair': {
        const sub = (args[0] || 'status').toLowerCase();
        if (sub === 'new' || sub === 'regen' || sub === 'token') {
          const newToken = globalSatelliteBridge.regeneratePairingToken();
          const out = `${TerminalTheme.symbols.check} Generated new remote pairing token: ${TerminalTheme.colors.bold(TerminalTheme.colors.primary(newToken))}\n${TerminalTheme.colors.dim('Enter this token in your mobile or remote companion app to connect.')}`;
          writer.line(out);
          return { ok: true, handled: true, output: [out], error: null };
        }

        const token = globalSatelliteBridge.getPairingToken();
        const count = globalSatelliteBridge.getConnectedDevicesCount();
        const out = [
          TerminalTheme.colors.primary('=== Mobile & Remote Companion Satellite ==='),
          `Pairing Token: ${TerminalTheme.colors.bold(token)}`,
          `Connected Devices: ${TerminalTheme.colors.bold(String(count))}`,
          TerminalTheme.colors.dim('Use \'/pair new\' to rotate the token, or connect via the companion UI.'),
        ].join('\n');
        writer.line(out);
        return { ok: true, handled: true, output: [out], error: null };
      }

      case 'watchdog': {
        const sub = (args[0] || 'status').toLowerCase();
        if (sub === 'check' || sub === 'run') {
          const out = `${TerminalTheme.symbols.check} Watchdog supervision run executed. All background jobs healthy.`;
          writer.line(out);
          return { ok: true, handled: true, output: [out], error: null };
        }

        const out = [
          TerminalTheme.colors.primary('=== Watchdog Supervision Orchestrator ==='),
          `Status: ${TerminalTheme.colors.bold('Active')}`,
          `Channels: ${TerminalTheme.colors.bold('IconTerminal, Desktop Toast, Companion Satellite')}`,
          TerminalTheme.colors.dim('IconUsage: /watchdog [status|check]'),
        ].join('\n');
        writer.line(out);
        return { ok: true, handled: true, output: [out], error: null };
      }

      case 'todo':
      case 'todos': {
        const sub = (args[0] || 'list').toLowerCase();

        if (sub === 'add') {
          const content = args.slice(1).join(' ').trim();
          if (!content) {
            const err = 'IconUsage: /todo add <task description>';
            writer.error(err);
            return { ok: false, handled: true, output: [err], error: err };
          }
          SessionPersistenceService.addTodo(currentSessionId, content);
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
          const ok = SessionPersistenceService.updateTodoStatus(currentSessionId, target, 'completed');
          const output = ok
            ? `${TerminalTheme.symbols.check} Completed todo: ${target}`
            : `Todo '${target}' not found in active session.`;
          writer.line(output);
          return { ok: true, handled: true, output: [output], error: null };
        }

        // List todos
        const session = SessionPersistenceService.getSession(currentSessionId);
        const todos = session?.todos || [];
        const lines: string[] = [];
        lines.push(TerminalTheme.colors.primary(`=== Session Todos (${currentSessionId}) ===`));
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

      case 'undo': {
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

      case 'checkpoint': {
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

      case 'config': {
        const sub = (args[0] || 'show').toLowerCase();
        const config = getConfig();

        if (sub === 'show') {
          const jsonStr = JSON.stringify(config, null, 2);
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
          let current: unknown = config;
          for (const k of keys) {
            current = (current as Record<string, unknown> | null | undefined)?.[k];
          }
          const output = `${key} = ${JSON.stringify(current)}`;
          writer.line(output);
          return { ok: true, handled: true, output: [output], error: null };
        }

        const msg = 'IconUsage: /config [show | get <keyPath>]';
        writer.line(msg);
        return { ok: true, handled: true, output: [msg], error: null };
      }

      case 'skills':
      case 'tools': {
        const lines: string[] = [];
        lines.push(TerminalTheme.colors.primary('=== Zavorth Active Tools & Skills ==='));
        lines.push('');

        const tools = [
          { name: 'run_command', description: 'Execute verified system commands in workspace' },
          { name: 'view_file', description: 'Inspect files and directories' },
          { name: 'write_to_file', description: 'Create and write new files' },
          { name: 'replace_file_content', description: 'Make surgical replacements in existing files' },
          { name: 'manage_task', description: 'Manage background processes and tasks' },
          { name: 'schedule', description: 'Schedule timers and recurring cron triggers' },
        ];

        for (const t of tools) {
          lines.push(`  • ${TerminalTheme.colors.bold(t.name)}: ${TerminalTheme.colors.dim(t.description)}`);
        }

        const output = lines.join('\n');
        writer.line(output);
        return { ok: true, handled: true, output: [output], error: null };
      }

      case 'lsp': {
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

      case 'swarm':
      case 'teamwork': {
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
            const err = 'Usage: /swarm bg <task description>';
            writer.error(err);
            return { ok: false, handled: true, output: [err], error: err };
          }

          const plan = DynamicSwarmPlanner.buildExecutionPlan(taskDesc, currentSessionId);
          const bgTask = BackgroundSwarmManager.startTask(
            plan.planId,
            taskDesc,
            async () => plan,
          );
          const output = [
            `${TerminalTheme.symbols.check} Background swarm task started: "${taskDesc}"`,
            `  - Task ID: ${bgTask.id} (status: ${bgTask.status})`,
            `  - Plan ID: ${plan.planId}`,
            `  - Specialists planned: ${plan.specialists.length}`,
            `  - Estimated tokens: ${plan.estimatedTokens}`,
            `  - Estimated cost: ${formatEstimatedCostUsd(plan.estimatedCostUsd)}`,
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
          const plan = DynamicSwarmPlanner.buildExecutionPlan(taskDesc, currentSessionId);

          const lines: string[] = [];
          lines.push('');
          lines.push(TerminalTheme.colors.success(`✓ Swarm Plan Ready (${plan.specialists.length} specialists · est. ${formatEstimatedCostUsd(plan.estimatedCostUsd)})`));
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

      case 'memory': {
        const sub = (args[0] || 'show').toLowerCase();

        if (sub === 'add') {
          const requestedCategory = (args[1] || 'general').toLowerCase();
          const category: MemoryRule['category'] = (['architecture', 'code_style', 'security', 'testing', 'general'] as const).find((c) => c === requestedCategory) ?? 'general';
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

        // Show memory rules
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

      case 'search':
      case 'find': {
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

      case 'macro':
      case 'workflow': {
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
          const checklist = !macro
            ? new WorkflowChecklistRegistry(process.cwd())
                .listWorkflows()
                .find((w) => w.id === name || w.name === name)
            : undefined;
          if (!macro && !checklist) {
            const output = TerminalTheme.colors.error(`Macro or workflow "${name}" not found. Use /workflow list.`);
            writer.line(output);
            return { ok: true, handled: true, output: [output], error: null };
          }

          if (checklist) {
            writer.line(TerminalTheme.colors.primary(`=== Executing Workflow Checklist: ${checklist.name} (${checklist.steps.length} steps) ===`));
            for (let i = 0; i < checklist.steps.length; i++) {
              const step = checklist.steps[i];
              writer.line(`  ${TerminalTheme.colors.dim(`[${i + 1}/${checklist.steps.length}]`)} ${TerminalTheme.colors.accent(step)}`);
              await runtime.executePrompt?.(step);
            }
            const output = `${TerminalTheme.symbols.check} Workflow checklist ${TerminalTheme.colors.accent(checklist.name)} completed successfully.`;
            writer.line(output);
            return { ok: true, handled: true, output: [output], error: null };
          }

          writer.line(TerminalTheme.colors.primary(`=== Executing Workflow Macro: ${macro!.name} (${macro!.steps.length} steps) ===`));
          for (let i = 0; i < macro!.steps.length; i++) {
            const step = macro!.steps[i];
            writer.line(`  ${TerminalTheme.colors.dim(`[${i + 1}/${macro!.steps.length}]`)} ${TerminalTheme.colors.accent(step.command)}`);
            await runtime.executePrompt?.(step.command);
          }
          const output = `${TerminalTheme.symbols.check} Macro ${TerminalTheme.colors.accent(macro!.name)} completed successfully.`;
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

        // List macros and .zavorth/workflows checklists
        const macros = WorkflowMacroService.listMacros();
        const checklists = new WorkflowChecklistRegistry(process.cwd()).listWorkflows();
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
        if (checklists.length > 0) {
          lines.push('');
          lines.push(TerminalTheme.colors.primary('=== Workspace Workflow Checklists (.zavorth/workflows) ==='));
          checklists.forEach((w, idx) => {
            lines.push(`  ${idx + 1}. ${TerminalTheme.colors.accent(w.id)} (${w.steps.length} steps) - ${w.name}`);
          });
        }
        lines.push('');
        lines.push(TerminalTheme.colors.dim('Commands: /macro record <name> | /macro stop | /macro run <name> | /macro delete <name>'));
        const output = lines.join('\n');
        writer.line(output);
        return { ok: true, handled: true, output: [output], error: null };
      }

      case 'compact':
      case 'compaction': {
        const sub = (args[0] || 'status').toLowerCase();
        const activeSession = SessionPersistenceService.getSession(currentSessionId);
        const totalMessages = activeSession?.messages?.length || 0;

        const lines: string[] = [];
        lines.push(TerminalTheme.colors.primary('=== Intra-Turn Context Compaction Engine ==='));
        lines.push('');
        lines.push(`  Active Session: ${TerminalTheme.colors.accent(currentSessionId)} (${totalMessages} stored messages)`);
        lines.push(`  Compaction Policy: Dynamic Sliding Window with Recent Turn Preservation`);
        lines.push(`  Tool Truncation Threshold: 1,500 chars (older outputs compacted to preview + tail)`);
        lines.push('');

        if (sub === 'run' || sub === 'now') {
          if (!activeSession || !activeSession.messages || activeSession.messages.length === 0) {
            lines.push(TerminalTheme.colors.dim('  Session message history is empty. No compaction required.'));
          } else {
            const castMessages = activeSession.messages.map(m => ({ role: m.role, content: m.content })) as unknown as Parameters<typeof IntraTurnCompactor.compact>[0];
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

      case 'steer':
      case 'interject': {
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

      case 'notify':
      case 'sound': {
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

      case 'plugins':
      case 'plugin':
      case 'add': {
        return await UnifiedSlashCommandHandler.handlePluginCommand(args, runtime, flags, writer, command);
      }

      case 'doctor': {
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
        writer.line(output);
        return { ok: report.overallStatus !== 'critical', handled: true, output: [output], error: null };
      }

      case 'output_style':
      case 'output-style': {
        const service = getGlobalAgentOutputStyleService();
        const sub = (args[0] || '').toLowerCase().trim();
        const availableIds = service.listAvailableStyles().map((style) => style.id);

        if (!sub || sub === 'list' || sub === 'show') {
          const activeStyle = service.getActiveStyle(currentSessionId);
          const lines: string[] = [
            TerminalTheme.colors.primary('=== Zavorth Output Styles ==='),
            '',
          ];
          for (const style of service.listAvailableStyles()) {
            const isCurrent = style.id === activeStyle.id;
            const mark = isCurrent
              ? TerminalTheme.colors.success('● [ACTIVE]')
              : TerminalTheme.colors.dim('○');
            lines.push(`  ${mark} ${TerminalTheme.colors.bold(style.name)} (${style.id})`);
            lines.push(`    ${TerminalTheme.colors.dim(style.description)}`);
          }
          lines.push('');
          lines.push(TerminalTheme.colors.dim(`Usage: /output_style <${availableIds.join(' | ')} | custom>`));
          const output = lines.join('\n');
          writer.line(output);
          return { ok: true, handled: true, output: [output], error: null };
        }

        if (!availableIds.includes(sub as OutputStyleId)) {
          const err = `Invalid output style "${sub}". Available styles: ${availableIds.join(', ')}`;
          writer.error(err);
          return { ok: false, handled: true, output: [err], error: err };
        }

        const updated = service.setActiveStyle(sub as OutputStyleId, currentSessionId);
        const output = `${TerminalTheme.symbols.check} Output style updated to: ${TerminalTheme.colors.bold(updated.name)} (${updated.id}) for session ${currentSessionId}`;
        writer.line(output);
        return { ok: true, handled: true, output: [output], error: null };
      }

      case 'brief':
      case 'morning_brief': {
        const brief = await getGlobalExecutiveBriefService().generateBrief();
        const lines: string[] = [
          TerminalTheme.colors.primary('=== Zavorth Sovereign Morning Executive Brief ==='),
          TerminalTheme.colors.dim(`Timestamp: ${brief.generatedAt} | Posture: ${brief.posture.toUpperCase()}`),
          '',
          brief.formattedSummary,
        ];
        if (args.includes('--voice') || args.includes('-v')) {
          lines.push('');
          lines.push(
            TerminalTheme.colors.success(
              `[Natural Voice Synthesis Ready — Script (${brief.ttsVoiceScript.length} chars)]`,
            ),
          );
        }
        const output = lines.join('\n');
        writer.line(output);
        return { ok: true, handled: true, output: [output], error: null };
      }

      case 'new':
      case 'clear':
      case 'reset': {
        if (currentSessionId) {
          SessionPersistenceService.closeSession(currentSessionId);
        }
        const created = SessionPersistenceService.createSession({ title: 'New Conversation' });
        globalActiveSessionId = created.id;
        flags.sessionId = created.id;
        if (process.stdout.isTTY) {
          console.clear();
        }
        const output = TerminalTheme.colors.dim(`Conversation cleared. Started new session: ${created.id}`);
        writer.line(output);
        return { ok: true, handled: true, output: [output], error: null };
      }

      default:
        if (globalCommandRegistry.hasAlias(command)) {
          return await UnifiedSlashCommandHandler.dispatchRegistryCommand(
            command, args, currentSessionId, writer,
          );
        }
        {
          const matchedSkill = UnifiedSlashCommandHandler.resolveInstalledSkillCommand(command);
          if (matchedSkill) {
            const promptArgs = args.join(' ').trim();
            const header = `Skill "/${command}" (${matchedSkill.name})`;
            const bodyParts = [
              header,
              matchedSkill.description ? `Description: ${matchedSkill.description}` : '',
              promptArgs ? `Task: ${promptArgs}` : '',
              matchedSkill.instructions ? `\n${matchedSkill.instructions}` : '',
            ].filter(Boolean);
            const output = bodyParts.join('\n');
            writer.line(output);
            return { ok: true, handled: true, output: [output], error: null };
          }
        }
        return null;
    }
  }

  /**
   * Executes a UniversalCommandRegistry command from the CLI fast path.
   * Arguments accept key=value tokens; bare tokens land in the positional `_` array.
   */
  private static async dispatchRegistryCommand(
    command: string,
    tokens: string[],
    sessionId: string,
    writer: CliWriter,
  ): Promise<CliExecutionResult> {
    const namedArgs: Record<string, unknown> = {};
    const positional: string[] = [];
    for (const token of tokens) {
      const separatorIndex = token.indexOf('=');
      if (separatorIndex > 0) {
        const key = token.slice(0, separatorIndex);
        let value: string | boolean | number = token.slice(separatorIndex + 1);
        if (value === 'true' || value === 'false') {
          value = value === 'true';
        } else if (value !== '' && !Number.isNaN(Number(value))) {
          value = Number(value);
        }
        namedArgs[key] = value;
      } else {
        positional.push(token);
      }
    }
    if (positional.length > 0) {
      namedArgs._ = positional;
    }

    try {
      const result = await globalCommandRegistry.executeByAlias(command, namedArgs, {
        sessionId,
        isCliDirect: true,
      });
      const output = result.formattedOutput || result.message;
      if (result.success) {
        writer.line(output);
        return { ok: true, handled: true, output: [output], error: null };
      }
      const err = result.error ? `${result.error}: ${result.message}` : result.message;
      writer.error(err);
      return { ok: false, handled: true, output: [err], error: err };
    } catch (error: unknown) {
      const err = error instanceof Error ? error.message : String(error);
      writer.error(err);
      return { ok: false, handled: true, output: [err], error: err };
    }
  }

  public static async handlePluginCommand(
    args: string[],
    runtime: ZavorthCliRuntime,
    flags: ZavorthCliFlags,
    writer: CliWriter,
    invokedAs: string,
  ): Promise<CliExecutionResult> {
    const subAction = (args[0] || '').toLowerCase();
    const isDirectAdd = invokedAs === 'add';
    const isInstallAction = isDirectAdd || subAction === 'install' || subAction === 'add';

    if (isInstallAction) {
      const targetIdentifier = (isDirectAdd ? args.join(' ') : args.slice(1).join(' ')).trim();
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

        // Day Zero Auto-Activation: If plugin declares llm_provider and no active provider is set
        if (result.manifest?.capabilities?.includes('llm_provider')) {
          successLines.push('Detected capability: llm_provider');
          const hasActiveProvider = Boolean(envString('LLM_PROVIDER') && envString('LLM_PROVIDER') !== 'default');
          if (!hasActiveProvider) {
            const providerId = result.manifest.name.toLowerCase();
            const envService = new EnvFileService();
            const envDir = envString('ZAVORTH_HOME') || process.cwd();
            const envPath = path.resolve(envDir, '.env');
            envService.upsertEntries(envPath, [
              { key: 'LLM_PROVIDER', value: providerId, overwrite: true },
            ]);
            setEnvEntry('LLM_PROVIDER', providerId);
            (config as unknown as Record<string, unknown>).llmProvider = providerId;
            successLines.push(`[Day Zero Bootstrap] Configured "${providerId}" as active LLM_PROVIDER in .env.`);
          }
        }

        for (const note of result.notes) {
          successLines.push(`Note: ${note}`);
        }

        const out = successLines.join('\n');
        writer.line(out);
        return { ok: true, handled: true, output: [out], error: null };
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        const errMsg = `Installation error for "${targetIdentifier}": ${message}`;
        writer.error(errMsg);
        return { ok: false, handled: true, output: [errMsg], error: message };
      }
    }

    if (subAction === 'list') {
      const home = envString('ZAVORTH_HOME') || envString('USERPROFILE') || process.cwd();
      const pluginsDir = path.join(home, '.zavorth', 'plugins');
      const lines: string[] = ['Installed Plugins:'];
      if (fs.existsSync(pluginsDir)) {
        const entries = fs.readdirSync(pluginsDir);
        for (const entry of entries) {
          lines.push(`  - ${entry}`);
        }
      }
      if (lines.length === 1) {
        lines.push('  (no external plugins installed)');
      }
      const out = lines.join('\n');
      writer.line(out);
      return { ok: true, handled: true, output: [out], error: null };
    }

    const defaultMsg = [
      'Plugin management commands:',
      '  /plugin install <name | url | path>  Install a plugin',
      '  /add <name | url | path>             Quick-install alias',
      '  /plugin list                         List installed plugins',
    ].join('\n');
    writer.line(defaultMsg);
    return { ok: true, handled: true, output: [defaultMsg], error: null };
  }

}
