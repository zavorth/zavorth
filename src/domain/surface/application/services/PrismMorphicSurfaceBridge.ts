import { logger } from '../../../../logger.js';
import type { IPrismStateService } from '../contracts/IPrismStateBridge.js';
import { PRISM_STATE_CHANNEL } from '../contracts/IPrismStateBridge.js';
import { CHANNEL_IDS } from '../../../channels/catalog/ChannelIdentifiers.js';

export type TargetSurfaceChannel =
  | 'desktop'
  | 'studio'
  | 'web'
  | typeof CHANNEL_IDS.telegram
  | 'whatsapp'
  | 'cli'
  | 'terminal'
  | 'fallback';

export interface MorphicWidgetAction {
  readonly id: string;
  readonly label: string;
  readonly action: string;
  readonly payload?: Record<string, unknown>;
}

export interface MorphicWidgetInput {
  readonly widgetId: string;
  readonly title: string;
  readonly template: string;
  readonly report?: Record<string, unknown>;
  readonly state?: Record<string, unknown>;
  readonly actions?: readonly MorphicWidgetAction[];
  readonly rawHtml?: string;
}

export interface MorphicSurfaceProjection {
  readonly targetChannel: TargetSurfaceChannel;
  readonly representationKind: 'rich_iframe' | 'inline_keyboards' | 'numbered_menu' | 'unicode_table';
  readonly contentText: string;
  readonly htmlMarkup?: string;
  readonly telegramInlineKeyboard?: Array<Array<{ text: string; callback_data: string }>>;
  readonly interactiveMenuOptions?: Array<{ number: number; label: string; actionId: string }>;
  readonly terminalAnsiBlock?: string;
}

export interface IPrismMorphicSurfaceBridge {
  projectWidgetToSurface(
    input: MorphicWidgetInput,
    channel: TargetSurfaceChannel,
  ): MorphicSurfaceProjection;
  dispatchRemoteAction(
    widgetId: string,
    sessionId: string,
    action: string,
    payload?: unknown,
  ): Promise<boolean>;
}

export class PrismMorphicSurfaceBridge implements IPrismMorphicSurfaceBridge {
  public constructor(private readonly stateService?: IPrismStateService) {}

  public projectWidgetToSurface(
    input: MorphicWidgetInput,
    channel: TargetSurfaceChannel,
  ): MorphicSurfaceProjection {
    const normalizedChannel = this.normalizeChannel(channel);

    switch (normalizedChannel) {
      case 'desktop':
      case 'studio':
      case 'web':
        return this.projectRichIframe(input, normalizedChannel);

      case CHANNEL_IDS.telegram:
        return this.projectTelegram(input);

      case 'whatsapp':
        return this.projectWhatsApp(input);

      case 'cli':
      case 'terminal':
        return this.projectTerminal(input, normalizedChannel);

      default:
        return this.projectTerminal(input, 'fallback');
    }
  }

  public async dispatchRemoteAction(
    widgetId: string,
    sessionId: string,
    action: string,
    payload?: unknown,
  ): Promise<boolean> {
    if (!this.stateService) {
      logger.warn('[PrismMorphicSurfaceBridge] Cannot dispatch remote action: no stateService injected');
      return false;
    }

    try {
      const result = await this.stateService.handlePostMessage({
        channel: PRISM_STATE_CHANNEL,
        type: 'action',
        widgetId,
        sessionId,
        action,
        payload,
        userActivation: true, // Remote user button click on Telegram/WhatsApp is trusted interaction
      });

      return result.success;
    } catch (err: unknown) {
      logger.error('[PrismMorphicSurfaceBridge] Error dispatching remote action', {
        widgetId,
        action,
        error: err instanceof Error ? err.message : String(err),
      });
      return false;
    }
  }

