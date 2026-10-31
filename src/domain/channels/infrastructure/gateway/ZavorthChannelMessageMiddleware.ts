/**
 * Channel message middleware: pairing gate for remote channels.
 * Free text is not handled here; the agent gateway owns natural language.
 */

import { ZavorthPresentationAdapterService, type UniversalResponse } from '../../../surface/application/ZavorthPresentationAdapterService.js';
import { ZavorthChannelCapabilitiesService } from '../../application/capabilities/ZavorthChannelCapabilitiesService.js';
import { getChannelPairingService } from '../security/ZavorthChannelPairingService.js';
import { ZavorthUserLocalePreferenceService } from '../../../../i18n/localization/ZavorthUserLocalePreferenceService.js';
import { SecretHandshakeCoordinator } from '../../../security/application/services/SecretHandshakeCoordinator.js';
import type { GatewayChannelAdapter } from './GatewayChannelAdapter';

export interface MiddlewareInput {
  text: string;
  channelId: string;
  userId?: string;
  sessionId?: string;
  locale?: string;
  isFirstInteraction?: boolean;
  messageId?: string;
  chatId?: string;
  adapter?: GatewayChannelAdapter;
}

export interface MiddlewareResult {
  handled: boolean;
  response: {
    text: string;
    buttons?: Array<{ label: string; value: string }>;
  } | null;
  action: string;
  confidence: number;
  requiresApproval: boolean;
  locale: string;
  normalizedActorId?: string;
  error?: string;
}

export class ZavorthChannelMessageMiddleware {
  private readonly presentation: ZavorthPresentationAdapterService;
  private readonly caps: ZavorthChannelCapabilitiesService;
  private readonly localePreferenceService: ZavorthUserLocalePreferenceService;

  constructor(deps?: {
    presentation?: ZavorthPresentationAdapterService;
    caps?: ZavorthChannelCapabilitiesService;
    localePreferenceService?: ZavorthUserLocalePreferenceService;
  }) {
    this.caps = deps?.caps ?? new ZavorthChannelCapabilitiesService();
    this.presentation = deps?.presentation ?? new ZavorthPresentationAdapterService(this.caps);
    this.localePreferenceService = deps?.localePreferenceService ?? new ZavorthUserLocalePreferenceService();
  }

  /**
   * Pairing-only. Free text always returns handled=false so the agent owns the turn.
   */
  public async processIncoming(input: MiddlewareInput): Promise<MiddlewareResult> {
    const locale = await this.resolveLocale(input);

    // 0. Secret Handshake Trap: Ingest and swallow secret before pairing or agent logic
    const secretTrap = await SecretHandshakeCoordinator.getInstance().checkAndIntercept({
      channelId: input.channelId,
      userId: input.userId,
      sessionId: input.sessionId,
      text: input.text,
      messageId: input.messageId,
      chatId: input.chatId,
      adapter: input.adapter,
    });

    if (secretTrap.intercepted) {
      return {
        handled: true,
        response: {
          text: secretTrap.acknowledgementText || '🔒 Secret safely stored.',
        },
        action: 'secret_handshake_intercepted',
        confidence: 1.0,
        requiresApproval: false,
        locale,
      };
    }

    const isLocalChannel = input.channelId === 'cli' || input.channelId === 'web';
    if (!isLocalChannel && input.userId) {
      const pairingService = getChannelPairingService();
      if (!pairingService.isUserPaired(input.channelId, input.userId)) {
        const potentialCode = input.text.trim().toUpperCase();
        const success = pairingService.pairUser(input.channelId, input.userId, potentialCode);
        if (success) {
          return {
            handled: true,
            response: {
              text: '✅ Channel paired successfully! Welcome to Zavorth.',
            },
            action: 'pairing_success',
            confidence: 1.0,
            requiresApproval: false,
            locale,
          };
        }
        return {
          handled: true,
          response: {
            text: '🔒 Access Denied. To link this channel with Zavorth, please enter the single-use pairing code shown in your server console.',
          },
          action: 'pairing_required',
          confidence: 1.0,
          requiresApproval: false,
          locale,
        };
      }
    }

    const rawActor = String(input.userId || input.chatId || '').trim();
    const normalizedActorId = rawActor
      ? (rawActor.includes(':') ? rawActor : [input.channelId, rawActor].join(':'))
      : undefined;

    return {
      handled: false,
      response: null,
      action: 'agent_first',
      confidence: 0,
      requiresApproval: false,
      locale,
      normalizedActorId,
    };
  }

  public formatForChannel(
    response: UniversalResponse,
    channelId: string,
  ): { text: string; buttons?: Array<{ label: string; value: string }> } {
    const formatted = this.presentation.format(response, channelId);
    return {
      text: formatted.text,
      buttons: formatted.buttons,
    };
  }

  public isCommand(text: string): boolean {
    return text.trim().startsWith('/');
  }

  /** Simple greeting helper (not a routing brain). */
  public getGreeting(_channelId: string, _locale?: string): string {
    return "Hi! I'm Zavorth. Ask me anything -- I use tools when needed.";
  }

  private async resolveLocale(input: MiddlewareInput): Promise<string> {
    if (input.userId) {
      return this.localePreferenceService.resolveUserLocale(input.userId, input.locale);
    }
    const signal = String(input.locale || '').trim();
    return signal || 'en';
  }
}
