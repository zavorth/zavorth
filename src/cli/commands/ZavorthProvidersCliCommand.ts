/**
 * Zavorth Providers CLI Command (Phase 8).
 *
 * Implements:
 * - zavorth providers doctor <id> [--resume <token>]
 * - zavorth provider add <id> --base-url <url> [--key <key>] [--model <model>] [--diff-form]
 * - zavorth providers list
 *
 * Provides interactive diagnostic interview on the terminal with cohesive styling,
 * instant registration on happy path, and seamless resumption across surfaces.
 */

import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import type { ZavorthCliFlags, CliWriter, CliExecutionResult } from '../ZavorthCliContract.js';
import { ProviderInterviewService } from '../../services/providers/interview/ProviderInterviewService.js';
import { TerminalInterviewRenderer } from '../../services/providers/interview/TerminalInterviewRenderer.js';
import { loadZavorthYaml } from '../../config/zavorthYaml.js';
import { renderCliSurfaceResponse } from '../../domain/surface/application/surface-response/SurfaceResponseRenderers.js';
import { TerminalTheme } from '../presentation/TerminalTheme.js';
import { paintCliBadge, paintCliDivider } from '../ZavorthCliVisualTheme.js';

export async function handleZavorthProvidersCliCommand(params: {
  args: string[];
  flags: ZavorthCliFlags;
  writer: CliWriter;
}): Promise<CliExecutionResult> {
  const { args, flags, writer } = params;
  const interviewService = new ProviderInterviewService();
  const terminalRenderer = new TerminalInterviewRenderer();

  const subCommand = (args[0] || 'list').trim().toLowerCase();

  // 1. zavorth providers list
  if (subCommand === 'list' || subCommand === 'status') {
    const config = loadZavorthYaml();
    const settings = config.providers?.settings || {};
    const providerIds = Object.keys(settings);

    if (flags.json) {
      const jsonStr = JSON.stringify(settings, null, 2);
      writer.line(jsonStr);
      return { ok: true, handled: true, output: [jsonStr], error: null };
    }

    const lines: string[] = [];
    lines.push(paintCliBadge('CONFIGURED PROVIDERS', 'brand'));
    lines.push(paintCliDivider(60, 'muted'));

    if (providerIds.length === 0) {
      lines.push(TerminalTheme.colors.secondary('No custom providers configured yet.'));
      lines.push(TerminalTheme.colors.dim('Add one with: zavorth provider add <id> --base-url <url>'));
    } else {
      for (const id of providerIds) {
        const p = settings[id];
        const base = p.baseUrl || '(no baseUrl)';
        const hasKey = p.apiKey ? 'Key Set' : 'No Key';
        lines.push(` ${TerminalTheme.symbols.dot} ${TerminalTheme.colors.bold(id)}: ${base} [${hasKey}]`);
      }
    }

    lines.push(paintCliDivider(60, 'muted'));
    const out = lines.join('\n');
    writer.line(out);
    return { ok: true, handled: true, output: lines, error: null };
  }

  // 2. zavorth provider add <id> --base-url <url> [--key <key>] [--model <model>] [--diff-form]
  if (subCommand === 'add') {
    const providerId = (args[1] || '').trim().toLowerCase();
    if (!providerId) {
      writer.line(TerminalTheme.colors.error('Error: provider ID is required. Example: zavorth provider add my-api --base-url http://localhost:8000'));
      return { ok: false, handled: true, output: [], error: 'Missing provider ID' };
    }

    // Extract flags or inline args
    let baseUrl = '';
    let apiKey = '';
    let model = '';
    let forceInterview = false;

    for (let i = 2; i < args.length; i++) {
      const arg = args[i];
      if (arg === '--base-url' && args[i + 1]) {
        baseUrl = args[i + 1];
        i++;
      } else if ((arg === '--key' || arg === '--api-key') && args[i + 1]) {
        apiKey = args[i + 1];
        i++;
      } else if ((arg === '--model' || arg === '--default-model') && args[i + 1]) {
        model = args[i + 1];
        i++;
      } else if (arg === '--diff-form' || arg === '--interview') {
        forceInterview = true;
      }
    }

    if (!baseUrl) {
      writer.line(TerminalTheme.colors.error('Error: --base-url <url> is required.'));
      return { ok: false, handled: true, output: [], error: 'Missing base URL' };
    }

    writer.line(TerminalTheme.colors.dim(`Probing provider "${providerId}" at ${baseUrl}...`));

    const result = await interviewService.startInterview({
      providerId,
      baseUrl,
      apiKey: apiKey || null,
      defaultModel: model || null,
      forceInterview,
    });

    if (result.isHappyPath) {
      const successText = terminalRenderer.renderSuccess(
        providerId,
        `Provider "${providerId}" is fully OpenAI-compatible and was registered automatically.`,
        { discoveredModels: result.probeResult.discoveredModels },
      );
      writer.line(successText);
      return { ok: true, handled: true, output: [successText], error: null };
    }

    // Entered interview
    writer.line(terminalRenderer.renderQuestion(result.session, result.session.lastQuestion!));

    if (!flags.headless && !flags.json) {
      await runInteractiveCliInterview(interviewService, terminalRenderer, result.session, writer);
    }

    return { ok: true, handled: true, output: [], error: null };
  }

  // 3. zavorth providers doctor <id> [--resume <token>]
  if (subCommand === 'doctor' || subCommand === 'resume') {
    const providerId = (args[1] || '').trim().toLowerCase();
    let resumeToken = '';

    for (let i = 2; i < args.length; i++) {
      if (args[i] === '--resume' && args[i + 1]) {
        resumeToken = args[i + 1];
        i++;
      }
    }

    if (subCommand === 'resume' && !resumeToken && args[1]) {
      resumeToken = args[1];
    }

    if (!providerId && !resumeToken) {
      writer.line(TerminalTheme.colors.error('Error: provider ID or --resume token required. Example: zavorth providers doctor my-api'));
      return { ok: false, handled: true, output: [], error: 'Missing provider ID or resume token' };
    }

    let session;
    try {
      if (resumeToken) {
        const resumed = interviewService.resumeInterview(resumeToken);
        session = resumed.session;
      } else {
        const config = loadZavorthYaml();
        const settingsMap = (config.providers?.settings || {}) as Record<string, { baseUrl?: string; apiKey?: string } | undefined>;
        const settings = settingsMap[providerId] || {};
        const baseUrl = settings.baseUrl || 'http://localhost:11434';
        const apiKey = settings.apiKey;

        const started = await interviewService.startInterview({
          providerId,
          baseUrl,
          apiKey: apiKey || null,
          forceInterview: true,
        });
        session = started.session;
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      writer.line(TerminalTheme.colors.error(`Doctor error: ${msg}`));
      return { ok: false, handled: true, output: [], error: msg };
    }

    if (session.status === 'completed') {
      const msg = terminalRenderer.renderSuccess(session.providerId, `Provider "${session.providerId}" is in healthy, verified state.`);
      writer.line(msg);
      return { ok: true, handled: true, output: [msg], error: null };
    }

    writer.line(terminalRenderer.renderQuestion(session, session.lastQuestion!));

    if (!flags.headless && !flags.json) {
      await runInteractiveCliInterview(interviewService, terminalRenderer, session, writer);
    }

    return { ok: true, handled: true, output: [], error: null };
  }

  writer.line(TerminalTheme.colors.error(`Unknown providers subcommand "${subCommand}". Options: list, add, doctor.`));
  return { ok: false, handled: true, output: [], error: 'Unknown subcommand' };
}

async function runInteractiveCliInterview(
  interviewService: ProviderInterviewService,
  renderer: TerminalInterviewRenderer,
  initialSession: import('../../services/providers/interview/ProbeObservationContract.js').ProviderInterviewSession,
  writer: CliWriter,
): Promise<void> {
  const rl = readline.createInterface({ input, output });
  let currentSession = initialSession;

  try {
    while (currentSession.status === 'interviewing' && currentSession.lastQuestion) {
      const question = currentSession.lastQuestion;
      const ans = await rl.question(TerminalTheme.colors.primary(`Select an option [1-${question.choices.length}] (or 'q' to pause): `));
      const cleanAns = ans.trim().toLowerCase();

      if (cleanAns === 'q' || cleanAns === 'quit' || cleanAns === 'exit') {
        writer.line(
          TerminalTheme.colors.warning(
            `\nInterview paused. Resume later via:\n  zavorth providers doctor ${currentSession.providerId} --resume ${currentSession.resumeToken}\n`,
          ),
        );
        break;
      }

      const choiceIndex = parseInt(cleanAns, 10) - 1;
      if (isNaN(choiceIndex) || choiceIndex < 0 || choiceIndex >= question.choices.length) {
        writer.line(TerminalTheme.colors.error(`Please enter a valid number between 1 and ${question.choices.length}.`));
        continue;
      }

      const choice = question.choices[choiceIndex];
      let inputValue: string | undefined;

      if (choice.requiresInput) {
        const promptText = choice.inputPrompt || `Enter value for ${choice.label}: `;
        inputValue = await rl.question(TerminalTheme.colors.accent(`${promptText} `));
      }

      writer.line(TerminalTheme.colors.dim(`\nApplying choice "${choice.label}" and re-probing...`));

      const res = await interviewService.processAnswer(currentSession.id, choice.id, inputValue);
      currentSession = res.session;

      if (res.completed) {
        writer.line(renderer.renderSuccess(currentSession.providerId, res.message));
        break;
      } else {
        writer.line(renderer.renderQuestion(currentSession, currentSession.lastQuestion!));
      }
    }
  } finally {
    rl.close();
  }
}
