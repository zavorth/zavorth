import {
  applyZavorthSetupStudioEnvPlan,
  resolveSetupStudioProvider,
} from '../ZavorthSetupStudioService.js';
import {
  buildZavorthSetupStudioSnapshot,
  type BuildZavorthSetupStudioSnapshotInput,
} from './ZavorthSetupStudioState.js';
import {
  renderZavorthSetupAppliedSummary,
  renderZavorthSetupStudioFinalReview,
  renderZavorthSetupStudioSnapshot,
} from './ZavorthSetupStudioFlow.js';
import { renderZavorthSetupStudioInk } from './ZavorthSetupStudioInkRenderer.js';
import { setupStudioCopy } from './ZavorthSetupStudioCopy.js';
import { setEnvEntry } from '@zavorth/config/processEnvironment.js';
import {
  renderZavorthProviderLiveValidationResult,
  validateZavorthProviderLive,
  writeZavorthProviderLiveValidationProof,
} from '../ZavorthProviderLiveValidationService.js';
import { ZavorthSetupStudioProgressStore } from './ZavorthSetupStudioProgressStore.js';
import {
  renderZavorthChannelLiveValidationResult,
  resolveChannelTokenEnvKey,
  validateZavorthChannelLive,
} from './ZavorthChannelLiveValidationService.js';
import { POPULAR_SETUP_STUDIO_CHANNEL_IDS } from './ZavorthSetupStudioWizardContract.js';
import type { ZavorthSetupStudioSnapshot } from './ZavorthSetupStudioSchema.js';
import { ZavorthFirstBootDetectionService } from '../../../application/services/ZavorthFirstBootDetectionService.js';
import { FirstRunPersonalizationService } from '../../../application/services/FirstRunPersonalizationService.js';
import { ZavorthConversationalSetupService } from '../../../domain/infrastructure/application/ZavorthConversationalSetupService.js';
import { sanitizeOutput, withTimeout } from './ZavorthSetupStudioCommandUtils.js';
import { buildZavorthCliFailureReport } from '../ZavorthCliFailureReport.js';
import {
  readEnvUpdateValue,
  restoreEnvironment,
  snapshotEnvironment,
} from './ZavorthSetupStudioArguments.js';
import { logger } from '../../../logger.js';
import { envString } from '@zavorth/config/runtimeEnv';
import {
  collectArgsAnswers,
  defaultAnswers,
  hasDirectConfiguration,
  mergeAnswersWithProgress,
  parseSetupStudioArgs,
  resolveSetupModeDefaults,
  type SetupModeDefaults,
  type SetupStudioCliAnswers,
} from './ZavorthSetupStudioConfigHandler.js';
import {
  collectInteractiveAnswers,
  renderZavorthSetupCancelledMessage,
  SetupStudioCancelled,
} from './ZavorthSetupStudioFlowHandler.js';

export { SetupStudioCancelled, renderZavorthSetupCancelledMessage, resolveSetupModeDefaults, type SetupModeDefaults };

export type RunZavorthSetupStudioInput = {
  projectRoot: string;
  args?: string[];
  json?: boolean;
  now?: () => Date;
  forceInteractive?: boolean;
};

export type RunZavorthSetupStudioResult = {
  exitCode: number;
  output: string;
  snapshot: ZavorthSetupStudioSnapshot;
  applied: boolean;
  writtenKeys: string[];
};

