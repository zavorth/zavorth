import readline from 'readline/promises';
import { loadObservabilityYaml, selectRawString } from '../../shared/config/observabilityGate.js';
import { stdin as input, stdout as output } from 'process';
import { executeZavorthCliCommand } from './ZavorthCliRegistry.js';
import { runZavorthCliRepl } from './ZavorthCliReplLifecycle.js';
import { globalSpinner } from './presentation/TerminalSpinner.js';
import type {
  ZavorthCliDeps,
  ZavorthCliFlags,
  ZavorthCliIo,
  ZavorthCliRuntime,
  ZavorthCliServiceOverrides,
  CliExecutionResult,
  CliReadlineFactory,
  CliWriter,
} from './ZavorthCliContract.js';
import { defaultWriter, isCliIo, withCliConsoleSuppressedAsync } from './ZavorthCliFlowHelpers.js';

import { formatCliHelp } from './ZavorthCliSurfaceHelpers.js';
import { formatExperienceAgentSession } from './ZavorthCliExperienceRenderer.js';
import {
  buildCliRuntimeFromOverrides as buildCliRuntimeFromOverridesImpl,
  parseZavorthCliArgs as parseZavorthCliArgsImpl,
  parseZavorthCliFlags as parseZavorthCliFlagsImpl,
} from './ZavorthCliCommandHelpers.js';

export type {
  ZavorthCliDeps,
  ZavorthCliFlags,
  ZavorthCliIo,
  ZavorthCliRuntime,
  ZavorthCliServiceOverrides,
  CliExecutionResult,
  CliReadlineFactory,
  CliRuntimeProfile,
  CliWriter,
} from './ZavorthCliContract.js';

export const parseZavorthCliFlags = parseZavorthCliFlagsImpl;
export const parseZavorthCliArgs = parseZavorthCliArgsImpl;
export const buildCliRuntimeFromOverrides = buildCliRuntimeFromOverridesImpl;
export { createZavorthCli, type ZavorthCliBootstrapOptions } from './ZavorthCliBootstrap.js';

function shouldSuppressCliConsoleForInput(
  rawInput: string | null | undefined,
  flags: Pick<ZavorthCliFlags, 'json' | 'repl'>,
): boolean {
  const normalizedInput = String(rawInput || '').trim();
  if (flags.repl) {
    return true;
  }
  if (flags.json || /\s--json\b/i.test(` ${normalizedInput}`)) {
    return true;
  }
  if (normalizedInput) {
    return true;
  }
  return false;
}

import type { LLMAdapter } from '../../domain/providers/infrastructure/adapters/LLMAdapterContract.js';
import { AgentLLMRuntime } from '../../domain/execution/infrastructure/agent/AgentLLMRuntime.js';
import { getRuntimeCompositionRoot } from '../../domain/execution/infrastructure/agent/RuntimeCompositionRoot.js';
import { envString } from '@zavorth/config/runtimeEnv';

export class ZavorthCli {
  private readonly writer: CliWriter;
  private runtimePromise: Promise<ZavorthCliRuntime> | null = null;
  private readonly readlineFactory: CliReadlineFactory;
  private llmAdapter: LLMAdapter | null = null;
  private llmRuntime: AgentLLMRuntime | null = null;

  constructor(private readonly deps: ZavorthCliDeps = {}) {
    this.writer = deps.writer || defaultWriter();
    this.readlineFactory =
      deps.readlineFactory ||
      (() =>
        readline.createInterface({
          input,
          output,
        }));
    this.llmAdapter = deps.llmAdapter || null;
    this.llmRuntime = deps.llmRuntime || null;
  }

  public getLlmAdapter(): LLMAdapter | null {
    if (!this.llmAdapter && this.llmRuntime) {
      return this.llmRuntime.getRegistry().getDefault();
    }
    return this.llmAdapter;
  }

  public getAgentLLMRuntime(): AgentLLMRuntime {
    if (!this.llmRuntime) {
      this.llmRuntime = getRuntimeCompositionRoot('cli').getAgentLLMRuntime();
    }
    return this.llmRuntime;
  }

  public async run(argv: string[]): Promise<number> {
    const flags = parseZavorthCliFlags(argv);
    if (flags.headless && !String(flags.commandText || '').replace(/^ask\b/i, '').trim()) {
      this.writer.error('Headless mode requires a prompt. Usage: zavorth -p "explain this repo"');
      return 1;
    }

    if (flags.resumeSessionId === 'latest' || flags.forkFromSessionId) {
      const runtime = await this.getRuntime();
      if (runtime.sessionPlaneService) {
        const snapshot = await runtime.sessionPlaneService.buildSnapshot({
          userId: flags.userId,
          platform: flags.platform,
          chatId: flags.chatId,
          sessionId: flags.forkFromSessionId || null,
        });
        const latestSession = (snapshot as unknown as { sessions?: Array<{ id?: string }> }).sessions?.[0];
        if (flags.resumeSessionId === 'latest' && latestSession?.id) {
          flags.sessionId = latestSession.id;
        }
      }
    }

    if (flags.compactOnStart) {
      await this.runOnce('/compact', flags);
      if (!flags.commandText && !flags.repl && !process.stdin.isTTY) {
        return 0;
      }
    }

    if (flags.commandText) {
      const result = await this.runOnce(flags.commandText, flags);
      return result.ok ? 0 : 1;
    }

    if (!flags.repl && !process.stdin.isTTY) {
      this.writer.line(formatCliHelp());
      return 0;
    }

    return this.runRepl(flags);
  }

