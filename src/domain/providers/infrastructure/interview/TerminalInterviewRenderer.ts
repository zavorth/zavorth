/**
 * Terminal Interview Visual Renderer.
 *
 * Implements maintainer requirement §9.8:
 * The terminal interview strictly reuses the exact visual palette, design tokens,
 * and presentation components of the Zavorth CLI (TerminalTheme and ZavorthCliVisualTheme).
 *
 * Clean, minimal, elegant, zero ad-hoc styling.
 */

import { TerminalTheme } from '../../../../presentation/cli/presentation/TerminalTheme.js';
import {
  paintCliBadge,
  paintCliDivider,
  paintCliTone,
  renderCliWordmarkStrip,
} from '../../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/presentation/cli/ZavorthCliVisualTheme.js';
import { getI18nService } from '../../../../i18n/ZavorthI18nService.js';
import type {
  ProviderInterviewQuestionDefinition,
  ProviderInterviewSession,
} from './ProbeObservationContract.js';

function localize(key: string, fallback: string): string {
  return getI18nService().t(key, { fallback });
}

export class TerminalInterviewRenderer {
  /**
   * Formats an interactive diagnostic interview question for terminal presentation.
   */
  public renderQuestion(
    session: ProviderInterviewSession,
    question: ProviderInterviewQuestionDefinition,
  ): string {
    const lines: string[] = [];

    lines.push(renderCliWordmarkStrip('ZAVORTH PROVIDER DIAGNOSTIC'));
    lines.push('');

    // Observation & Status Strip
    const badge = paintCliBadge('DIAGNOSIS REQUIRED', 'warning');
    const obsLabel = paintCliTone(`Observation: ${session.currentObservation}`, 'warning');
    lines.push(`${badge}  ${obsLabel}`);
    lines.push(paintCliTone(`Provider: ${session.providerId}  |  Target: ${session.baseUrl}`, 'muted'));
    lines.push(paintCliDivider(64, 'muted'));
    lines.push('');

    // Title & Context
    lines.push(TerminalTheme.colors.bold(localize(question.i18nKey, question.title)));
    lines.push(TerminalTheme.colors.secondary(localize(`${question.i18nKey}.desc`, question.description)));
    lines.push('');

    // Choices
    lines.push(TerminalTheme.colors.bold(localize('providers.interview.choices.title', 'Available Actions:')));
    question.choices.forEach((choice, idx) => {
      const num = TerminalTheme.colors.primary(`[${idx + 1}]`);
      const label = TerminalTheme.colors.bold(localize(`${question.i18nKey}.choice.${choice.id}`, choice.label));
      lines.push(`  ${num} ${label}`);
      if (choice.description) {
        lines.push(`      ${TerminalTheme.colors.dim(choice.description)}`);
      }
    });

    lines.push('');
    lines.push(
      TerminalTheme.colors.dim(
        `Resume checkpoint: zavorth providers doctor ${session.providerId} --resume ${session.resumeToken}`,
      ),
    );
    lines.push(paintCliDivider(64, 'muted'));

    return lines.join('\n');
  }

  /**
   * Formats a successful completion banner.
   */
  public renderSuccess(providerId: string, message: string, details?: Record<string, unknown>): string {
    const lines: string[] = [];
    lines.push('');
    lines.push(paintCliBadge('PROVIDER VERIFIED', 'success'));
    lines.push(TerminalTheme.colors.success(`${TerminalTheme.symbols.check} ${message}`));
    if (details && Object.keys(details).length > 0) {
      lines.push(TerminalTheme.colors.dim(JSON.stringify(details, null, 2)));
    }
    lines.push(paintCliDivider(64, 'success'));
    return lines.join('\n');
  }

  /**
   * Formats the session diagnostic ledger for audit inspection.
   */
  public renderDiagnosticLedger(session: ProviderInterviewSession): string {
    const lines: string[] = [];
    lines.push(renderCliWordmarkStrip(`DIAGNOSTIC LEDGER: ${session.providerId}`));
    lines.push(paintCliDivider(64, 'brand'));

    session.diagnosticLedger.forEach((entry, idx) => {
      const time = new Date(entry.timestamp).toLocaleTimeString();
      const sym = entry.observation === 'okCompatible' ? TerminalTheme.symbols.check : TerminalTheme.symbols.info;
      const obs = entry.observation ? `[${entry.observation}] ` : '';
      lines.push(` ${sym} ${TerminalTheme.colors.dim(time)} ${TerminalTheme.colors.bold(entry.step)}: ${obs}${entry.message || ''}`);
    });

    lines.push(paintCliDivider(64, 'muted'));
    return lines.join('\n');
  }
}