export async function runZavorthSetupStudioCommand(input: RunZavorthSetupStudioInput): Promise<RunZavorthSetupStudioResult> {
  const parsedSetupArgs = parseSetupStudioArgs(input.args || []);
  const args = parsedSetupArgs.args;
  const setupSection = parsedSetupArgs.section;
  const json = input.json || args.includes('--json');
  const nonInteractive = args.includes('--non-interactive');
  const apply = args.includes('--apply') || (nonInteractive && !args.includes('--dry-run') && !args.includes('--preview'));
  const dryRun = args.includes('--dry-run') || args.includes('--preview') || !apply;
  const wantsTui = args.includes('--tui') || args.includes('--fullscreen');
  const interactive = input.forceInteractive === true || (Boolean(process.stdin?.isTTY && process.stdout?.isTTY) && !json && !nonInteractive && setupSection === 'all' && (wantsTui || !hasDirectConfiguration(args)));

  let answers: SetupStudioCliAnswers;
  try {
    answers = interactive ? await collectInteractiveAnswers(input.projectRoot) : collectArgsAnswers(args, setupSection);
  } catch (error: unknown) {
    if (error instanceof SetupStudioCancelled) {
      const snapshot = buildZavorthSetupStudioSnapshot({
        projectRoot: input.projectRoot,
        ...defaultAnswers(),
        setupSection,
        dryRun,
        now: input.now,
      });
      const output = interactive ? '' : `${renderZavorthSetupCancelledMessage()}\n`;
      return { exitCode: 0, output, snapshot, applied: false, writtenKeys: [] };
    }
    throw error;
  }
  const progressStore = new ZavorthSetupStudioProgressStore(input.projectRoot);
  const answersWithProgress = mergeAnswersWithProgress(answers, progressStore.read(), args);
  const snapshotInput: BuildZavorthSetupStudioSnapshotInput = {
    projectRoot: input.projectRoot,
    mode: answersWithProgress.mode,
    configHandling: answersWithProgress.configHandling || undefined,
    setupSection: answersWithProgress.setupSection,
    providerId: answersWithProgress.providerId,
    modelId: answersWithProgress.modelId,
    providerSecret: answersWithProgress.providerSecret,
    zavorthHome: answersWithProgress.zavorthHome,
    skillsGovernanceMode: answersWithProgress.skillsGovernanceMode,
    wakeDetectorMode: answersWithProgress.wakeDetectorMode,
    wakeCommand: answersWithProgress.wakeCommand,
    wakeArgs: answersWithProgress.wakeArgs,
    telegramBotToken: answersWithProgress.telegramBotToken,
    telegramAllowedUserIds: answersWithProgress.telegramAllowedUserIds,
    discordBotToken: answersWithProgress.discordBotToken,
    slackBotToken: answersWithProgress.slackBotToken,
    emailSmtpUrl: answersWithProgress.emailSmtpUrl,
    searchProvider: answersWithProgress.searchProvider,
    searchSecret: answersWithProgress.searchSecret,
    enableHooks: answersWithProgress.enableHooks,
    memoryMode: answersWithProgress.memoryMode,
    vaultScope: answersWithProgress.vaultScope,
    scanDirs: answersWithProgress.scanDirs,
    dryRun,
    now: input.now,
  };
  const snapshot = buildZavorthSetupStudioSnapshot(snapshotInput);

  if (interactive && !apply) {
    const p = await import('@clack/prompts');
    p.note(renderZavorthSetupStudioFinalReview(snapshot), setupStudioCopy('setupStudio.prompt.review'));
    const confirmed = await p.confirm({
      message: setupStudioCopy('setupStudio.prompt.apply'),
      initialValue: false,
    });
    if (p.isCancel(confirmed) || confirmed !== true) {
      p.cancel(setupStudioCopy('setupStudio.prompt.cancelled'));
      return { exitCode: 0, output: '', snapshot, applied: false, writtenKeys: [] };
    }
    return applySnapshot(snapshot, json);
  }

  if (apply) {
    const res = applySnapshot(snapshot, json);
    if (!dryRun && nonInteractive && !args.includes('--skip-conversational')) {
      try {
        const detectionService = new ZavorthFirstBootDetectionService({ cwd: input.projectRoot });
        const workspaceHint = detectionService.detectWorkspace();

        const personalization = new FirstRunPersonalizationService({ projectRoot: input.projectRoot });

        const convService = new ZavorthConversationalSetupService({ personalization });

        const userName = envString('USERNAME') || envString('USER') || 'Operator';
        const convSnapshot = convService.buildSnapshot({
          agentName: 'Zavorth',
          userName,
          preferredAddress: userName,
          language: 'en',
          primaryUse: workspaceHint.suggestedMission,
          intent: workspaceHint.suggestedMission,
          apply: true,
          confirmLocalProfile: true,
          completeBootstrap: true,
        });

        if (json) {
          try {
            const parsedOutput = JSON.parse(res.output);
            parsedOutput.conversationalSetup = {
              status: convSnapshot.status,
              mission: workspaceHint.suggestedMission,
            };
            res.output = `${JSON.stringify(parsedOutput, null, 2)}\n`;
          } catch (err: unknown) {
            logger.warn('[auto-fix] Empty catch block', err);
          }
        } else {
          res.output += `\nConversational setup completed automatically with workspace mission: "${workspaceHint.suggestedMission}"\n`;
        }
      } catch (e: unknown) {
        if (json) {
          try {
            const parsedOutput = JSON.parse(res.output);
            parsedOutput.conversationalSetupError = e instanceof Error ? e.message : String(e);
            res.output = `${JSON.stringify(parsedOutput, null, 2)}\n`;
          } catch (err: unknown) {
            logger.warn('[auto-fix] Empty catch block', err);
          }
        } else {
          res.output += `\nWarning: Auto conversational setup failed: ${e instanceof Error ? e.message : String(e)}\n`;
        }
      }
    }
    return res;
  }

  if (wantsTui && !json) {
    const inkResult = await renderZavorthSetupStudioInk(snapshot);
    if (inkResult.rendered) {
      writeSetupProgress(input.projectRoot, inkResult.snapshot, inkResult.channelId);
      if (inkResult.action === 'apply') {
        return applySnapshot(inkResult.snapshot, json);
      }
      if (inkResult.action === 'doctor') {
        return runSetupStudioDoctor(input.projectRoot);
      }
      if (inkResult.action === 'skills') {
        return runSetupStudioSkillsVerification(input.projectRoot);
      }
      if (inkResult.action === 'provider-live') {
        return runSetupStudioProviderLive(input.projectRoot, inkResult.snapshot);
      }
      if (inkResult.action === 'channel-live') {
        return runSetupStudioChannelLive(input.projectRoot, inkResult.snapshot, inkResult.channelId || POPULAR_SETUP_STUDIO_CHANNEL_IDS[0]);
      }
      if (inkResult.action === 'hatch') {
        return runSetupStudioHatch(input.projectRoot, inkResult.snapshot);
      }
      if (inkResult.action === 'channel') {
        const channelId = inkResult.channelId || 'cli';
        const output = [`Channel setup selected: ${channelId}`, `Run: zavorth channels ${channelId}`, ''].join('\n');
        return {
          exitCode: 0,
          output,
          snapshot: inkResult.snapshot,
          applied: false,
          writtenKeys: [],
        };
      }
      return {
        exitCode: 0,
        output: inkResult.output,
        snapshot: inkResult.snapshot,
        applied: false,
        writtenKeys: [],
      };
    }
    const fallbackOutput = [inkResult.output.trim(), renderZavorthSetupStudioSnapshot(snapshot)].filter(Boolean).join('\n');
    return {
      exitCode: 0,
      output: `${fallbackOutput}\n`,
      snapshot,
      applied: false,
      writtenKeys: [],
    };
  }

  const output = json ? `${JSON.stringify(redactSnapshotForOutput(snapshot), null, 2)}\n` : `${renderZavorthSetupStudioSnapshot(snapshot)}\n`;
  return {
    exitCode: 0,
    output,
    snapshot,
    applied: false,
    writtenKeys: [],
  };
}

