import { Context } from 'grammy';
import { AuditLogger } from '../../../../../../monitoring/AuditLogger.js';
import { ExecutionGateway } from '../../../../../../execution/ExecutionGateway.js';
import { OperationalMode } from '../../../../../../security/OperationalMode.js';
import { logger } from '../../../../../../logger.js';
import { safeParseInt } from '../../../../../../ai-gateway/shared/utils/safeParseInt.js';
import { asErrorLike } from '../../../../../../utils/errorLike.js';
import type {
  LegacyModeCommandAdapter,
  ModeCommandOutcome,
} from '../../../../modes/integration/LegacyModeCommandAdapter.js';

const VALID_OPERATIONAL_MODES = Object.values(OperationalMode);

export type TelegramOpsAdministrationServiceDeps = {
  auditLogger: AuditLogger;
  executionGateway: ExecutionGateway;
  /**
   * The mode system command adapter (§14.5). When the host mounts it, /mode
   * routes through ModeSwitchService — no own list, permission, audit or
   * switch logic. Without it the legacy global path remains, explicitly
   * unmounted rather than silently guessed.
   */
  modeCommands?: LegacyModeCommandAdapter;
};

export class TelegramOpsAdministrationService {
  constructor(private readonly deps: TelegramOpsAdministrationServiceDeps) {}

  public async handleAudit(ctx: Context, args: string): Promise<void> {
    try {
      const limit = safeParseInt(args, 10);
      const events = await this.deps.auditLogger.getRecentEvents(Math.min(limit, 30));

      if (events.length === 0) {
        await ctx.reply('No audit events have been recorded yet.');
        return;
      }

      const lines: string[] = [`Latest ${events.length} audit log events:`];
      for (const event of events) {
        const time = event.timestamp.substring(11, 19);
        const emoji =
          event.event_type === 'SECURITY_BLOCK'
            ? 'BLOCK'
            : event.event_type === 'POLICY_EVALUATED'
              ? 'POLICY'
              : event.event_type === 'EXECUTION_COMPLETED'
                ? 'EXEC'
                : 'INFO';

        lines.push(
          `${emoji} [${time}] ${event.event_type} | task=${event.task_id.substring(0, 8)} | ${event.policy_decision}${event.execution_summary ? ' | ' + event.execution_summary.substring(0, 60) : ''}`,
        );
      }

      const modeManager = this.deps.executionGateway.getModeManager();
      lines.push('', `Current operational mode: ${modeManager.getMode()}`);
      await ctx.reply(lines.join('\n'));
    } catch (error: unknown) {
      const err = asErrorLike(error);
      const msg = error instanceof Error ? err.message : String(error);
      await ctx.reply(`I could not read the audit log right now.\n\nReason: ${msg}`);
    }
  }

  public async handleOperationalMode(ctx: Context, args: string): Promise<void> {
    const modeCommands = this.deps.modeCommands;
    if (modeCommands) {
      await this.handleModeThroughModeSystem(modeCommands, ctx, args);
      return;
    }

    const modeManager = this.deps.executionGateway.getModeManager();

    if (!args || args.trim().length === 0) {
      const currentMode = modeManager.getMode();
      const perms = modeManager.getPermissions();
      const permLines = Object.entries(perms)
        .map(([key, val]) => `  ${key}: ${val ? 'yes' : 'no'}`)
        .join('\n');

      await ctx.reply(
        `Current operational mode: ${currentMode}\n\nPermissions:\n${permLines}\n\nTo change it, use /mode <READ_ONLY|WORKSPACE|BUILD|PRIVILEGED>.`,
      );
      return;
    }

    const requestedMode = args.trim().toUpperCase();
    if (!VALID_OPERATIONAL_MODES.includes(requestedMode as OperationalMode)) {
      await ctx.reply(`Invalid mode: ${args}\n\nAvailable modes: ${VALID_OPERATIONAL_MODES.join(', ')}`);
      return;
    }

    const previousMode = modeManager.getMode();
    modeManager.setMode(requestedMode as OperationalMode);

    this.deps.auditLogger
      .logEvent({
        timestamp: new Date().toISOString(),
        event_type: 'MODE_CHANGE',
        task_id: 'system',
        user_id: ctx.from?.id?.toString() || '',
        user_input: `/mode ${requestedMode}`,
        intent: 'mode_change',
        plan_id: null,
        risk_level: requestedMode === OperationalMode.PRIVILEGED ? 2 : 0,
        policy_decision: 'ALLOWED',
        policy_violations: null,
        operational_mode: requestedMode,
        executor: null,
        execution_success: true,
        execution_summary: `Mode changed: ${previousMode} -> ${requestedMode}`,
        metadata: {},
      })
      .catch((err) => { logger.warn("[auto-fix] Empty catch block", err); });

    await ctx.reply(`Operational mode changed.\n\nPrevious: ${previousMode}\nCurrent: ${requestedMode}`);
  }

