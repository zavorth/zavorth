import { Context } from 'grammy';
import { config } from '@zavorth/config/index.js';
import { ZavorthControlService } from '@zavorth/services/ZavorthControlService.js';
import { RemoteModeManager } from '@zavorth/services/RemoteModeManager.js';
import type { RemoteModeCommand, RemoteModeResult } from '@zavorth/services/RemoteModeManager.js';
import { RuntimeAccessManifestService } from '@zavorth/runtime/access/RuntimeAccessManifestService.js';
import { RuntimeBootstrapService } from '@zavorth/runtime/access/RuntimeBootstrapService.js';
import { collapseWhitespace } from '../../../../../../i18n/caseInsensitiveReplace.js';
import {
  RuntimeOfficialRemoteAccessService,
  type RuntimeOfficialRemoteAccessReport,
  type RuntimeOfficialRemoteRolloutCandidateId,
} from '@zavorth/runtime/access/RuntimeOfficialRemoteAccessService.js';
import { SidecarStatusService } from '@zavorth/services/SidecarStatusService.js';
import { replyWithTelegramSurfaceResponse } from '../../../../../../gateways/channels/telegram/TelegramSurfaceResponseSender.js';

import { AutoRepairService } from '@zavorth/services/AutoRepairService.js';
import { SupervisedRuntimeService } from '@zavorth/services/SupervisedRuntimeService.js';
import { WslControlResult, WslControlService } from '@zavorth/services/WslControlService.js';
import {
  buildRuntimeSurfaceResponse,
  mapBooleanReceiptStatus,
} from '../../../../../../infrastructure/channels/surface-bridge/ChannelSurfaceResponseBuilders.js';
import type { SurfaceReceiptStatus } from '@zavorth/contracts/surface/SurfaceResponseContract.js';
import { asErrorLike } from '../../../../../../utils/errorLike.js';
import { EphemeralWebAccessTokenService } from '../../../../../../security/EphemeralWebAccessTokenService.js';
import { OperatorPresenceService } from '../../../../../../services/presence/OperatorPresenceService.js';

export type TelegramOpsRuntimeMaintenanceCommand = {
  action: 'changes' | 'reload' | 'autorepair';
  force: boolean;
  dryRun: boolean;
  improve: boolean;
};

export type TelegramOpsRuntimeCommandServiceDeps = {
  zavorthControlService: ZavorthControlService;
  remoteModeManager: RemoteModeManager;
  wslControl: WslControlService;
  supervisedRuntimeService: SupervisedRuntimeService;
  autoRepairService: AutoRepairService;
  runtimeAccessManifestService?: RuntimeAccessManifestService;
  runtimeBootstrapService?: RuntimeBootstrapService;
  runtimeOfficialRemoteAccessService?: Pick<RuntimeOfficialRemoteAccessService, 'inspect' | 'runAction'>;
};

export class TelegramOpsRuntimeCommandService {
  private readonly sidecarStatus = new SidecarStatusService();
  private readonly runtimeAccessManifestService: RuntimeAccessManifestService;
  private readonly runtimeBootstrapService: RuntimeBootstrapService;
  private readonly runtimeOfficialRemoteAccessService: Pick<RuntimeOfficialRemoteAccessService, 'inspect' | 'runAction'>;

  constructor(private readonly deps: TelegramOpsRuntimeCommandServiceDeps) {
    this.runtimeAccessManifestService =
      deps.runtimeAccessManifestService || new RuntimeAccessManifestService();
    this.runtimeBootstrapService =
      deps.runtimeBootstrapService || new RuntimeBootstrapService();
    this.runtimeOfficialRemoteAccessService =
      deps.runtimeOfficialRemoteAccessService || new RuntimeOfficialRemoteAccessService();
  }

  /**
   * Slash-only (agent-first). Free-text NLU phrases are not supported.
   * Examples: /remote on|off|status
   */
  public parseRemoteModeCommand(rawText: string): RemoteModeCommand | null {
    const normalized = collapseWhitespace(rawText
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, ''));

