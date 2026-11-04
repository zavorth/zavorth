import readline from 'readline/promises';
import { loadObservabilityYaml, selectRawString } from '../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/config/observabilityGate.ts';
import { stdin as input, stdout as output } from 'process';
import { executeZavorthCliCommand } from '../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/presentation/cli/ZavorthCliRegistry.ts';
import { runZavorthCliRepl } from '../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/presentation/cli/ZavorthCliReplLifecycle.ts';
import { globalSpinner } from '../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/presentation/cli/presentation/TerminalSpinner.ts';
import type {
  ZavorthCliDeps,
  ZavorthCliFlags,
  ZavorthCliIo,
  ZavorthCliRuntime,
  ZavorthCliServiceOverrides,
  CliExecutionResult,
  CliReadlineFactory,
  CliWriter,
} from '../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/presentation/cli/ZavorthCliContract.ts';
import { defaultWriter, isCliIo, withCliConsoleSuppressedAsync } from '../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/presentation/cli/ZavorthCliFlowHelpers.ts';

import { formatCliHelp } from '../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/presentation/cli/ZavorthCliSurfaceHelpers.ts';
import { formatExperienceAgentSession } from '../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/presentation/cli/ZavorthCliExperienceRenderer.ts';
import {
  buildCliRuntimeFromOverrides as buildCliRuntimeFromOverridesImpl,
  parseZavorthCliArgs as parseZavorthCliArgsImpl,
  parseZavorthCliFlags as parseZavorthCliFlagsImpl,
} from '../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/presentation/cli/ZavorthCliCommandHelpers.ts';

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
} from '../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/presentation/cli/ZavorthCliContract.ts';

export const parseZavorthCliFlags = parseZavorthCliFlagsImpl;
export const parseZavorthCliArgs = parseZavorthCliArgsImpl;
export const buildCliRuntimeFromOverrides = buildCliRuntimeFromOverridesImpl;
export { createZavorthCli, type ZavorthCliBootstrapOptions } from '../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/presentation/cli/ZavorthCliBootstrap.ts';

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

import type { LLMAdapter } from '../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/adapters/llm/LLMAdapterContract.ts';
import { AgentLLMRuntime } from '../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/runtime/agent/AgentLLMRuntime.ts';
import { getRuntimeCompositionRoot } from '../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/runtime/agent/RuntimeCompositionRoot.ts';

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
      const bootEnvDebug = !bootYamlDebug && selectRawString({ envValue: process.env.ZAVORTH_DEBUG_BOOT ?? null, envVar: 'ZAVORTH_DEBUG_BOOT', yamlKey: 'debugBoot' }).value !== null;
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
