import type {
  SurfaceRenderedResponse,
  SurfaceRenderOptions,
  SurfaceRenderTarget,
  SurfaceResponse,
} from '../../../../contracts/surface/SurfaceResponseContract.js';
import {
  buildDeterministicSurfaceId,
  compactSurfaceLine,
  renderSurfaceResponseCore,
  truncateSurfaceText,
} from './SurfaceResponseUtils.js';
import type { ChannelCapabilityNativeMode } from '../../../../contracts/channel/ChannelCapabilityContract.js';
import { resolveSurfaceProfileForChannel } from '../surface-affordance/index.js';
import { UniversalCitationFormatterService } from '../../citations/application/UniversalCitationFormatterService.js';

export type TelegramInlineKeyboardButton = {
  text: string;
  callback_data?: string;
  url?: string;
};

export type TelegramSurfaceNativePayload = {
  parseMode: null;
  replyMarkup: {
    inline_keyboard: TelegramInlineKeyboardButton[][];
  } | null;
};

export type DiscordButtonComponent = {
  type: 2;
  style: 1 | 2 | 3 | 4 | 5;
  label: string;
  custom_id?: string;
  url?: string;
  disabled?: boolean;
};

export type DiscordActionRowComponent = {
  type: 1;
  components: DiscordButtonComponent[];
};

export type DiscordSurfaceNativePayload = {
  allowedMentions: { parse: [] };
  components: DiscordActionRowComponent[];
};

export function renderPlainSurfaceResponse(
  response: SurfaceResponse,
  options: SurfaceRenderOptions = {},
): SurfaceRenderedResponse<null> {
  const profile = resolveSurfaceProfileForChannel('plain');
  const core = renderSurfaceResponseCore(response, {
    maxActionsPerRow: 1,
    ...options,
  });
  const citationResult = UniversalCitationFormatterService.getInstance().formatForSurface(profile, core.text);

  return {
    target: 'plain',
    format: 'plain',
    text: citationResult.text,
    actions: core.actionRows,
    native: null,
  };
}

export function renderCliSurfaceResponse(
  response: SurfaceResponse,
  options: SurfaceRenderOptions = {},
): SurfaceRenderedResponse<null> {
  const profile = resolveSurfaceProfileForChannel('cli');
  const core = renderSurfaceResponseCore(response, options);
  const title = compactSurfaceLine(response.title);
  const divider = '-'.repeat(Math.max(12, Math.min(title.length, 72)));
  const text = [
    `[${response.intent}] ${title}`,
    divider,
    core.text.split('\n').slice(1).join('\n').trim(),
  ].filter(Boolean).join('\n');

  const citationResult = UniversalCitationFormatterService.getInstance().formatForSurface(profile, text);
  const finalText = citationResult.text;

  return {
    target: 'cli',
    format: 'cli',
    text: options.maxTextLength ? truncateSurfaceText(finalText, options.maxTextLength) : finalText,
    actions: core.actionRows,
    native: null,
  };
}

export function renderTelegramSurfaceResponse(
  response: SurfaceResponse,
  options: SurfaceRenderOptions = {},
  target: SurfaceRenderTarget = 'telegram',
): SurfaceRenderedResponse<TelegramSurfaceNativePayload> {
  const profile = resolveSurfaceProfileForChannel(target);
  const core = renderSurfaceResponseCore(response, {
    maxActionsPerRow: 2,
    maxTextLength: 4096,
    ...options,
  });

  const citationResult = UniversalCitationFormatterService.getInstance().formatForSurface(profile, core.text);

  const inlineKeyboard = core.actionRows
    .map((row) => row.actions.filter((action) => !action.confirmationRequired).map((action): TelegramInlineKeyboardButton => {
      const text = truncateSurfaceText(action.label, 64) || action.id;
      if (action.href) {
        return { text, url: action.href };
      }
      const rawCallback = action.callbackData || action.command || action.id;
      return {
        text,
        callback_data: buildDeterministicSurfaceId(rawCallback, `sr:${action.id}`, 64),
      };
    }))
    .filter((row) => row.length > 0);

  if (citationResult.sourceButtons && citationResult.sourceButtons.length > 0) {
    const citationButtons: TelegramInlineKeyboardButton[] = citationResult.sourceButtons.map((btn) => ({
      text: truncateSurfaceText(btn.label, 64),
      url: btn.url,
    }));
    for (let i = 0; i < citationButtons.length; i += 2) {
      inlineKeyboard.push(citationButtons.slice(i, i + 2));
    }
  }

  return {
    target,
    format: 'telegram-text',
    text: citationResult.text,
    actions: core.actionRows,
    native: {
      parseMode: null,
      replyMarkup: inlineKeyboard.length > 0 ? { inline_keyboard: inlineKeyboard } : null,
    },
  };
}

