import readline from 'node:readline';
import { loadUiYaml } from '../../../shared/config/uiGate.js';
import { yamlFirst } from '../../../shared/config/yamlPrecedence.js';
import { v4 as uuidv4 } from 'uuid';
import type {
  CommandExecutionParams,
} from '../descriptor/CommandDescriptorContract.js';
import type { CliExecutionResult, ZavorthCliFlags } from '../ZavorthCliContract.js';
import {
  CentralChannelRuntimeService,
} from '../../../domain/channels/infrastructure/channel-core/CentralChannelRuntimeService.js';
import type {
  CanonicalChannelEvent,
  CanonicalEventDispatchResult,
} from '../../../domain/channels/infrastructure/channel-core/CentralChannelRuntimeContract.js';
import { renderSurfaceResponseForTarget } from '../../../domain/surface/application/surface-response/SurfaceResponseRenderers.js';
import { TerminalTheme } from '../presentation/TerminalTheme.js';
import { TerminalPanel } from '../presentation/TerminalPanel.js';
import { buildZavorthCliFailureReport } from '../ZavorthCliFailureReport.js';
import { CliChannelAdapter } from '../../../domain/channels/infrastructure/adapters/CliChannelAdapter.js';
import { GatewayEventBus } from '../../../infrastructure/gateway/src/gateways/events/GatewayEventBus';
import { envString } from '@zavorth/config/runtimeEnv';
import { logger } from '../../../logger.js';

let sharedCentralRuntime: CentralChannelRuntimeService | null = null;

export function getOrCreateCentralRuntime(): CentralChannelRuntimeService {
  if (!sharedCentralRuntime) {
    sharedCentralRuntime = new CentralChannelRuntimeService();
    const eventBus = new GatewayEventBus();
    const cliAdapter = new CliChannelAdapter(eventBus);
    cliAdapter.attachCentralChannelRuntime(sharedCentralRuntime);
    sharedCentralRuntime.registerChannelAdapter(cliAdapter);
  }
  return sharedCentralRuntime;
}

export function setSharedCentralRuntime(runtime: CentralChannelRuntimeService | null): void {
  sharedCentralRuntime = runtime;
}

export async function dispatchTerminalTurn(
  runtime: CentralChannelRuntimeService,
  sessionId: string,
  userText: string,
): Promise<CanonicalEventDispatchResult> {
  const event: CanonicalChannelEvent = {
    eventId: uuidv4(),
    channelId: 'cli',
    surface: 'cli',
    chatId: sessionId,
    actor: {
      actorId: 'cli-operator',
      channelUserId: 'cli-local',
      surface: 'cli',
      roles: ['operator', 'admin'],
    },
    message: {
      text: userText,
    },
    timestamp: new Date().toISOString(),
  };

  return runtime.receiveCanonicalEvent(event);
}

