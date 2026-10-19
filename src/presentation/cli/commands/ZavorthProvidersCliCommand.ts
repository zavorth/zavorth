/**
 * Zavorth Providers CLI Command.
 *
 * Implements:
 * - zavorth providers doctor <id> [--resume <token>]
 * - zavorth provider add [<id>] [--base-url <url>] [--key <key>] [--model <model>] [--diff-form]
 * - zavorth provider author <id> --base-url <url> --api-key-env <ENV> --docs-file <path> (agent-authored plugin)
 * - zavorth providers list
 *
 * Catalog ids resolve endpoint and default model automatically, so the user
 * only supplies the credential. A failed probe is terminal: no registration
 * happens and the exact observation is printed.
 */

import readline from 'node:readline/promises';
import fs from 'node:fs';
import { stdin as input, stdout as output } from 'node:process';
import type { ZavorthCliFlags, CliWriter, CliExecutionResult } from '../ZavorthCliContract.js';
import { ProviderInterviewService } from '../../../domain/providers/infrastructure/interview/ProviderInterviewService.js';
import { TerminalInterviewRenderer } from '../../../domain/providers/infrastructure/interview/TerminalInterviewRenderer.js';
import { ProviderAuthoringService } from '../../../domain/providers/infrastructure/authoring/ProviderAuthoringService.js';
import { LlmRuntimeService } from '../../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import { loadZavorthYaml } from '../../../config/zavorthYaml.js';
import { TerminalTheme } from '../presentation/TerminalTheme.js';
import { paintCliBadge, paintCliDivider } from '../ZavorthCliVisualTheme.js';
import { ZavorthProviderFuzzyResolver } from '../../../domain/providers/catalog/ZavorthProviderFuzzyResolver.js';
import { providerCatalogRegistry } from '../../../domain/providers/catalog/ProviderCatalogRegistry.js';
import {
  findCatalogProvider,
  UNIVERSAL_PROVIDER_CATALOG,
  type ProviderCatalogEntry,
} from '../../../domain/providers/catalog/UniversalProviderCatalog.js';
import type {
  ProbeObservationResult,
} from '../../../domain/providers/infrastructure/interview/ProbeObservationContract.js';

/**
 * Non-blocking typo nudge for `provider add`: when the new id fails to
 * exact-match but closely resembles a registered/built-in id (similarity at
 * or above 0.70, strictly below 1.0), surface the near match so the user can
 * correct it. Pure suggestion — the registration itself is never re-routed.
 */
export function describeProviderTypoNudge(
  providerId: string,
  resolver: ZavorthProviderFuzzyResolver,
): string | null {
  const close = resolver.suggestCloseProviderId(providerId);
  if (!close) {
    return null;
  }
  return `Note: '${providerId}' did not match an existing provider; if you meant '${close.id}', use that id`;
}

export type ProviderAddTarget = {
  providerId: string;
  baseUrl: string;
  defaultModel: string | null;
  credentialEnv: string | null;
  catalogEntry: ProviderCatalogEntry | null;
};

/**
 * Resolve `provider add` inputs without touching the network.
 *
 * A catalog id supplies endpoint, default model and the credential env-var
 * name, so the user only provides (or already has in the environment) the API
 * key. Unknown ids keep the explicit `--base-url` contract.
 */
export function resolveProviderAddTarget(input: {
  providerId: string;
  baseUrl?: string;
  model?: string;
}): { target: ProviderAddTarget | null; error: string | null } {
  const providerId = input.providerId.trim().toLowerCase();
  const entry = findCatalogProvider(providerId);
  const flaggedBaseUrl = (input.baseUrl || '').trim();
  const baseUrl = flaggedBaseUrl || (entry?.baseUrl || '').trim();

  if (!baseUrl) {
    return {
      target: null,
      error: entry
        ? `Provider "${providerId}" has no catalog endpoint. Pass --base-url <url>.`
        : 'Missing base URL: --base-url <url> is required for providers outside the catalog.',
    };
  }

  const defaultModel = (input.model || '').trim() || (entry?.defaultModel || '').trim();

  return {
    target: {
      providerId,
      baseUrl,
      defaultModel: defaultModel || null,
      credentialEnv: entry?.envKey?.trim() || null,
      catalogEntry: entry,
    },
    error: null,
  };
}

