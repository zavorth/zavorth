/**
 * Zavorth Providers CLI Command.
 *
 * Implements:
 * - zavorth providers doctor <id> [--resume <token>]
 * - zavorth provider add <id> --base-url <url> [--key <key>] [--model <model>] [--diff-form]
 * - zavorth provider author <id> --base-url <url> --api-key-env <ENV> --docs-file <path> (agent-authored plugin)
 * - zavorth providers list
 * - zavorth providers secret migrate [--dry-run] (Phase 3: move plaintext keys from zavorth.yml into the vault)
 *
 * Provides interactive diagnostic interview on the terminal with cohesive styling,
 * instant registration on happy path, and seamless resumption across surfaces.
 */

import readline from 'node:readline/promises';
import fs from 'node:fs';
import { stdin as input, stdout as output } from 'node:process';
import type { ZavorthCliFlags, CliWriter, CliExecutionResult } from '../ZavorthCliContract.js';
import { ProviderInterviewService } from '../../../domain/providers/infrastructure/interview/ProviderInterviewService.js';
import { TerminalInterviewRenderer } from '../../../domain/providers/infrastructure/interview/TerminalInterviewRenderer.js';
import { ProviderAuthoringService } from '../../../domain/providers/infrastructure/authoring/ProviderAuthoringService.js';
import { buildProviderAuthoringApprovalCardSpec } from '../../../domain/providers/infrastructure/authoring/ProviderAuthoringApprovalCardSpec.js';
import { ApprovalCardEngine } from '../../../domain/surface/application/approval-card/index.js';
import { createProviderAuthoringApprovalPort } from '../../../shared/infrastructure/providers/ProviderAuthoringApprovalAdapter.js';
import { createProviderAuthoringBudgetPort } from '../../../shared/infrastructure/providers/ProviderAuthoringBudgetAdapter.js';
import { LlmRuntimeService } from '../../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import { loadZavorthYaml } from '../../../config/zavorthYaml.js';
import { ProviderSecretMigrationService } from '../../../domain/providers/infrastructure/migration/ProviderSecretMigrationService.js';
import { getProviderSettings } from '../../../config/sections/providerConfig.js';
import { TerminalTheme } from '../presentation/TerminalTheme.js';
import { paintCliBadge, paintCliDivider } from '../ZavorthCliVisualTheme.js';
import { ZavorthProviderFuzzyResolver } from '../../../domain/providers/catalog/ZavorthProviderFuzzyResolver.js';
import { providerCatalogRegistry } from '../../../domain/providers/catalog/ProviderCatalogRegistry.js';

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

  // 0. zavorth providers secret migrate [--dry-run]
  if (subCommand === 'secret' || subCommand === 'secrets') {
    const secretAction = (args[1] || '').trim().toLowerCase();
    if (secretAction !== 'migrate') {
      writer.line(TerminalTheme.colors.error(`Unknown secret action "${secretAction}". Options: migrate.`));
      return { ok: false, handled: true, output: [], error: 'Unknown secret action' };
    }

    const dryRun = args.includes('--dry-run');
    const migrationService = new ProviderSecretMigrationService();

    try {
      const report = await migrationService.migrate({ dryRun });

      if (flags.json) {
        const jsonStr = JSON.stringify(report, null, 2);
        writer.line(jsonStr);
        return { ok: true, handled: true, output: [jsonStr], error: null };
      }

      const lines: string[] = [];
      lines.push(paintCliBadge(report.dryRun ? 'VAULT MIGRATION (DRY RUN)' : 'VAULT MIGRATION', 'brand'));
      lines.push(paintCliDivider(60, 'muted'));

      if (report.entries.length === 0) {
        lines.push(TerminalTheme.colors.success('No plaintext provider credentials found in zavorth.yml. Nothing to migrate.'));
      } else {
        for (const entry of report.entries) {
          const refLabel = entry.secretRef
            ? `ref ${entry.secretRef}`
            : `ref <${entry.kind === 'apiKey' ? 'secretRef' : 'keyPoolRefs[]'} on apply>`;
          lines.push(
            ` ${TerminalTheme.symbols.dot} ${TerminalTheme.colors.bold(entry.providerId)} [${entry.kind}] ` +
            `••••${entry.keySuffix} → ${refLabel}`,
          );
        }
      }

      if (report.yamlPath) {
        lines.push(TerminalTheme.colors.dim(`File: ${report.yamlPath}`));
      }
      if (report.backupPath) {
        lines.push(TerminalTheme.colors.dim(`Backup: ${report.backupPath}`));
      }
      if (report.dryRun && report.entries.length > 0) {
        lines.push(TerminalTheme.colors.warning('Dry run only — no files or vault entries were written.'));
        lines.push(TerminalTheme.colors.dim('Apply with: zavorth providers secret migrate'));
      }

      lines.push(paintCliDivider(60, 'muted'));
      const out = lines.join('\n');
      writer.line(out);
      return { ok: true, handled: true, output: lines, error: null };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      writer.line(TerminalTheme.colors.error(`Vault migration error: ${msg}`));
      return { ok: false, handled: true, output: [], error: msg };
    }
  }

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
        const hasKey = p.secretRef || (p.keyPoolRefs && p.keyPoolRefs.length > 0) ? 'Key Set' : 'No Key';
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

    // Typo nudge: catch near-miss ids before anything is registered.
    const typoSuggestion = describeProviderTypoNudge(
      providerId,
      params.resolver ?? new ZavorthProviderFuzzyResolver(() => providerCatalogRegistry.getAll()),
    );
    if (typoSuggestion) {
      const interactive = Boolean(process.stdout.isTTY) && !flags.headless && !flags.json;
      if (interactive) {
        const rl = readline.createInterface({ input, output });
        try {
          const answer = await rl.question(
            `${TerminalTheme.colors.warning(typoSuggestion)}\nRegister '${providerId}' anyway? [y/N] `,
          );
          if (!/^\s*y(es)?\s*$/i.test(answer)) {
            writer.line(TerminalTheme.colors.warning(`Aborted before registration: ${typoSuggestion}`));
            return { ok: false, handled: true, output: [typoSuggestion], error: `Provider add aborted for '${providerId}'` };
          }
        } finally {
          rl.close();
        }
      } else {
        // Non-TTY: never block — log the suggestion and complete the registration.
        writer.line(TerminalTheme.colors.warning(typoSuggestion));
      }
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

  // 3. zavorth provider author <id> --base-url <url> --api-key-env <ENV> --docs-file <path> [--model <model>] [--max-iterations <n>]
  //    zavorth provider author approve <id> --approval <id>
  //    zavorth provider author rollback <id>
  if (subCommand === 'author') {
    const authorAction = (args[1] || '').trim().toLowerCase();
    const approvalPort = createProviderAuthoringApprovalPort();

    if (authorAction === 'approve' || authorAction === 'rollback' || authorAction === 'list') {
      const authoringService = new ProviderAuthoringService({ approval: approvalPort });
      if (authorAction === 'list') {
        const candidates = authoringService.listAuthoredCandidates();
        if (candidates.length === 0) {
          writer.line(TerminalTheme.colors.dim('No provider plugin is waiting for a decision.'));
          return { ok: true, handled: true, output: [], error: null };
        }
        const lines = candidates.map((candidate) => {
          const state = candidate.published ? 'published' : 'awaiting decision';
          const rollback = candidate.rollbackAvailable ? ', rollback available' : '';
          const profile = ` sandbox=${candidate.sandboxProfile ?? 'undeclared'}`;
          const capabilities = candidate.permissions.length > 0
            ? ` perms=${candidate.permissions.map((permission) => `${permission.kind}/${permission.scope}`).join(',')}`
            : ' perms=none';
          return ` ${TerminalTheme.symbols.dot} ${candidate.providerId}: ${candidate.baseUrl || 'no base url'} `
            + `[${state}${rollback}]${profile}${capabilities}`;
        });
        writer.line(lines.join('\n'));
        return { ok: true, handled: true, output: lines, error: null };
      }
      const targetProviderId = (args[2] || '').trim().toLowerCase();
      if (!targetProviderId) {
        writer.line(TerminalTheme.colors.error(`Error: provider ID is required. Example: zavorth provider author ${authorAction} my-api`));
        return { ok: false, handled: true, output: [], error: 'Missing provider ID' };
      }
      try {
        if (authorAction === 'rollback') {
          const rolled = await authoringService.rollbackAuthoredProvider({ providerId: targetProviderId });
          writer.line(TerminalTheme.colors.success(rolled.message));
          return { ok: true, handled: true, output: [rolled.message], error: null };
        }
        let approvalId = '';
        for (let i = 3; i < args.length; i++) {
          if (args[i] === '--approval' && args[i + 1]) {
            approvalId = args[i + 1];
            i++;
          }
        }
        if (!approvalId) {
          writer.line(TerminalTheme.colors.error('Error: --approval <id> is required to publish an authored provider.'));
          return { ok: false, handled: true, output: [], error: 'Missing approval id' };
        }
        const activated = await authoringService.activateAuthoredProvider({
          providerId: targetProviderId,
          approvalId,
        });
        writer.line(TerminalTheme.colors.success(activated.message));
        return { ok: true, handled: true, output: [activated.message], error: null };
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        writer.line(TerminalTheme.colors.error(message));
        return { ok: false, handled: true, output: [], error: message };
      }
    }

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
        const tokens = result.response.tokens;
        return {
          source: result.response.content ?? '',
          ...(tokens
            ? {
              usage: {
                ...(result.modelName ? { modelId: result.modelName } : {}),
                inputTokens: tokens.input,
                outputTokens: tokens.output,
                ...(tokens.cacheRead !== undefined ? { cacheReadTokens: tokens.cacheRead } : {}),
                ...(tokens.cacheWrite !== undefined ? { cacheWriteTokens: tokens.cacheWrite } : {}),
              },
            }
            : {}),
        };
      },
      approval: approvalPort,
      budget: createProviderAuthoringBudgetPort({ request: `Author the provider ${providerId}` }),
    });

    const outcome = await authoringService.authorProvider({
      providerId,
      baseUrl: authorBaseUrl,
      ...(authorApiKeyEnv ? { apiKeyEnv: authorApiKeyEnv } : {}),
      defaultModel: authorModel || 'default',
      ...(authorDocs ? { docs: authorDocs } : {}),
      ...(authorMaxIterations > 0 ? { maxIterations: authorMaxIterations } : {}),
      ...(flags.sessionId ? { sessionId: flags.sessionId } : {}),
    });

    if (flags.json) {
      writer.line(JSON.stringify(outcome, null, 2));
      return {
        ok: outcome.outcome !== 'failed',
        handled: true,
        output: [],
        error: outcome.outcome === 'failed' ? outcome.message : null,
      };
    }

    if (outcome.outcome === 'failed') {
      const failureText = TerminalTheme.colors.error(`Provider "${providerId}" was NOT drafted. ${outcome.message}`);
      writer.line(failureText);
      return { ok: false, handled: true, output: [failureText], error: outcome.message };
    }

    const draftText = TerminalTheme.colors.success(
      `Provider "${providerId}" drafted and harness-verified (${outcome.harnessReport?.passedCount ?? 0} checks passed). ` +
      `${outcome.message}`,
    );
    writer.line(draftText);

    if (outcome.approvalId) {
      // The approval card is the platform's own presentation contract: the
      // same card renders on every surface that receives this decision.
      const cardSpec = buildProviderAuthoringApprovalCardSpec({
        providerId,
        reason: `Publish the agent-authored provider "${providerId}".`,
        approvalId: outcome.approvalId,
        harnessPassedCount: outcome.harnessReport?.passedCount ?? null,
        harnessFailedCount: outcome.harnessReport?.failedCount ?? null,
        candidateDir: outcome.candidateDir,
        profile: outcome.profile
          ? {
              sandboxProfile: outcome.profile.sandboxProfile,
              permissions: outcome.profile.permissions.map((permission) => ({
                kind: permission.kind,
                scope: permission.scope,
              })),
            }
          : null,
        channel: 'cli',
      });
      if (cardSpec) {
        const presentation = await new ApprovalCardEngine().render(cardSpec);
        writer.line(presentation.text);
      }
    }
    return { ok: true, handled: true, output: [draftText], error: null };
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
        // Resolve credentials through the runtime boundary so persisted vault
        // references (secretRef) are decrypted, not read as plaintext.
        const resolved = getProviderSettings(providerId);
        const config = loadZavorthYaml();
        const settingsMap = (config.providers?.settings || {}) as Record<string, { baseUrl?: string } | undefined>;
        const settings = settingsMap[providerId] || {};
        const baseUrl = settings.baseUrl || 'http://localhost:11434';
        const apiKey = resolved.apiKey;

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

  writer.line(TerminalTheme.colors.error(`Unknown providers subcommand "${subCommand}". Options: list, add, doctor, secret.`));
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