export async function handleZavorthChatChannelCommand(
  params: CommandExecutionParams,
): Promise<CliExecutionResult> {
  const { args, flags, writer } = params;
  const extendedFlags = flags as ZavorthCliFlags & {
    quiet?: boolean;
    noTty?: boolean;
    ['no-tty']?: boolean;
    resume?: string | boolean;
    fork?: string | boolean;
    compact?: boolean;
  };
  const isQuiet = Boolean(extendedFlags.quiet || loadUiYaml().quiet || yamlFirst(null, envString('ZAVORTH_QUIET'), 'ZAVORTH_QUIET', 'ui.quiet', (raw) => raw, ''));
  const isJson = Boolean(flags.json || extendedFlags.noTty || extendedFlags['no-tty']);

  const resumeId =
    typeof extendedFlags.resume === 'string' && extendedFlags.resume.trim().length > 0
      ? extendedFlags.resume.trim()
      : undefined;
  const forkSourceId =
    typeof extendedFlags.fork === 'string' && extendedFlags.fork.trim().length > 0
      ? extendedFlags.fork.trim()
      : undefined;
  const sessionId = forkSourceId
    ? `cli_fork_${forkSourceId}_${Date.now()}`
    : resumeId || String(flags.sessionId || `cli_session_${Date.now()}`);
  const runtime = getOrCreateCentralRuntime();

  if (extendedFlags.compact && args.join(' ').trim().length === 0) {
    const compactResult = await dispatchTerminalTurn(runtime, sessionId, '/compact run');
    if (isJson) {
      writer.line(JSON.stringify({ sessionId, action: 'compact', status: compactResult.status, text: compactResult.response?.text || null }, null, 2));
    } else {
      writer.line(compactResult.response?.text || `Compaction triggered for session ${sessionId}.`);
    }
    return {
      ok: compactResult.status !== 'error',
      handled: true,
      output: [compactResult.response?.text || `Compaction triggered for session ${sessionId}.`],
      error: compactResult.error || null,
    };
  }

  // If initial text prompt is supplied via args, dispatch single turn
  const initialText = args.join(' ').trim();
  if (initialText.length > 0) {
    const result = await dispatchTerminalTurn(runtime, sessionId, initialText);
    if (isJson) {
      const output = JSON.stringify({
        sessionId,
        status: result.status,
        handled: result.handled,
        text: result.response?.text || null,
        surfaceResponse: result.response?.surfaceResponse || null,
        error: result.error || null,
      }, null, 2);
      writer.line(output);
      return {
        ok: result.handled,
        handled: true,
        output: [output],
        error: result.error || null,
      };
    }

    renderTurnResult(result, writer);
    return {
      ok: result.handled,
      handled: true,
      output: [result.response?.text || 'Turn finished.'],
      error: result.error || null,
    };
  }

  // Non-interactive pipe or --no-tty: read from stdin or output prompt guidance
  if (!process.stdin.isTTY || extendedFlags.noTty || extendedFlags['no-tty']) {
    const stdinContent = await readAllStdin();
    if (stdinContent.trim().length > 0) {
      const result = await dispatchTerminalTurn(runtime, sessionId, stdinContent.trim());
      const output = JSON.stringify({
        sessionId,
        status: result.status,
        handled: result.handled,
        text: result.response?.text || null,
        surfaceResponse: result.response?.surfaceResponse || null,
      }, null, 2);
      writer.line(output);
      return {
        ok: result.handled,
        handled: true,
        output: [output],
        error: null,
      };
    }

    if (isJson) {
      const output = JSON.stringify({
        sessionId,
        status: 'ready',
        message: 'No input provided via pipe or args.',
      });
      writer.line(output);
      return {
        ok: true,
        handled: true,
        output: [output],
        error: null,
      };
    }
  }

  // Interactive TTY REPL session
  if (!isQuiet) {
    writer.line(TerminalPanel.render(
      `Zavorth Terminal Channel [Session: ${sessionId}]\nType /exit or Ctrl+C to disconnect. Surface: CLI.`,
      { title: 'Terminal Surface Ready', type: 'info' },
    ));
  }

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: true,
  });

  try {
    await new Promise<void>((resolve) => {
      rl.setPrompt(TerminalTheme.colors.primary('zavorth> '));
      rl.prompt();

      rl.on('line', async (line) => {
        const text = line.trim();
        if (text === '/exit' || text === 'exit' || text === 'quit') {
          rl.close();
          return;
        }

        if (text.length === 0) {
          rl.prompt();
          return;
        }

        try {
          const result = await dispatchTerminalTurn(runtime, sessionId, text);
          renderTurnResult(result, writer);
        } catch (error: unknown) {
          // Phase U2, gate finding L5: LLM and runtime failures reach this
          // handler as STRUCTURED failures — `RuntimeModelFailureError`
          // carrying the canonical failure class, or provider adapter
          // errors carrying `category` (see PROVIDER_FAILURE_TAXON_MAP).
          // Rendering must feed the structured error into the
          // failure-presentation classifier; a bare `error.message` drops
          // the class/category signals and degrades the taxon to substring
          // heuristics. Provider adapters are contractually expected to
          // carry `category` on their errors — preserve it whenever the
          // failure is wrapped or rethrown. No raw message reaches the
          // user-facing output; the classifier redacts before capping.
          const report = buildZavorthCliFailureReport({
            message: 'Zavorth could not complete the turn.',
            error,
          });
          writer.error(TerminalPanel.render(report.lines.join('\n'), { title: 'Turn Error', type: 'error' }));
        }

        rl.prompt();
      });

      rl.on('close', () => {
        if (!isQuiet) {
          writer.line(TerminalTheme.colors.dim('\nDisconnected from terminal session.\n'));
        }
        resolve();
      });
    });
  } finally {
    rl.close();
  }

  return {
    ok: true,
    handled: true,
    output: ['Terminal session ended.'],
    error: null,
  };
}

function renderTurnResult(
  result: CanonicalEventDispatchResult,
  writer: { line(text: string): void; error(text: string): void },
): void {
  if (result.response?.surfaceResponse) {
    const rendered = renderSurfaceResponseForTarget('cli', result.response.surfaceResponse);
    writer.line(rendered.text);
    if (result.response.surfaceResponse.actions && result.response.surfaceResponse.actions.length > 0) {
      const actionsList = result.response.surfaceResponse.actions
        .map((act, idx) => `  [${idx + 1}] ${act.label} (${act.id})`)
        .join('\n');
      writer.line(TerminalTheme.colors.dim(`\nAvailable Actions:\n${actionsList}\n`));
    }
    return;
  }

  if (result.response?.text) {
    writer.line(result.response.text);
    return;
  }

  if (result.error) {
    writer.line(TerminalPanel.render(result.error, { title: 'Turn Skipped', type: 'warning' }));
  }
}

async function readAllStdin(): Promise<string> {
  return new Promise<string>((resolve) => {
    let data = '';
    process.stdin.setEncoding('utf-8');
    const onData = (chunk: string | Buffer) => {
      data += chunk;
    };
    const onEnd = () => {
      cleanup();
      resolve(data);
    };
    const cleanup = () => {
      clearTimeout(timer);
      process.stdin.removeListener('data', onData);
      process.stdin.removeListener('end', onEnd);
      try {
        process.stdin.pause();
        if (typeof process.stdin.unref === 'function') {
          process.stdin.unref();
        }
      } catch (error) { logger.debug('Safe fallback for mocked stdin streams', error); }
    };
    const timer = setTimeout(() => {
      cleanup();
      resolve(data);
    }, 100);
    timer.unref();

    process.stdin.on('data', onData);
    process.stdin.on('end', onEnd);
  });
}