/** Catalog entries selectable by id: runtime-backed and with a known endpoint. */
export function listSelectableCatalogProviders(): ProviderCatalogEntry[] {
  return UNIVERSAL_PROVIDER_CATALOG
    .filter((entry) => entry.runtimeSupported && Boolean(entry.baseUrl))
    .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
}

/** Human-readable probe failure used by the deterministic red path. */
export function describeProviderProbeFailure(probe: ProbeObservationResult): string {
  const status = probe.statusCode
    ? `HTTP ${probe.statusCode}${probe.statusText ? ` ${probe.statusText}` : ''}`
    : 'no HTTP response';
  const detail = probe.error ? `: ${probe.error}` : '';
  return `${probe.observation} (${status})${detail}`;
}

async function promptCatalogProviderSelection(writer: CliWriter): Promise<ProviderCatalogEntry | null> {
  const entries = listSelectableCatalogProviders();
  if (entries.length === 0) {
    writer.line(TerminalTheme.colors.error('No catalog providers with a known endpoint are available.'));
    return null;
  }

  const lines = [
    paintCliBadge('KNOWN PROVIDERS', 'brand'),
    paintCliDivider(60, 'muted'),
    ...entries.map(
      (entry, index) => ` ${String(index + 1).padStart(2, ' ')}. [${entry.category}] ${entry.name} (${entry.id})`,
    ),
    paintCliDivider(60, 'muted'),
  ];
  writer.line(lines.join('\n'));

  const rl = readline.createInterface({ input, output });
  try {
    const answer = await rl.question(
      TerminalTheme.colors.primary(`Select provider [1-${entries.length}] (or 'q' to cancel): `),
    );
    if (/^\s*q(uit)?\s*$/i.test(answer)) {
      return null;
    }
    const index = Number.parseInt(answer.trim(), 10) - 1;
    if (!Number.isInteger(index) || index < 0 || index >= entries.length) {
      writer.line(TerminalTheme.colors.error('Invalid selection.'));
      return null;
    }
    return entries[index];
  } finally {
    rl.close();
  }
}

async function promptProviderApiKey(writer: CliWriter, target: ProviderAddTarget): Promise<string> {
  const envHint = target.credentialEnv
    ? ` or set ${target.credentialEnv} in your environment`
    : '';
  writer.line(TerminalTheme.colors.dim(`No credential found for "${target.providerId}".`));
  writer.line(TerminalTheme.colors.dim(`Paste the API key${envHint}.`));

  const rl = readline.createInterface({ input, output });
  try {
    const answer = await rl.question(TerminalTheme.colors.accent('API key: '));
    return answer.trim();
  } finally {
    rl.close();
  }
}