  public async runOnce(rawInput: string, flags: ZavorthCliFlags): Promise<CliExecutionResult> {
    const execute = () => executeZavorthCliCommand({
      rawInput,
      flags,
      resolveRuntime: () => this.getRuntime(),
      writer: this.writer,
    });
    return shouldSuppressCliConsoleForInput(rawInput, flags)
      ? withCliConsoleSuppressedAsync(execute)
      : execute();
  }

  public async runRepl(flags: ZavorthCliFlags): Promise<number> {
    const runtime = await this.getRuntime();
    const welcomeText = runtime.experienceCoreService
      ? formatExperienceAgentSession(runtime.experienceCoreService.buildHome({
        surface: flags.platform,
        userId: flags.userId,
        sessionId: flags.sessionId,
        workspace: flags.workspaceHint || null,
      }))
      : null;
    return runZavorthCliRepl({
      flags,
      readlineFactory: this.readlineFactory,
      writer: this.writer,
      runOnce: (rawInput: string, runFlags: ZavorthCliFlags) => this.runOnce(rawInput, runFlags),
      welcomeText,
      steerActiveRun: runtime.agentGateway?.steer
        ? async ({ text, sessionId, queueItemId }) => {
          const result = runtime.agentGateway!.steer({
            sessionId,
            text,
            source: 'zavorth-terminal-shell-steer',
            queueItemId,
          });
          return {
            ok: result.ok,
            notice: result.ok ? `Live steering accepted for run ${result.run?.id || 'active'}.`
              : `Live steering unavailable: ${result.error || 'active run not found'}. Queued locally.`,
          };
        }
        : undefined,
    });
  }

  private async getRuntime(): Promise<ZavorthCliRuntime> {
    if (this.deps.runtime) {
      return this.deps.runtime;
    }

    if (!this.runtimePromise) {
      const showSpinner = !process.argv.includes('--json') && process.stdout.isTTY;
      if (showSpinner) {
        globalSpinner.start('Connecting to the Zavorth runtime...');
      }
      const buildRuntime = () => buildCliRuntimeFromOverrides();
      const bootYamlDebug = loadObservabilityYaml().debugBoot === true;
      const bootEnvDebug = !bootYamlDebug && selectRawString({ envValue: envString('ZAVORTH_DEBUG_BOOT') ?? null, envVar: 'ZAVORTH_DEBUG_BOOT', yamlKey: 'debugBoot' }).value !== null;
      const runtimeLoader = bootYamlDebug || bootEnvDebug
        ? buildRuntime()
        : withCliConsoleSuppressedAsync(buildRuntime);
      this.runtimePromise = runtimeLoader
        .then((rt) => {
          if (showSpinner) {
            globalSpinner.succeed('Runtime connected');
          }
          return rt;
        })
        .catch((err) => {
          if (showSpinner) {
            globalSpinner.fail('Failed to connect to the Zavorth runtime');
          }
          throw err;
        });
    }

    return this.runtimePromise;
  }
}

export async function runZavorthCli(
  argv: string[],
  ioOrServices?: ZavorthCliIo | ZavorthCliServiceOverrides,
  servicesArg?: ZavorthCliServiceOverrides,
): Promise<number> {
  const io: ZavorthCliIo | undefined = isCliIo(ioOrServices) ? ioOrServices : undefined;
  const services = (
    servicesArg
    || (isCliIo(ioOrServices) ? undefined : (ioOrServices as ZavorthCliServiceOverrides | undefined))
    || undefined
  ) as ZavorthCliServiceOverrides | undefined;

  const writer: CliWriter = io
    ? {
        line: (text: string) => {
          if (io.write) {
            io.write(text);
            return;
          }
          console.log(text);
        },
        error: (text: string) => {
          if (io.error) {
            io.error(text);
            return;
          }
          console.error(text);
        },
      }
    : defaultWriter();

  if (services) {
    const flags = parseZavorthCliFlags(argv);
    const runtime = shouldSuppressCliConsoleForInput(flags.commandText, flags)
      ? await withCliConsoleSuppressedAsync(() => buildCliRuntimeFromOverrides(services))
      : await buildCliRuntimeFromOverrides(services);
    const cli = new ZavorthCli({
      writer,
      runtime,
    });
    return cli.run(argv);
  }

  const cli = new ZavorthCli({
    writer,
  });
  return cli.run(argv);
}