    if (!normalized.startsWith('/')) {
      return null;
    }

    const parts = normalized.split(' ').filter(Boolean);
    if ((parts.length === 1 && parts[0] === '/remote') || (parts.length === 2 && parts[0] === '/remote' && ['status', 'check'].includes(parts[1]))) {
      return 'status';
    }
    if (parts.length === 2 && parts[0] === '/remote' && ['on', 'activate'].includes(parts[1])) {
      return 'activate';
    }
    if (parts.length === 2 && parts[0] === '/remote' && ['off', 'deactivate', 'restore'].includes(parts[1])) {
      return 'restore';
    }

    return null;
  }

  /**
   * Slash-only maintenance. Free-text NLU phrases are not supported.
   * Examples: /changes, /reload [force], /autorepair [dryrun|improve|force]
   */
  public parseRuntimeMaintenanceCommand(
    rawText: string,
  ): TelegramOpsRuntimeMaintenanceCommand | null {
    const normalized = collapseWhitespace(String(rawText || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, ''));

    if (!normalized.startsWith('/')) {
      return null;
    }

    const parts = normalized.split(' ').filter(Boolean);
    if (parts[0] === '/changes') {
      return { action: 'changes', force: false, dryRun: false, improve: false };
    }

    if (['/reload', '/selfupdate', '/self-update'].includes(parts[0])) {
      return {
        action: 'reload',
        force: parts.includes('force'),
        dryRun: false,
        improve: false,
      };
    }

    if (['/autorepair', '/selfrepair', '/self-repair'].includes(parts[0])) {
      return {
        action: 'autorepair',
        force: parts.includes('force'),
        dryRun: parts.includes('dryrun') || parts.includes('dry-run'),
        improve: parts.includes('improve'),
      };
    }

    return null;
  }

  public async handleChanges(ctx: Context): Promise<void> {
    const summary = this.deps.supervisedRuntimeService.summarizeRecentChanges();
    await this.replyRuntimeSurface(ctx, {
      id: 'telegram-runtime-changes',
      title: 'Zavorth Changes',
      summary: firstSurfaceLine(summary) || 'Summary of recent changes.',
      text: summary,
      status: 'done',
      metadata: {
        source: 'telegram',
      },
    });
  }

  public async handleAccess(ctx: Context, args: string): Promise<void> {
    const manifest = await this.runtimeAccessManifestService.buildManifest();
    const [mode = '', remoteAction = '', providerRaw = ''] = String(args || '')
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    if (mode === 'local') {
      await ctx.reply(
        [
          'Zavorth local Access',
          '',
          `Status: ${manifest.local.ready ? 'ready' : 'pending'}.`,
          `App: ${manifest.local.appUrl}`,
          `Legacy zavorthControl: ${manifest.local.zavorthControlUrl}`,
          `Web API: ${manifest.local.apiBaseUrl}`,
          '',
          ...manifest.guides.local.slice(0, 4).map((line) => `- ${line}`),
        ].join('\n'),
      );
      return;
    }

    if (mode === 'remote' || mode === 'remote') {
      const normalizedRemoteAction = this.normalizeOfficialRemoteAction(remoteAction);
      const provider = this.normalizeOfficialRemoteProvider(providerRaw);
      const report = normalizedRemoteAction
        ? await this.runtimeOfficialRemoteAccessService.runAction(normalizedRemoteAction, {
            provider,
            autoTrustLocal: true,
          })
        : await this.runtimeOfficialRemoteAccessService.inspect();
      await ctx.reply(this.formatOfficialRemoteAccessReply(report, normalizedRemoteAction, manifest));
      return;
    }

    await ctx.reply(
      [
        'Zavorth Access Manifest',
        '',
        manifest.summary,
        '',
        `local: ${manifest.local.appUrl} (${manifest.local.ready ? 'ready' : 'pending'})`,
        `Remote: ${manifest.remote.appUrl || 'not configured'} (${manifest.remote.ready ? 'ready' : 'pending'})`,
        `Host authorized: ${manifest.auth.authorizedHost === false ? 'no' : 'yes'}`,
        '',
        `Install: ${manifest.commands.install}`,
        `Bootstrap: ${manifest.commands.bootstrap}`,
        `Access: ${manifest.commands.access}`,
        `Manifest: ${manifest.commands.manifest}`,
        `Trust: ${manifest.commands.trust}`,
      ].join('\n'),
    );
  }

  private normalizeOfficialRemoteAction(value: string): 'apply' | 'verify' | 'rollback' | null {
    const normalized = String(value || '').trim().toLowerCase();
    if (normalized === 'apply') {
      return 'apply';
    }
    if (normalized === 'verify') {
      return 'verify';
    }
    if (normalized === 'rollback' || normalized === 'reset') {
      return 'rollback';
    }
    return null;
  }

  private normalizeOfficialRemoteProvider(value: string): RuntimeOfficialRemoteRolloutCandidateId | null {
    const normalized = String(value || '').trim().toLowerCase();
    if (normalized === 'local-cloudflare' || normalized === 'oracle-cloudflare') {
      return normalized;
    }
    return null;
  }

  private formatOfficialRemoteAccessReply(
    report: RuntimeOfficialRemoteAccessReport,
    action: 'apply' | 'verify' | 'rollback' | null,
    manifest: Awaited<ReturnType<RuntimeAccessManifestService['buildManifest']>>,
  ): string {
    const activeCandidate = report.rollout.activeId
      ? report.rollout.candidates.find((candidate) => candidate.id === report.rollout.activeId) || null
      : null;
    const recommendedCandidate = report.actions.recommendedProvider
      ? report.rollout.candidates.find((candidate) => candidate.id === report.actions.recommendedProvider) || null
      : null;
    const remoteIssues = report.remote.issues.slice(0, 3);
    const nextSteps = report.nextSteps.slice(0, 3);
    const actionLabels = {
      apply: 'Wizard oficial aplicado.',
      verify: 'Official wizard verified.',
      rollback: 'Wizard oficial limpo.',
    } as const;

    return [
      'Zavorth Official Remote Access',
      '',
      action ? actionLabels[action] : report.summary,
      action ? report.summary : null,
      '',
      `Status: ${report.remote.ready ? 'ready' : 'pending'}.`,
      `Public URL: ${report.remote.baseUrl || 'not configured'}`,
      `Remote app: ${report.remote.appUrl || 'not configured'}`,
      `Active route: ${activeCandidate ? `${activeCandidate.label} (${activeCandidate.id})` : 'none applied'}`,
      `Recommended route: ${recommendedCandidate ? `${recommendedCandidate.label} (${recommendedCandidate.id})` : 'direct official route'}`,
      `Suggested next action: ${report.actions.recommendedAction || 'none'}`,
      '',
      ...(remoteIssues.length > 0
        ? [
            'Main pending items:',
            ...remoteIssues.map((issue) => `- ${issue}`),
            '',
          ]
        : []),
      ...(nextSteps.length > 0
        ? [
            'Next steps:',
            ...nextSteps.map((step) => `- ${step}`),
            '',
          ]
        : []),
      'Useful commands:',
      `- start: ${manifest.commands.start}`,
      `- check access: ${manifest.commands.access}`,
      `- remote rollout: ${manifest.commands.remote}`,
      `- manifest: ${manifest.commands.manifest}`,
      `- authorize host: ${manifest.commands.trust}`,
      '',
      'Actions on Telegram:',
      '- /access remote',
      '- /access remote apply [local-cloudflare|oracle-cloudflare]',
      '- /access remote verify [local-cloudflare|oracle-cloudflare]',
      '- /access remote rollback',
    ].filter(Boolean).join('\n');
  }

  public async handleBootstrap(ctx: Context): Promise<void> {
    const report = await this.runtimeBootstrapService.inspectLive();
    const nextActions = report.actions.slice(0, 5);

    await ctx.reply(
      [
        'Zavorth Operational Bootstrap',
        '',
        report.summary,
        '',
        `.env: ${report.env.envFilePresent ? 'ok' : 'missing'} | provider=${report.env.llmProvider} | credential=${report.env.llmCredentialReady ? 'ok' : 'pending'}`,
        `Dependencies: ${report.dependencies.installRequired ? 'npm install pending' : 'ok'} | build=${report.dependencies.buildRequired ? 'pending' : 'ok'}`,
        `local: ${report.supervisedRuntime.accessReadiness.local.ready ? 'ready' : 'pending'} | remote: ${report.supervisedRuntime.accessReadiness.remote.ready ? 'ready' : 'pending'}`,
        '',
        ...(nextActions.length > 0
          ? [
              'Recommended steps:',
              ...nextActions.map((action) => `- ${action.title}: ${action.command}`),
            ]
          : ['No pending steps. Bootstrap is complete.']),
      ].join('\n'),
    );
  }

  public async handleSelfUpdate(ctx: Context, args: string): Promise<void> {
    const normalized = String(args || '').trim().toLowerCase();

    if (normalized === 'status' || normalized === 'summary' || normalized === 'changes') {
      await this.handleChanges(ctx);
      return;
    }

    if (normalized === 'help') {
      await ctx.reply(
        'Use /reload to restart Zavorth when needed, /autorepair for it to self-adjust, and /changes to see the changes summary.',
      );
      return;
    }

    const force = ['force', 'reload'].includes(normalized);
    const userId = ctx.from?.id?.toString() || 'unknown';
    const chatId = ctx.chat?.id?.toString() || '';
    const result = await this.deps.supervisedRuntimeService.requestReload({
      reason: force ? 'Forced supervised reload via Telegram.'
        : 'Supervised reload requested via Telegram.',
      requestedBy: userId,
      notifyChatId: chatId,
      forceRestart: force,
    });

    await this.replyRuntimeSurface(ctx, {
      id: `telegram-runtime-reload-${result.requestId || 'request'}`,
      title: result.accepted ? 'Supervised reload accepted' : 'Supervised reload not applied',
      summary: result.summary,
      text: result.summary,
      status: result.accepted ? 'done' : 'blocked',
      reason: result.summary,
      metadata: {
        requestId: result.requestId || null,
        force,
      },
    });
  }

  public async handleAutoRepair(ctx: Context, args: string): Promise<void> {
    const normalized = String(args || '').trim().toLowerCase();

    if (normalized === 'status' || normalized === 'summary' || normalized === 'last') {
      const summary = this.deps.autoRepairService.summarizeLastRun();
      await this.replyRuntimeSurface(ctx, {
        id: 'telegram-autorepair-status',
        title: 'Zavorth Autorepair',
        summary: firstSurfaceLine(summary) || 'Latest autorepair status.',
        text: summary,
        status: 'done',
      });
      return;
    }

    if (normalized === 'help') {
      await ctx.reply(
        'Use /autorepair for the full automatic cycle, /autorepair status to see the latest report, /reload to restart manually, and /changes to see the changes.',
      );
      return;
    }

    const dryRun = ['dryrun', 'dry-run', 'plan'].includes(normalized);
    const improve = normalized === 'improve';
    const force = ['force', 'now', 'repair'].includes(normalized) || improve;
    const userId = ctx.from?.id?.toString() || 'unknown';
    const chatId = ctx.chat?.id?.toString() || '';

    await ctx.reply(
      dryRun ? 'Preparing a safe autorepair plan now.'
        : improve ? 'Starting autorepair with focus on safe and validated improvement.'
          : 'Starting full Zavorth autorepair now.',
    );

    const result = await this.deps.autoRepairService.run({
      reason: improve ? 'Safe Zavorth improvement requested via Telegram.'
        : dryRun ? 'Autorepair planning requested via Telegram.'
          : 'Autorepair requested via Telegram.',
      requestedBy: userId,
      notifyChatId: chatId,
      dryRun,
      force,
      goal: improve ? 'improve' : force ? 'repair' : 'auto',
    });

    await this.replyRuntimeSurface(ctx, {
      id: `telegram-autorepair-${result.status || 'run'}`,
      title: 'self-repair completed',
      summary: result.summary,
      text: result.summary,
      status: mapBooleanReceiptStatus(result.success),
      reason: result.summary,
      metadata: {
        dryRun,
        force,
        goal: improve ? 'improve' : force ? 'repair' : 'auto',
        status: result.status,
      },
    });
  }

  public async handleRemoteMode(ctx: Context, mode: RemoteModeCommand): Promise<void> {
    try {
      const result =
        mode === 'activate'
          ? await this.deps.remoteModeManager.activate()
          : mode === 'restore'
            ? await this.deps.remoteModeManager.restore()
            : await this.deps.remoteModeManager.status();

      await ctx.reply(this.formatRemoteModeReply(result, mode));
    } catch (error: unknown) {
      const err = asErrorLike(error);
      await ctx.reply(`I could not adjust remote mode right now.\n\nReason: ${error instanceof Error ? err.message : String(error)}`);
    }
  }

  public formatRemoteModeReply(result: RemoteModeResult, mode: string): string {
    const lines: string[] = [];

    if (mode === 'activate') {
      lines.push('Remote mode activated.', 'Now the notebook is more prepared for Zavorth to operate remotely.');
    } else if (mode === 'restore') {
      lines.push('Remote mode deactivated.', 'Main notebook settings have been restored.');
    } else {
      lines.push(result.active ? 'Remote mode is active.' : 'Remote mode is inactive.');
    }

    if (result.message) {
      lines.push(result.message);
    }

    if (result.appliedAt) {
      lines.push(`Last change: ${result.appliedAt}`);
    }

    if (result.warnings?.length) {
      lines.push(`Warnings: ${result.warnings.join(' | ')}`);
    }

    return lines.join('\n');
  }

  public async handleZavorthControl(ctx: Context): Promise<void> {
    try {
      await this.deps.zavorthControlService.start();
      const url = this.deps.zavorthControlService.getUrl();
      const publicUrl = this.deps.zavorthControlService.getPublicBaseUrl();
      const targetBase = publicUrl || url;

      const operatorId = ctx.from?.id ? String(ctx.from.id) : 'telegram-operator';
      const operatorName = ctx.from?.first_name
        ? [ctx.from.first_name, ctx.from.last_name].filter(Boolean).join(' ')
        : 'Telegram Operator';

      OperatorPresenceService.getInstance().recordOperatorPresence({
        id: operatorId,
        name: operatorName,
        surface: 'telegram',
        sessionId: ctx.chat?.id ? String(ctx.chat.id) : undefined,
      });

      const tokenRecord = EphemeralWebAccessTokenService.getInstance().createToken({
        userId: operatorId,
        surface: 'telegram',
        ttlSeconds: 300,
        scope: 'dashboard_mini_app',
      });

      const dashboardUrl = `${targetBase}/zavorthControl?auth_token=${tokenRecord.token}`;

      const lines = [
        '**Zavorth Dashboard Online**',
        '',
        'Web gateway on the host machine:',
        `${url}/zavorthControl`,
      ];

      if (publicUrl) {
        lines.push('', 'Public URL configured:', publicUrl);
      }

      const sidecars = this.sidecarStatus.readSummary();
      if (sidecars.AIGateway.running || sidecars.AIGateway.ready) {
        lines.push('', 'Gateway AIGateway:', sidecars.AIGateway.baseUrl || config.AIGatewayBaseUrl);
      }

      if (sidecars.ZavorthTerminal.running || sidecars.ZavorthTerminal.ready) {
        lines.push(
          '',
          'Remote ZavorthBridge for mobile:',
          sidecars.ZavorthTerminal.localUrl ||
            sidecars.ZavorthTerminal.baseUrl ||
            config.ZavorthTerminalBaseUrl,
        );
      }

      const isHttps = dashboardUrl.startsWith('https://');
      const inlineKeyboard = [
        [
          isHttps
            ? { text: '📱 Open Dashboard (Mini App)', web_app: { url: dashboardUrl } }
            : { text: '🌐 Open Dashboard (Web)', url: dashboardUrl },
        ],
      ];

      await ctx.reply(lines.join('\n'), {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: inlineKeyboard,
        },
      });
    } catch (error: unknown) {
      const err = asErrorLike(error);
      await ctx.reply(`Failed to start ZavorthControl: ${error instanceof Error ? err.message : String(error)}`);
    }
  }

  public async handleWslCommand(ctx: Context, args: string): Promise<void> {
    try {
      const trimmedArgs = String(args || '').trim();
      const [rawAction = '', ...rest] = trimmedArgs.split(/\s+/).filter(Boolean);
      const action = rawAction.toLowerCase();
      const requestedDistro = rest.join(' ').trim() || undefined;

      if (action === 'on' || action === 'start') {
        await ctx.reply(requestedDistro ? `Starting WSL on distro ${requestedDistro}...` : 'Starting WSL...');
        const result = await this.deps.wslControl.start(requestedDistro);
        await this.replyWslSurface(ctx, result);
        return;
      }

      if (action === 'off' || action === 'shutdown' || action === 'stop') {
        await ctx.reply('Shutting down WSL and freeing RAM...');
        const result = await this.deps.wslControl.shutdown();
        await this.replyWslSurface(ctx, result);
        return;
      }

      const result = await this.deps.wslControl.status();
      await this.replyWslSurface(ctx, result);
    } catch (error: unknown) {
      const err = asErrorLike(error);
      await ctx.reply(`Error accessing WSL: ${error instanceof Error ? err.message : String(error)}`);
    }
  }

  public formatWslReply(result: WslControlResult): string {
    const lines = [result.message];
    const distros = Array.isArray(result.distros) ? result.distros : [];
    const warnings = Array.isArray(result.warnings) ? result.warnings : [];

    if (distros.length > 0) {
      lines.push('', 'Distros:');
      for (const distro of distros) {
        const marker = distro.isDefault ? ' (default)' : '';
        const stateEmoji = distro.state.toLowerCase() === 'running' ? 'RUN' : 'STOP';
        lines.push(`${stateEmoji} ${distro.name}${marker} - WSL${distro.version} - ${distro.state}`);
      }
    }

    if (warnings.length > 0) {
      lines.push('', `Warnings: ${warnings.join(' | ')}`);
    }

    lines.push('', 'Use /wsl on to start or /wsl off to stop.');
    return lines.join('\n');
  }

  private async replyWslSurface(ctx: Context, result: WslControlResult): Promise<void> {
    await this.replyRuntimeSurface(ctx, {
      id: `telegram-wsl-${result.action || 'status'}`,
      title: 'WSL',
      summary: result.message,
      text: this.formatWslReply(result),
      status: result.ok ? 'done' : 'failed',
      reason: result.message,
      metadata: {
        action: result.action,
        distroCount: Array.isArray(result.distros) ? result.distros.length : 0,
        warningCount: Array.isArray(result.warnings) ? result.warnings.length : 0,
      },
    });
  }

  private async replyRuntimeSurface(
    ctx: Context,
    input: {
      id: string;
      title: string;
      summary: string;
      text: string;
      status: SurfaceReceiptStatus;
      reason?: string | null;
      metadata?: Record<string, unknown>;
    },
  ): Promise<void> {
    await replyWithTelegramSurfaceResponse(
      ctx,
      buildRuntimeSurfaceResponse({
        ...input,
        policyProfile: 'telegram-runtime-maintenance',
      }),
    );
  }
}

function firstSurfaceLine(value: string): string {
  return String(value || '').split(/\r?\n/).map((line) => line.trim()).find(Boolean) || '';
}