export async function handleZavorthProvidersCliCommand(params: {
  args: string[];
  flags: ZavorthCliFlags;
  writer: CliWriter;
  /** Test seam: override the resolver so nudge assertions stay hermetic. */
  resolver?: ZavorthProviderFuzzyResolver;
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

  // 2. zavorth provider add [<id>] [--base-url <url>] [--key <key>] [--model <model>] [--diff-form]
  if (subCommand === 'add') {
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

    const interactive = Boolean(process.stdout.isTTY) && !flags.headless && !flags.json;
    let providerId = (args[1] || '').trim().toLowerCase();

    if (!providerId) {
      if (!interactive) {
        writer.line(TerminalTheme.colors.error('Error: provider ID is required. Example: zavorth provider add groq'));
        return { ok: false, handled: true, output: [], error: 'Missing provider ID' };
      }
      const selected = await promptCatalogProviderSelection(writer);
      if (!selected) {
        writer.line(TerminalTheme.colors.warning('Provider selection cancelled.'));
        return { ok: false, handled: true, output: [], error: 'Provider selection cancelled' };
      }
      providerId = selected.id;
    }

    const resolved = resolveProviderAddTarget({ providerId, baseUrl, model });
    if (!resolved.target) {
      const message = resolved.error ?? 'Unable to resolve provider target';
      writer.line(TerminalTheme.colors.error(`Error: ${message}`));
      return { ok: false, handled: true, output: [message], error: message };
    }
    const target = resolved.target;

    // Typo nudge: catch near-miss ids before anything is registered.
    const typoSuggestion = describeProviderTypoNudge(
      target.providerId,
      params.resolver ?? new ZavorthProviderFuzzyResolver(() => providerCatalogRegistry.getAll()),
    );
    if (typoSuggestion) {
      if (interactive) {
        const rl = readline.createInterface({ input, output });
        try {
          const answer = await rl.question(
            `${TerminalTheme.colors.warning(typoSuggestion)}\nRegister '${target.providerId}' anyway? [y/N] `,
          );
          if (!/^\s*y(es)?\s*$/i.test(answer)) {
            writer.line(TerminalTheme.colors.warning(`Aborted before registration: ${typoSuggestion}`));
            return { ok: false, handled: true, output: [typoSuggestion], error: `Provider add aborted for '${target.providerId}'` };
          }
        } finally {
          rl.close();
        }
      } else {
        // Non-TTY: never block — log the suggestion and complete the registration.
        writer.line(TerminalTheme.colors.warning(typoSuggestion));
      }
    }

    // Credential precedence: explicit flag, catalog env var, interactive prompt.
    let apiKeyValue = apiKey.trim();
    const envCredential = target.credentialEnv
      ? String(process.env[target.credentialEnv] || '').trim()
      : '';
    if (!apiKeyValue && envCredential) {
      apiKeyValue = envCredential;
    }

    const needsCredential = Boolean(target.catalogEntry && target.catalogEntry.category !== 'local');
    if (!apiKeyValue && needsCredential && interactive) {
      apiKeyValue = await promptProviderApiKey(writer, target);
    }
    if (!apiKeyValue && needsCredential) {
      const hint = target.credentialEnv ? `Set ${target.credentialEnv} or pass --key <key>.` : 'Pass --key <key>.';
      const message = `No credential found for "${target.providerId}". ${hint}`;
      writer.line(TerminalTheme.colors.error(`Error: ${message}`));
      return { ok: false, handled: true, output: [message], error: message };
    }

    writer.line(TerminalTheme.colors.dim(`Probing provider "${target.providerId}" at ${target.baseUrl}...`));

    const result = await interviewService.startInterview({
      providerId: target.providerId,
      baseUrl: target.baseUrl,
      apiKey: apiKeyValue || null,
      defaultModel: target.defaultModel,
      forceInterview,
    });

    if (result.isHappyPath) {
      const successText = terminalRenderer.renderSuccess(
        target.providerId,
        `Provider "${target.providerId}" is fully OpenAI-compatible and was registered automatically.`,
        { discoveredModels: result.probeResult.discoveredModels },
      );
      writer.line(successText);
      return { ok: true, handled: true, output: [successText], error: null };
    }

    if (forceInterview) {
      writer.line(terminalRenderer.renderQuestion(result.session, result.session.lastQuestion!));

      if (interactive) {
        await runInteractiveCliInterview(interviewService, terminalRenderer, result.session, writer);
      }

      return { ok: true, handled: true, output: [], error: null };
    }

    // Deterministic red: no registration, no questionnaire — the exact
    // observation is the output and the session stays resumable.
    const failure = describeProviderProbeFailure(result.probeResult);
    const failureText = TerminalTheme.colors.error(
      `Provider "${target.providerId}" was NOT registered. ${failure}`,
    );
    writer.line(failureText);
    writer.line(TerminalTheme.colors.dim(
      `Fix the endpoint/credential and retry, or diagnose with: zavorth providers doctor ${target.providerId} --resume ${result.session.resumeToken}`,
    ));
    return { ok: false, handled: true, output: [failure], error: failure };
  }

  // 3. zavorth provider author <id> --base-url <url> --api-key-env <ENV> --docs-file <path> [--model <model>] [--max-iterations <n>]
  if (subCommand === 'author') {
    const providerId = (args[1] || '').trim().toLowerCase();
    if (!providerId) {
      writer.line(TerminalTheme.colors.error('Error: provider ID is required. Example: zavorth provider author my-api --base-url https://api.example.com --api-key-env MY_API_KEY --docs-file docs.md'));
      return { ok: false, handled: true, output: [], error: 'Missing provider ID' };
    }

    let authorBaseUrl = '';
    let authorApiKeyEnv = '';
    let authorDocsFile = '';
    let authorDocsInline = '';
    let authorModel = '';
    let authorMaxIterations = 0;

    for (let i = 2; i < args.length; i++) {
      const arg = args[i];
      if (arg === '--base-url' && args[i + 1]) {
        authorBaseUrl = args[i + 1];
        i++;
      } else if (arg === '--api-key-env' && args[i + 1]) {
        authorApiKeyEnv = args[i + 1];
        i++;
      } else if (arg === '--docs-file' && args[i + 1]) {
        authorDocsFile = args[i + 1];
        i++;
      } else if (arg === '--docs' && args[i + 1]) {
        authorDocsInline = args[i + 1];
        i++;
      } else if (arg === '--model' && args[i + 1]) {
        authorModel = args[i + 1];
        i++;
      } else if (arg === '--max-iterations' && args[i + 1]) {
        authorMaxIterations = Number(args[i + 1]);
        i++;
      }
    }

    const authorDocs = authorDocsInline
      ? authorDocsInline
      : authorDocsFile
        ? fs.readFileSync(authorDocsFile, 'utf8')
        : '';
    if (!authorBaseUrl || !authorDocs) {
      writer.line(TerminalTheme.colors.error('Error: --base-url and (--docs or --docs-file) are required.'));
      return { ok: false, handled: true, output: [], error: 'Missing authoring inputs' };
    }

    writer.line(TerminalTheme.colors.dim(`Authoring provider "${providerId}" with the agent...`));

    const authoringRuntime = new LlmRuntimeService();
    const authoringService = new ProviderAuthoringService({
      llmChat: async (messages) => {
        const result = await authoringRuntime.chatDetailed(messages, undefined, { allowFallback: false });
        return result.response.content ?? '';
      },
    });

    const outcome = await authoringService.authorProvider({
      providerId,
      baseUrl: authorBaseUrl,
      ...(authorApiKeyEnv ? { apiKeyEnv: authorApiKeyEnv } : {}),
      defaultModel: authorModel || 'default',
      ...(authorDocs ? { docs: authorDocs } : {}),
      ...(authorMaxIterations > 0 ? { maxIterations: authorMaxIterations } : {}),
    });

    if (flags.json) {
      writer.line(JSON.stringify(outcome, null, 2));
      return { ok: outcome.registered, handled: true, output: [], error: outcome.registered ? null : outcome.message };
    }

    if (outcome.registered) {
      const successText = TerminalTheme.colors.success(
        `Provider "${providerId}" authored, harness-verified and registered (${outcome.harnessReport?.passedCount ?? 0} checks passed, ${outcome.message}). Plugin dir: ${outcome.pluginDir}`,
      );
      writer.line(successText);
      return { ok: true, handled: true, output: [successText], error: null };
    }

    const failureText = TerminalTheme.colors.error(`Provider "${providerId}" was NOT registered. ${outcome.message}`);
    writer.line(failureText);
    return { ok: false, handled: true, output: [failureText], error: outcome.message };
  }

  // 4. zavorth providers doctor <id> [--resume <token>]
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
  initialSession: import('../../../domain/providers/infrastructure/interview/ProbeObservationContract.js').ProviderInterviewSession,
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
