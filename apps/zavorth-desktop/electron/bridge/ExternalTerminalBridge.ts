/**
 * "Open in terminal" IPC — hand a session to the user's own terminal.
 *
 * Resolves the Zavorth backend for the TUI resume args (one ladder in
 * ExternalTerminalBackend), writes the launcher script under userData
 * (mode 0700 where the OS honors it), resolves the platform terminal
 * launch, and spawns it detached + unref'd: the terminal window outlives
 * the desktop app and never inherits our stdio. Every failure answers
 * `{ok:false, error}` — nothing here pretends a terminal opened.
 */

import { spawn, type SpawnOptions } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import type { IpcMain } from 'electron';

import {
  IPC_CHANNELS,
  type OpenInTerminalRequest,
  type OpenInTerminalResult,
} from '../../src/core/contracts/IpcContracts.js';
import { hiddenWindowsChildOptions } from '../windows-child-options.js';
import {
  buildTerminalScript,
  resolveTerminalLaunch,
  terminalScriptEnv,
  terminalScriptExtension,
  tuiResumeArgs,
} from './ExternalTerminal.js';
import {
  findOnPath,
  resolveZavorthBackend,
  sanitizeWorkspaceCwd,
  type ResolvedZavorthBackend,
} from './ExternalTerminalBackend.js';

export interface ExternalTerminalBridgeDeps {
  readonly ipcMain: IpcMain;
  readonly getUserDataDir: () => string;
  readonly getHomeDir: () => string;
  readonly zavorthHome: string;
  /** Development source checkout root; null when packaged/unknown. */
  readonly sourceRepoRoot?: string | null;
  readonly resolveBackend?: (args: readonly string[]) => ResolvedZavorthBackend | null;
  readonly findOnPath?: (command: string) => string | null;
  readonly spawnDetached?: (command: string, args: readonly string[]) => void;
  readonly log?: (message: string) => void;
}

export function registerExternalTerminalBridge(deps: ExternalTerminalBridgeDeps): () => void {
  const log = deps.log ?? (() => undefined);
  const findCommand = deps.findOnPath ?? ((command: string) => findOnPath(command));
  const resolveBackend =
    deps.resolveBackend ??
    ((args: readonly string[]) =>
      resolveZavorthBackend(args, {
        zavorthHome: deps.zavorthHome,
        sourceRepoRoot: deps.sourceRepoRoot ?? null,
      }));
  const spawnDetached =
    deps.spawnDetached ??
    ((command: string, args: readonly string[]) => {
      const options = hiddenWindowsChildOptions({ detached: true, stdio: 'ignore' }) as SpawnOptions;
      const child = spawn(command, [...args], options);
      child.unref();
    });

  const handler = async (_event: unknown, request: OpenInTerminalRequest): Promise<OpenInTerminalResult> => {
    const sessionId = typeof request?.sessionId === 'string' ? request.sessionId.trim() : '';

    if (!sessionId) {
      return { ok: false, error: 'invalid-session-id' };
    }

    try {
      const profile = typeof request.profile === 'string' ? request.profile.trim() : '';
      const backend = resolveBackend(tuiResumeArgs(sessionId, profile || undefined));

      if (!backend?.command) {
        return { ok: false, error: 'Backend runtime is not installed yet' };
      }

      const cwd = sanitizeWorkspaceCwd(request.cwd, { homeDir: deps.getHomeDir() });
      const scriptDir = path.join(deps.getUserDataDir(), 'open-in-terminal');
      fs.mkdirSync(scriptDir, { recursive: true });

      const scriptPath = path.join(
        scriptDir,
        `zavorth-${crypto.randomBytes(6).toString('hex')}${terminalScriptExtension()}`,
      );

      fs.writeFileSync(
        scriptPath,
        buildTerminalScript({
          args: backend.args,
          command: backend.command,
          cwd,
          env: terminalScriptEnv(backend.env, deps.zavorthHome),
        }),
        { mode: 0o700 },
      );

      const launch = resolveTerminalLaunch({ findOnPath: findCommand, scriptPath });

      if (!launch) {
        return { ok: false, error: 'No terminal emulator found' };
      }

      log(`[terminal] opening session ${sessionId} via ${launch.command} (${backend.label})`);
      spawnDetached(launch.command, launch.args);

      return { ok: true };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log(`[terminal] open in terminal failed: ${message}`);
      return { ok: false, error: message };
    }
  };

  deps.ipcMain.handle(IPC_CHANNELS.OPEN_IN_TERMINAL, handler);

  return () => {
    deps.ipcMain.removeHandler(IPC_CHANNELS.OPEN_IN_TERMINAL);
  };
}