  private normalizeChannel(channel: TargetSurfaceChannel): TargetSurfaceChannel {
    const lower = (channel || 'desktop').toLowerCase();
    if (lower.includes('tg') || lower.includes(CHANNEL_IDS.telegram)) return CHANNEL_IDS.telegram;
    if (lower.includes('wa') || lower.includes(CHANNEL_IDS.whatsapp)) return CHANNEL_IDS.whatsapp;
    if (lower.includes('cli') || lower.includes('term') || lower.includes('console')) return 'terminal';
    if (lower.includes('desk') || lower.includes('studio') || lower.includes('web') || lower.includes('electron')) return 'desktop';
    return 'fallback';
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private buildTelegramCallbackData(widgetId: string, action: string): string {
    const full = JSON.stringify({ w: widgetId, a: action });
    if (Buffer.byteLength(full, 'utf8') <= 64) {
      return full;
    }
    const compact = JSON.stringify({ w: widgetId.slice(0, 20), a: action.slice(0, 24) });
    return Buffer.byteLength(compact, 'utf8') <= 64 ? compact : compact.slice(0, 64);
  }

  private projectRichIframe(input: MorphicWidgetInput, channel: TargetSurfaceChannel): MorphicSurfaceProjection {
    return {
      targetChannel: channel,
      representationKind: 'rich_iframe',
      contentText: `[Interactive Surface: ${input.title}]`,
      htmlMarkup: input.rawHtml ?? `<div class="prism-widget" data-widget-id="${this.escapeHtml(input.widgetId)}"><h3>${this.escapeHtml(input.title)}</h3></div>`,
    };
  }

  private projectTelegram(input: MorphicWidgetInput): MorphicSurfaceProjection {
    const actions = input.actions ?? [];
    const keyboardRows: Array<Array<{ text: string; callback_data: string }>> = [];

    // Group actions into rows of up to 2 buttons
    for (let i = 0; i < actions.length; i += 2) {
      const row: Array<{ text: string; callback_data: string }> = [];
      const a1 = actions[i];
      row.push({
        text: a1.label,
        callback_data: this.buildTelegramCallbackData(input.widgetId, a1.action),
      });

      if (i + 1 < actions.length) {
        const a2 = actions[i + 1];
        row.push({
          text: a2.label,
          callback_data: this.buildTelegramCallbackData(input.widgetId, a2.action),
        });
      }
      keyboardRows.push(row);
    }

    const dataLines: string[] = [];
    if (input.report) {
      for (const [key, value] of Object.entries(input.report)) {
        dataLines.push(`• *${key}*: \`${String(value)}\``);
      }
    }

    const contentText = [
      `📊 *${input.title}*`,
      dataLines.length > 0 ? dataLines.join('\n') : '',
      actions.length > 0 ? `_Choose an action below:_` : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    return {
      targetChannel: CHANNEL_IDS.telegram,
      representationKind: 'inline_keyboards',
      contentText,
      telegramInlineKeyboard: keyboardRows,
    };
  }

  private projectWhatsApp(input: MorphicWidgetInput): MorphicSurfaceProjection {
    const actions = input.actions ?? [];
    const menuOptions: Array<{ number: number; label: string; actionId: string }> = [];

    const actionTextLines: string[] = [];
    actions.forEach((act, idx) => {
      const num = idx + 1;
      menuOptions.push({ number: num, label: act.label, actionId: act.action });
      actionTextLines.push(`[${num}] ${act.label}`);
    });

    const dataLines: string[] = [];
    if (input.report) {
      for (const [key, value] of Object.entries(input.report)) {
        dataLines.push(`* ${key}: ${String(value)}`);
      }
    }

    const contentText = [
      `📊 *${input.title}*`,
      dataLines.length > 0 ? dataLines.join('\n') : '',
      actionTextLines.length > 0 ? `Reply with a number:\n${actionTextLines.join('\n')}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    return {
      targetChannel: 'whatsapp',
      representationKind: 'numbered_menu',
      contentText,
      interactiveMenuOptions: menuOptions,
    };
  }

  private projectTerminal(input: MorphicWidgetInput, channel: TargetSurfaceChannel): MorphicSurfaceProjection {
    const actions = input.actions ?? [];
    const width = 48;
    const border = '─'.repeat(width - 2);

    const lines: string[] = [];
    lines.push(`┌${border}┐`);
    lines.push(`│ ${input.title.padEnd(width - 4)} │`);
    lines.push(`├${border}┤`);

    if (input.report) {
      for (const [key, value] of Object.entries(input.report)) {
        const rowStr = `${key}: ${String(value)}`;
        lines.push(`│ ${rowStr.slice(0, width - 4).padEnd(width - 4)} │`);
      }
      lines.push(`├${border}┤`);
    }

    if (actions.length > 0) {
      const actionPills = actions.map((a) => `[${a.label}]`).join(' ');
      lines.push(`│ ${actionPills.slice(0, width - 4).padEnd(width - 4)} │`);
    }

    lines.push(`└${border}┘`);
    const ansiBlock = lines.join('\n');

    return {
      targetChannel: channel,
      representationKind: 'unicode_table',
      contentText: ansiBlock,
      terminalAnsiBlock: ansiBlock,
    };
  }
}