  /**
   * The mounted path: /mode renders the shared ModeState and routes every
   * switch through the central mode system (modes §12/§14.5). The reply is
   * composed from the structured outcome — the surface owns no mode logic.
   */
  private async handleModeThroughModeSystem(
    modeCommands: LegacyModeCommandAdapter,
    ctx: Context,
    args: string,
  ): Promise<void> {
    const sessionId = ctx.chat?.id !== undefined ? String(ctx.chat.id) : 'telegram-gateway';
    const actor = `user:telegram:${ctx.from?.id?.toString() ?? 'unknown'}`;

    if (!args || args.trim().length === 0) {
      const outcome = modeCommands.state(sessionId);
      const lines: string[] = [`Authority ceiling: ${outcome.authorityLegacyName} (${outcome.authorityTier})`];
      if (outcome.state) {
        lines.push(
          `Session mode: ${outcome.state.currentMode} [${outcome.state.effective?.tier ?? 'none'}]`,
        );
        if (outcome.state.pendingSwitch) {
          lines.push(`Pending switch: ${outcome.state.pendingSwitch.target}`);
        }
      }
      lines.push('', 'Available modes:', ...modeCommands.listModeIds().map((id) => `  ${id}`));
      await ctx.reply(lines.join('\n'));
      return;
    }

    let outcome: ModeCommandOutcome;
    try {
      outcome = await modeCommands.handleCommand({
        sessionId,
        token: args.trim(),
        actor,
      });
    } catch (error) {
      const err = asErrorLike(error);
      await ctx.reply(`Mode request failed.\n\nReason: ${err.message}`);
      return;
    }

    await this.replyModeOutcome(ctx, outcome);
    await this.auditModeOutcome(outcome, actor, args);
  }

  private async replyModeOutcome(ctx: Context, outcome: ModeCommandOutcome): Promise<void> {
    switch (outcome.kind) {
      case 'switch-pending':
        await ctx.reply(
          [
            `Switch to ${outcome.target} requires approval.`,
            `Request ${outcome.requestId} is pending centrally — approve it and the switch applies at the end of the current turn.`,
          ].join('\n'),
        );
        return;
      case 'switch-staged':
        await ctx.reply(`Switch to ${outcome.target} staged — it applies at the end of the current turn.`);
        return;
      case 'authority-lowered':
        await ctx.reply(`Authority ceiling is now ${outcome.to} (was ${outcome.from}).`);
        return;
      case 'authority-pending-approval':
        await ctx.reply(
          [
            `Raising the authority ceiling to ${outcome.to} requires approval.`,
            `Proposal ${outcome.proposalId} is pending centrally — nothing changes until it is approved.`,
          ].join('\n'),
        );
        return;
      case 'unknown-mode':
        await ctx.reply(
          [
            `Unknown mode: ${outcome.token}`,
            '',
            'Available modes:',
            ...outcome.knownModes.map((id) => `  ${id}`),
            '',
            'Legacy tiers still work as authority aliases: READ_ONLY, WORKSPACE, BUILD, PRIVILEGED.',
          ].join('\n'),
        );
        return;
      case 'state':
        await ctx.reply(`Authority ceiling: ${outcome.authorityLegacyName} (${outcome.authorityTier})`);
        return;
    }
  }

  private async auditModeOutcome(outcome: ModeCommandOutcome, actor: string, rawInput: string): Promise<void> {
    const summaryByKind: Record<ModeCommandOutcome['kind'], string> = {
      state: 'mode state reported',
      'switch-pending': 'switch parked for central approval',
      'switch-staged': 'switch staged for the turn boundary',
      'authority-lowered': 'authority ceiling lowered',
      'authority-pending-approval': 'authority raise parked for central approval',
      'unknown-mode': 'unknown mode requested',
    };
    // The audit trail keeps the legacy operational_mode column meaningful:
    // the target of a switch, the tier of an authority change, or the live
    // ceiling for a state report.
    let operationalModeText: string;
    switch (outcome.kind) {
      case 'switch-pending':
      case 'switch-staged':
        operationalModeText = outcome.target;
        break;
      case 'authority-lowered':
      case 'authority-pending-approval':
        operationalModeText = outcome.to;
        break;
      case 'state':
        operationalModeText = outcome.authorityLegacyName;
        break;
      case 'unknown-mode':
        operationalModeText = '';
        break;
    }
    this.deps.auditLogger
      .logEvent({
        timestamp: new Date().toISOString(),
        event_type: 'MODE_CHANGE',
        task_id: 'system',
        user_id: actor,
        user_input: `/mode ${rawInput.trim()}`,
        intent: 'mode_change',
        plan_id: null,
        risk_level: 0,
        policy_decision: 'ALLOWED',
        policy_violations: null,
        operational_mode: operationalModeText,
        executor: null,
        execution_success: true,
        execution_summary: summaryByKind[outcome.kind],
        metadata: { outcome: outcome.kind },
      })
      .catch((err) => { logger.warn("[auto-fix] Empty catch block", err); });
  }
}