export function renderDiscordSurfaceResponse(
  response: SurfaceResponse,
  options: SurfaceRenderOptions = {},
  target: SurfaceRenderTarget = 'discord',
): SurfaceRenderedResponse<DiscordSurfaceNativePayload> {
  const profile = resolveSurfaceProfileForChannel(target);
  const core = renderSurfaceResponseCore(response, {
    maxActionsPerRow: 5,
    maxTextLength: 2000,
    ...options,
  });

  const citationResult = UniversalCitationFormatterService.getInstance().formatForSurface(profile, core.text);

  const components = core.actionRows
    .map((row): DiscordActionRowComponent => ({
      type: 1,
      components: row.actions.map((action): DiscordButtonComponent => {
        const label = truncateSurfaceText(action.label, 80) || action.id;
        if (action.href) {
          return {
            type: 2,
            style: 5,
            label,
            url: action.href,
            disabled: action.disabled || undefined,
          };
        }
        return {
          type: 2,
          style: mapDiscordButtonStyle(action.style),
          label,
          custom_id: buildDeterministicSurfaceId(action.callbackData || action.command || action.id, `sr:${action.id}`, 100),
          disabled: action.disabled || action.confirmationRequired || undefined,
        };
      }),
    }))
    .filter((row) => row.components.length > 0);

  if (citationResult.sourceButtons && citationResult.sourceButtons.length > 0) {
    const citationBtns: DiscordButtonComponent[] = citationResult.sourceButtons.map((btn) => ({
      type: 2,
      style: 5,
      label: truncateSurfaceText(btn.label, 80),
      url: btn.url,
    }));
    for (let i = 0; i < citationBtns.length; i += 5) {
      components.push({
        type: 1,
        components: citationBtns.slice(i, i + 5),
      });
    }
  }

  return {
    target,
    format: 'discord-markdown',
    text: escapeDiscordMentions(citationResult.text),
    actions: core.actionRows,
    native: {
      allowedMentions: { parse: [] },
      components,
    },
  };
}

export function renderFallbackMessagingSurfaceResponse(
  target: SurfaceRenderTarget,
  response: SurfaceResponse,
  options: SurfaceRenderOptions = {},
): SurfaceRenderedResponse<null> {
  const profile = resolveSurfaceProfileForChannel(target);
  const core = renderSurfaceResponseCore(response, {
    maxActionsPerRow: 1,
    maxTextLength: options.maxTextLength ?? 2000,
    ...options,
  });

  const citationResult = UniversalCitationFormatterService.getInstance().formatForSurface(profile, core.text);

  return {
    target,
    format: 'plain',
    text: citationResult.text,
    actions: core.actionRows,
    native: null,
  };
}

/**
 * Capability-first dispatch: the render path is selected by the channel's
 * declared native mode (descriptor data carried on the surface profile),
 * never by channel name. Channels that share a mode share rendering; any
 * channel declaring a mode gains the behaviour immediately. Absent mode =
 * fail-closed plain rendering.
 */
export function renderSurfaceResponseForMode(
  target: SurfaceRenderTarget,
  nativeMode: ChannelCapabilityNativeMode | undefined,
  response: SurfaceResponse,
  options: SurfaceRenderOptions = {},
): SurfaceRenderedResponse {
  switch (nativeMode) {
    case 'inline_keyboard':
      return renderTelegramSurfaceResponse(response, options, target);
    case 'action_row_components':
      return renderDiscordSurfaceResponse(response, options, target);
    case 'dense_cli':
      return renderCliSurfaceResponse(response, options);
    case 'structured_text_fallback':
      return renderFallbackMessagingSurfaceResponse(target, response, options);
    case 'web_api_payload':
    default:
      return renderPlainSurfaceResponse(response, options);
  }
}

export function renderSurfaceResponseForTarget(
  target: SurfaceRenderTarget,
  response: SurfaceResponse,
  options: SurfaceRenderOptions = {},
): SurfaceRenderedResponse {
  // Channel-agnostic: the profile (descriptor data) declares the native mode;
  // the renderer never compares a channel name.
  const profile = resolveSurfaceProfileForChannel(target);
  const declaredLimit = profile.limits?.maxTextLength;
  const maxTextLength = declaredLimit && declaredLimit > 0 ? declaredLimit : 2000;
  return renderSurfaceResponseForMode(target, profile.nativeMode, response, {
    maxTextLength,
    ...options,
  });
}

function mapDiscordButtonStyle(style: string): 1 | 2 | 3 | 4 {
  switch (style) {
    case 'primary':
      return 1;
    case 'success':
      return 3;
    case 'danger':
      return 4;
    case 'secondary':
    default:
      return 2;
  }
}

function escapeDiscordMentions(text: string): string {
  return text
    .replaceAll('@everyone', '@\u200beveryone')
    .replaceAll('@here', '@\u200bhere')
    .replace(/<@/g, '<@\u200b');
}