async function runSetupStudioDoctor(projectRoot: string): Promise<RunZavorthSetupStudioResult> {
  const { runZavorthDoctorPremium } = await import('../doctor/ZavorthDoctorPremiumCommand.js');
  const result = runZavorthDoctorPremium({ projectRoot, strict: false });
  const snapshot = buildZavorthSetupStudioSnapshot({ projectRoot, dryRun: true });
  return {
    exitCode: result.exitCode,
    output: result.output,
    snapshot,
    applied: false,
    writtenKeys: [],
  };
}

async function runSetupStudioSkillsVerification(projectRoot: string): Promise<RunZavorthSetupStudioResult> {
  const { runZavorthDoctorPremium } = await import('../doctor/ZavorthDoctorPremiumCommand.js');
  const result = runZavorthDoctorPremium({ projectRoot, strict: false });
  const snapshot = buildZavorthSetupStudioSnapshot({ projectRoot, dryRun: true });
  return {
    exitCode: result.exitCode,
    output: [setupStudioCopy('setupStudio.skillVerification'), '', result.output].join('\n'),
    snapshot,
    applied: false,
    writtenKeys: [],
  };
}

async function runSetupStudioProviderLive(projectRoot: string, snapshot: ZavorthSetupStudioSnapshot): Promise<RunZavorthSetupStudioResult> {
  const validation = await validateZavorthProviderLive({
    projectRoot,
    providerId: snapshot.plan.provider.id,
    modelId: snapshot.plan.provider.modelId,
    providerSecret: readEnvUpdateValue(snapshot, snapshot.plan.provider.secretEnvKey),
    explicitUserConsent: true,
  });
  const proof = writeZavorthProviderLiveValidationProof(projectRoot, validation);
  const output = [renderZavorthProviderLiveValidationResult(validation), proof.written && proof.path ? `Proof: ${proof.path}` : null, ''].filter(Boolean).join('\n');
  return {
    exitCode: validation.status === 'passed' ? 0 : 1,
    output,
    snapshot,
    applied: false,
    writtenKeys: [],
  };
}

