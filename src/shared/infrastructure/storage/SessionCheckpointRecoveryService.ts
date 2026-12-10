/**
 * Session Checkpoint Recovery Service.
 * Persists atomic step snapshots at tool boundaries to enable instant crash recovery and uninterrupted turn resumption.
 */

import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { logger } from '../../../logger.js';

export interface SessionStepCheckpoint {
  sessionId: string;
  stepIndex: number;
  totalSteps: number;
  lastCompletedTool: string;
  modifiedFiles: string[];
  pendingTask: string;
  timestamp: string;
}

export class SessionCheckpointRecoveryService {
  private static getCheckpointDir(): string {
    const localDir = path.join(process.cwd(), '.zavorth', 'checkpoints');
    if (!fs.existsSync(localDir)) {
      try {
        fs.mkdirSync(localDir, { recursive: true });
      } catch {
        const homeDir = path.join(os.homedir(), '.zavorth', 'checkpoints');
        if (!fs.existsSync(homeDir)) fs.mkdirSync(homeDir, { recursive: true });
        return homeDir;
      }
    }
    return localDir;
  }

  /**
   * Saves an atomic step checkpoint for a session.
   */
  static saveCheckpoint(checkpoint: SessionStepCheckpoint): void {
    const file = path.join(this.getCheckpointDir(), `${checkpoint.sessionId}.json`);
    try {
      fs.writeFileSync(file, JSON.stringify(checkpoint, null, 2), 'utf-8');
    } catch (error) { logger.debug('Safe non-blocking write', error); }
  }

  /**
   * Retrieves pending checkpoint for a session.
   */
  static getCheckpoint(sessionId: string): SessionStepCheckpoint | null {
    const file = path.join(this.getCheckpointDir(), `${sessionId}.json`);
    if (fs.existsSync(file)) {
      try {
        const raw = fs.readFileSync(file, 'utf-8');
        return JSON.parse(raw);
      } catch {
        return null;
      }
    }
    return null;
  }

  /**
   * Clears checkpoint upon clean session completion.
   */
  static clearCheckpoint(sessionId: string): void {
    const file = path.join(this.getCheckpointDir(), `${sessionId}.json`);
    if (fs.existsSync(file)) {
      try {
        fs.unlinkSync(file);
      } catch (error) { logger.debug('Ignore', error); }
    }
  }

  /**
   * Lists all pending recoverable checkpoints across sessions.
   */
  static listPendingCheckpoints(): SessionStepCheckpoint[] {
    const dir = this.getCheckpointDir();
    const checkpoints: SessionStepCheckpoint[] = [];

    try {
      if (fs.existsSync(dir)) {
        const files = fs.readdirSync(dir);
        for (const file of files) {
          if (file.endsWith('.json')) {
            try {
              const raw = fs.readFileSync(path.join(dir, file), 'utf-8');
              const parsed: SessionStepCheckpoint = JSON.parse(raw);
              if (parsed.sessionId && parsed.stepIndex !== undefined) {
                checkpoints.push(parsed);
              }
            } catch (error) { logger.debug('Ignore corrupt', error); }
          }
        }
      }
    } catch (error) { logger.debug('Non-blocking', error); }

    return checkpoints;
  }

  /**
   * Deterministically repairs interrupted tool-call trees after a crash or
   * fork by synthesizing explicit `TOOL_NOT_STARTED` or `TOOL_OUTCOME_UNKNOWN`
   * terminal records for any dangling tool invocation.
   */
  static repairInterruptedToolTree(
    records: readonly {
      readonly toolCallId: string;
      readonly toolName: string;
      readonly phase: 'planned' | 'started' | 'completed';
    }[],
  ): readonly {
    readonly toolCallId: string;
    readonly toolName: string;
    readonly syntheticStatus: 'TOOL_NOT_STARTED' | 'TOOL_OUTCOME_UNKNOWN';
  }[] {
    const phasesByCall = new Map<
      string,
      { readonly toolName: string; readonly phases: Set<'planned' | 'started' | 'completed'> }
    >();

    for (const rec of records) {
      const existing = phasesByCall.get(rec.toolCallId);
      if (existing) {
        existing.phases.add(rec.phase);
      } else {
        phasesByCall.set(rec.toolCallId, {
          toolName: rec.toolName,
          phases: new Set([rec.phase]),
        });
      }
    }

    const repairs: {
      readonly toolCallId: string;
      readonly toolName: string;
      readonly syntheticStatus: 'TOOL_NOT_STARTED' | 'TOOL_OUTCOME_UNKNOWN';
    }[] = [];

    for (const [toolCallId, entry] of phasesByCall.entries()) {
      if (entry.phases.has('completed')) continue;
      repairs.push({
        toolCallId,
        toolName: entry.toolName,
        syntheticStatus: entry.phases.has('started') ? 'TOOL_OUTCOME_UNKNOWN' : 'TOOL_NOT_STARTED',
      });
    }

    return repairs;
  }
}
