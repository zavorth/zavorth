import fs from 'fs';
import path from 'path';
import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '@zavorth/domain/providers/domain/ports/ILanguageModelProvider.ts';
import { logger } from '../../../logger.js';
import { buildToolExecutionFailure, serializeToolFailure } from './ToolExecutionFailure.js';
import {
  getSharedZeroTokenWatchEngine,
  type ZeroTokenWatchKind,
} from '../watches/ZeroTokenWatchEngine.js';

export class ZavorthFileWatcherTool extends BaseTool {
  public readonly name = 'zavorth_file_watcher';

  public readonly description =
    'Manage zero-token watches for files, directories, local TCP ports, and command output diffs without LLM polling cost.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        description: "Action: 'start', 'stop', 'pause', 'resume', 'list', 'status', 'log'.",
      },
      kind: {
        type: 'string',
        description: "Watch kind: 'file' (default), 'port', or 'command'.",
      },
      target: {
        type: 'string',
        description: 'Directory/file path, TCP port number, or shell command to watch.',
      },
      command: {
        type: 'string',
        description: 'Optional command for command watches or action on change.',
      },
      watch_id: {
        type: 'string',
        description: 'Watcher ID (for stop/pause/resume/status/log).',
      },
      directory: {
        type: 'string',
        description: 'Legacy alias for target directory when kind is file.',
      },
      cooldown_ms: {
        type: 'number',
        description: 'Cooldown window between wake events in milliseconds (default 2000).',
      },
    },
    required: ['action'],
  };

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = String(args.action || '').trim();
    if (!action) return 'Error: "action" parameter is required.';

    switch (action) {
      case 'start': return this.startWatcher(args);
      case 'stop': return this.stopWatcher(args);
      case 'pause': return this.pauseWatcher(args);
      case 'resume': return this.resumeWatcher(args);
      case 'list': return this.listWatchers();
      case 'status': return this.watcherStatus(args);
      case 'log': return this.watcherLog(args);
      default: return `Error: action "${action}" is invalid.`;
    }
  }

  private startWatcher(args: Record<string, unknown>): string {
    const rawKind = String(args.kind || 'file').trim().toLowerCase();
    const kind: ZeroTokenWatchKind =
      rawKind === 'port' || rawKind === 'command' ? rawKind : 'file';
    const rawTarget = String(args.target || args.directory || '').trim();
    if (!rawTarget) return 'Error: "target" (or "directory") is required.';

    try {
      const target = kind === 'file' ? path.resolve(rawTarget) : rawTarget;
      // A watch on a path that does not exist can never fire; refuse it at the
      // boundary instead of registering a dead watcher.
      if (kind === 'file' && !fs.existsSync(target)) {
        return `Error: target "${target}" not found.`;
      }
      const record = getSharedZeroTokenWatchEngine().add({
        kind,
        target,
        command: typeof args.command === 'string' ? args.command : undefined,
        cooldownMs: typeof args.cooldown_ms === 'number' ? args.cooldown_ms : undefined,
      });
      return `Zero-token watch started:\n  ID: ${record.id}\n  Kind: ${record.kind}\n  Target: ${record.target}`;
    } catch (error: unknown) {
      logger.warn('[Zavorth File Watcher] lifecycle operation failed', error);
      return serializeToolFailure(buildToolExecutionFailure({ error, operation: 'lifecycle operation failed' }));
    }
  }

  private stopWatcher(args: Record<string, unknown>): string {
    const watchId = String(args.watch_id || '');
    if (!watchId) return 'Error: "watch_id" is required.';
    const removed = getSharedZeroTokenWatchEngine().remove(watchId);
    if (!removed) return `Error: watcher "${watchId}" not found.`;
    return `Watcher "${watchId}" stopped.`;
  }

  private pauseWatcher(args: Record<string, unknown>): string {
    const watchId = String(args.watch_id || '');
    if (!watchId) return 'Error: "watch_id" is required.';
    const ok = getSharedZeroTokenWatchEngine().pause(watchId);
    if (!ok) return `Error: watcher "${watchId}" not found.`;
    return `Watcher "${watchId}" paused.`;
  }

  private resumeWatcher(args: Record<string, unknown>): string {
    const watchId = String(args.watch_id || '');
    if (!watchId) return 'Error: "watch_id" is required.';
    const ok = getSharedZeroTokenWatchEngine().resume(watchId);
    if (!ok) return `Error: watcher "${watchId}" not found.`;
    return `Watcher "${watchId}" resumed.`;
  }

  private listWatchers(): string {
    const list = getSharedZeroTokenWatchEngine().list();
    if (list.length === 0) return 'No active zero-token watches.';
    return [
      'Zero-Token Watches:',
      ...list.map((w) => `  ${w.id}: [${w.kind}] ${w.target} (${w.status}) wakes:${w.wakeCount}`),
    ].join('\n');
  }

  private watcherStatus(args: Record<string, unknown>): string {
    const watchId = String(args.watch_id || '');
    if (!watchId) return 'Error: "watch_id" is required.';
    const w = getSharedZeroTokenWatchEngine().list().find((item) => item.id === watchId);
    if (!w) return `Error: watcher "${watchId}" not found.`;
    return [
      `Watcher: ${w.id}`,
      `  Kind: ${w.kind}`,
      `  Target: ${w.target}`,
      `  Status: ${w.status}`,
      `  Wakes: ${w.wakeCount}`,
      `  Tokens spent: ${w.tokensSpent}`,
    ].join('\n');
  }

  private watcherLog(args: Record<string, unknown>): string {
    const watchId = String(args.watch_id || '');
    if (!watchId) return 'Error: "watch_id" is required.';
    const engine = getSharedZeroTokenWatchEngine();
    const watch = engine.list().find((item) => item.id === watchId);
    if (!watch) return `Error: watcher "${watchId}" not found.`;
    const events = engine.getEvents(watchId);
    if (events.length === 0) return 'No events captured yet.';
    return [
      `Event log for "${watchId}" (${events.length} events):`,
      ...events.slice(-20).map((entry) => `  [${entry.timestamp}] ${entry.event}: ${entry.target}`),
    ].join('\n');
  }
}