async function runSetupStudioChannelLive(projectRoot: string, snapshot: ZavorthSetupStudioSnapshot, channelId: string): Promise<RunZavorthSetupStudioResult> {
  const tokenKey = resolveChannelTokenEnvKey(channelId);
  const result = await validateZavorthChannelLive({
    channelId,
    token: tokenKey ? readEnvUpdateValue(snapshot, tokenKey) : null,
    smtpUrl: channelId === 'email' ? readEnvUpdateValue(snapshot, 'EMAIL_SMTP_URL') : null,
    explicitUserConsent: true,
  });
  return {
    exitCode: result.status === 'passed' || result.status === 'unsupported' ? 0 : 1,
    output: `${renderZavorthChannelLiveValidationResult(result)}\n`,
    snapshot,
    applied: false,
    writtenKeys: [],
  };
}

async function runSetupStudioHatch(projectRoot: string, snapshot?: ZavorthSetupStudioSnapshot): Promise<RunZavorthSetupStudioResult> {
  if (snapshot && snapshot.plan.provider.id !== 'deferred') {
    const live = await runLiveHatchConversation(snapshot);
    if (live) {
      return {
        exitCode: live.ok ? 0 : 1,
        output: live.output,
        snapshot,
        applied: false,
        writtenKeys: [],
      };
    }
  }
  const { runZavorthCliHatch } = await import('../hatch/ZavorthCliHatchCommand.js');
  const result = runZavorthCliHatch({ projectRoot });
  const fallbackSnapshot = snapshot || buildZavorthSetupStudioSnapshot({ projectRoot, dryRun: true });
  return {
    exitCode: result.exitCode,
    output: result.output,
    snapshot: fallbackSnapshot,
    applied: false,
    writtenKeys: [],
  };
}

async function runLiveHatchConversation(snapshot: ZavorthSetupStudioSnapshot): Promise<{ ok: boolean; output: string } | null> {
  const provider = resolveSetupStudioProvider(snapshot.plan.provider.id);
  if (provider.needsSecret && !readEnvUpdateValue(snapshot, provider.secretEnvKeys[0] || null)) {
    return null;
  }
  const envSnapshot = snapshotEnvironment(snapshot);
  try {
    for (const entry of snapshot.plan.envUpdates) {
      setEnvEntry(entry.key, entry.value);
    }
    setEnvEntry('ZAVORTH_DEFAULT_PROVIDER', provider.id);
    const { ProviderFactory } = await import('../../../domain/providers/infrastructure/adapters/ProviderFactory.js');
    ProviderFactory.clearCache();
    const llm = ProviderFactory.create(provider.id);
    const response = await withTimeout(
      () =>
        llm.chat(
          [
            {
              role: 'system',
              content: 'You are Zavorth during setup hatch. Reply briefly, confidently, and do not expose secrets.',
            },
            {
              role: 'user',
              content: 'Introduce yourself in one short paragraph and tell me the next safe step after setup.',
            },
          ],
          [],
          { modelName: snapshot.plan.provider.modelId },
        ),
      25000,
    );
    ProviderFactory.clearCache();
    return {
      ok: true,
      output: [setupStudioCopy('setupStudio.hatch.title'), '', sanitizeOutput(response.content || setupStudioCopy('setupStudio.hatch.empty'), snapshot), ''].join('\n'),
    };
  } catch (error: unknown) {
    logger.warn('[Zavorth Setup Studio Command] cache operation failed', error);
    return {
      ok: false,
      output: renderZavorthSetupStudioFailure(error, snapshot),
    };
  } finally {
    restoreEnvironment(envSnapshot);
    const { ProviderFactory } = await import('../../../domain/providers/infrastructure/adapters/ProviderFactory.js');
    ProviderFactory.clearCache();
  }
}

