import { Context } from 'grammy';
import { AuditLogger } from '../../../../../../monitoring/AuditLogger.js';
import { logger } from '../../../../../../logger.js';
import { safeParseInt } from '../../../../../../ai-gateway/shared/utils/safeParseInt.js';
import { asErrorLike } from '../../../../../../utils/errorLike.js';
import type {
  LegacyModeCommandAdapter,
  ModeCommandOutcome,
} from '../../../../../modes/integration/LegacyModeCommandAdapter.js';
import type { ModeAuthoringService } from '../../../../../modes/ModeAuthoringService.js';

export type TelegramOpsAdministrationServiceDeps = {
  auditLogger: AuditLogger;
  /**
   * The mode system command adapter (§14.5) — required: /modes routes
   * everything through ModeSwitchService, and the surface owns no list,
   * permission, audit or switch logic of its own.
   */
  modeCommands: LegacyModeCommandAdapter;
  /** §13 authoring service — required: /modes create/activate/rollback. */
  modeAuthoring: ModeAuthoringService;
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

      lines.push('', `Authority ceiling: ${this.deps.modeCommands.currentAuthorityLegacyName()}`);
      await ctx.reply(lines.join('\n'));
    } catch (error: unknown) {
      const err = asErrorLike(error);
      const msg = error instanceof Error ? err.message : String(error);
      await ctx.reply(`I could not read the audit log right now.\n\nReason: ${msg}`);
    }
  }

  public async handleOperationalMode(ctx: Context, args: string): Promise<void> {
    await this.handleModeThroughModeSystem(this.deps.modeCommands, ctx, args);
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
      lines.push(
        '',
        'Available modes:',
        ...modeCommands.listModeIds().map((id) => `  ${id}`),
        '',
        ...(modeCommands.pendingApprovals().length > 0
          ? ['Pending central approvals:', ...modeCommands.pendingApprovals().map((p) => `  ${p.ref} [${p.kind}] -> ${p.target}`), 'Approve with: /modes approve <ref>']
          : []),
        'Commands: /modes <mode-id or tier> | /modes create <description> | /modes activate <draftId> | /modes rollback <mode-id> <version> | /modes approve <ref>',
      );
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
      case 'draft-created':
        await ctx.reply(
          [
            `Draft ${outcome.draftId} created for "${outcome.modeId}".`,
            '',
            outcome.preview,
            '',
            `Activate with: /modes activate ${outcome.draftId}`,
          ].join('\n'),
        );
        return;
      case 'draft-invalid':
        await ctx.reply(`Draft rejected.\n\nReason: ${outcome.detail}`);
        return;
      case 'activation-pending':
        await ctx.reply(
          [
            `Activation of ${outcome.modeId} requires approval (it can write or execute).`,
            `Proposal ${outcome.proposalId} is pending centrally — nothing is selectable until it is approved.`,
          ].join('\n'),
        );
        return;
      case 'mode-activated':
        await ctx.reply(`Mode ${outcome.modeId} is now active and selectable.`);
        return;
      case 'mode-rollback':
        await ctx.reply(`Mode ${outcome.modeId} rolled back — active version is now ${outcome.version}.`);
        return;
      case 'proposal-resolved':
        await ctx.reply(
          outcome.approved
            ? `Proposal ${outcome.ref} approved — the change applies at the turn boundary.`
            : `Proposal ${outcome.ref} rejected — nothing changed.`,
        );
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
      'draft-created': 'mode draft created by natural language',
      'draft-invalid': 'mode draft rejected by validation',
      'activation-pending': 'mode activation parked for central approval',
      'mode-activated': 'custom mode activated',
      'mode-rollback': 'mode rolled back to a preserved version',
      'proposal-resolved': outcome.kind === 'proposal-resolved' && outcome.approved
        ? 'proposal approved'
        : 'proposal rejected',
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
      case 'draft-created':
      case 'activation-pending':
        // Both carry modeId; draft-invalid carries only the rejection detail.
        operationalModeText = outcome.modeId;
        break;
      case 'draft-invalid':
        operationalModeText = '';
        break;
      case 'mode-activated':
        operationalModeText = outcome.modeId;
        break;
      case 'mode-rollback':
        operationalModeText = outcome.modeId;
        break;
      case 'proposal-resolved':
        operationalModeText = outcome.ref;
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