/**
 * Renders a failed live hatch through the unified failure presentation:
 * the same explanation, in the operator's language, that every other
 * surface shows. The redacted detail line keeps the concrete cause, and
 * `sanitizeOutput` still masks the values this setup flow is about to write
 * (they are not in the environment yet, so the central masking cannot see them).
 */
function renderZavorthSetupStudioFailure(
  error: unknown,
  snapshot: ZavorthSetupStudioSnapshot,
): string {
  const report = buildZavorthCliFailureReport({
    message: error instanceof Error ? error.message : String(error),
    error,
  });
  const detail = report.presentation.rawCapped
    ? sanitizeOutput(report.presentation.rawCapped, snapshot)
    : '';
  return [
    setupStudioCopy('setupStudio.hatch.failed'),
    ...report.lines.map((line) => `  ${line}`),
    ...(detail ? [`  ${detail}`] : []),
    '',
    setupStudioCopy('setupStudio.hatch.noRuntime'),
    '',
  ].join('\n');
}

function redactSnapshotForOutput(snapshot: ZavorthSetupStudioSnapshot): ZavorthSetupStudioSnapshot {
  return {
    ...snapshot,
    plan: {
      ...snapshot.plan,
      envUpdates: snapshot.plan.envUpdates.map((entry) => ({
        ...entry,
        value: entry.redactedValue,
      })),
    },
  };
}

function applySnapshot(snapshot: ZavorthSetupStudioSnapshot, json: boolean): RunZavorthSetupStudioResult {
  const result = applyZavorthSetupStudioEnvPlan(snapshot.plan, {
    resetManagedEnv: snapshot.configHandling === 'reset',
    backupStamp: snapshot.generatedAt,
  });
  writeSetupProgress(snapshot.projectRoot, snapshot, null);
  const outputPayload = {
    contractVersion: 'zavorth-setup-studio-apply/1',
    generatedAt: snapshot.generatedAt,
    setupSection: snapshot.setupSection,
    envFile: result.envFile,
    written: result.written,
    keys: result.keys,
    reset: {
      backupFile: result.backupFile,
      removedKeys: result.removedKeys,
    },
    nextCommands: snapshot.plan.nextCommands,
    safety: snapshot.safety,
  };
  const output = json ? `${JSON.stringify(outputPayload, null, 2)}\n`
    : `${renderZavorthSetupAppliedSummary(
        {
          ...snapshot,
          safety: {
            ...snapshot.safety,
            dryRun: false,
          },
        },
        result,
      )}\n`;
  return {
    exitCode: 0,
    output,
    snapshot,
    applied: result.written,
    writtenKeys: result.keys,
  };
}

function writeSetupProgress(projectRoot: string, snapshot: ZavorthSetupStudioSnapshot, channelId?: string | null): void {
  new ZavorthSetupStudioProgressStore(projectRoot).write({
    providerId: snapshot.plan.provider.id,
    modelId: snapshot.plan.provider.modelId,
    webSearchProvider: snapshot.plan.webSearch.provider,
    hooksEnabled: snapshot.plan.hooks.enabled,
    lastPage: null,
    lastChannelId: channelId || null,
  });
}
