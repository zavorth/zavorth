import fs from 'fs';
import path from 'path';
import type { FirstRunPersonalizationService } from '../../../application/services/FirstRunPersonalizationService.js';
import { getOnboardingRitualCatalog } from '../../../i18n/catalogs/onboardingRitualCatalogs.js';
import { interpolate } from '../../../i18n/interpolation.js';
import { resolveLocale } from '../../../i18n/localeDetector.js';
import type { LocaleSource } from '../../../i18n/types.js';
import { CHANNEL_IDS } from '../../channels/catalog/ChannelIdentifiers.js';

export type FirstMessageIdentitySurface = typeof CHANNEL_IDS.telegram | 'cli' | 'web' | 'desktop' | string;

export interface FirstMessageIdentityOnboardingServiceOptions {
  projectRoot: string;
  personalization: FirstRunPersonalizationService;
  stateDir?: string;
  localeSource?: LocaleSource;
  locale?: string;
}

export interface FirstMessageIdentityScopeInput {
  surface: FirstMessageIdentitySurface;
  userId?: string;
  chatId?: string;
}

export interface FirstMessageIdentityTurnInput {
  scopeKey: string;
  message: string;
  surface: FirstMessageIdentitySurface;
  locale?: string;
}

export interface FirstMessageIdentityTurnResult {
  handled: boolean;
  finished: boolean;
  reply?: string;
}

type RitualStep = 'awaiting_agent_name' | 'awaiting_user_name' | 'awaiting_tone' | 'completed';

interface RitualState {
  scopeKey: string;
  surface: string;
  step: RitualStep;
  locale?: string;
  agentName?: string;
  userName?: string;
  preferredTone?: string;
  updatedAt: string;
}

const CURRENT_USER_MESSAGE_MARKER = 'CURRENT USER MESSAGE:';

const TONE_CHOICES: Record<string, string> = {
  '1': 'casual',
  casual: 'casual',
  kaswal: 'casual',
  '2': 'professional',
  professional: 'professional',
  profissional: 'professional',
  profesional: 'professional',
  professionnel: 'professional',
  professionell: 'professional',
  '3': 'friendly',
  friendly: 'friendly',
  amigavel: 'friendly',
  amigável: 'friendly',
  amigable: 'friendly',
  amical: 'friendly',
  freundlich: 'friendly',
  '4': 'technical',
  technical: 'technical',
  tecnico: 'technical',
  técnico: 'technical',
  technique: 'technical',
  technisch: 'technical',
};

export function extractUserFacingText(raw: string): string {
  const text = String(raw || '');
  const markerIndex = text.lastIndexOf(CURRENT_USER_MESSAGE_MARKER);
  if (markerIndex >= 0) {
    return text.slice(markerIndex + CURRENT_USER_MESSAGE_MARKER.length).trim();
  }
  return text.trim();
}

export class FirstMessageIdentityOnboardingService {
  private readonly projectRoot: string;
  private readonly personalization: FirstRunPersonalizationService;
  private readonly stateDir: string;
  private readonly localeSource: LocaleSource;
  private readonly defaultLocale: string;

  constructor(options: FirstMessageIdentityOnboardingServiceOptions) {
    this.projectRoot = options.projectRoot;
    this.personalization = options.personalization;
    this.stateDir =
      options.stateDir ||
      path.join(this.projectRoot, '.zavorth', 'onboarding', 'first-message-identity');
    this.localeSource = options.localeSource || { env: process.env };
    this.defaultLocale = options.locale || '';
  }

  public resolveScopeKey(input: FirstMessageIdentityScopeInput): string {
    const surface = this.sanitizeSegment(input.surface || 'default');
    const userId = this.sanitizeSegment(input.userId || 'anonymous');
    const chatId = this.sanitizeSegment(input.chatId || 'direct');
    return `${surface}:${userId}:${chatId}`;
  }

  public handleTurn(input: FirstMessageIdentityTurnInput): FirstMessageIdentityTurnResult {
    const status = this.personalization.getStatus();
    if (!status.pending) {
      return { handled: false, finished: true };
    }

    const cleanMessage = extractUserFacingText(input.message);
    const state = this.readState(input.scopeKey);

    const activeLocale =
      input.locale ||
      state?.locale ||
      this.defaultLocale ||
      resolveLocale(this.localeSource, 'en');

    const catalog = getOnboardingRitualCatalog(activeLocale);

    if (!state) {
      this.writeState({
        scopeKey: input.scopeKey,
        surface: String(input.surface || 'default'),
        step: 'awaiting_agent_name',
        locale: activeLocale,
        updatedAt: new Date().toISOString(),
      });
      return {
        handled: true,
        finished: false,
        reply: catalog.welcomeAgentName,
      };
    }

    if (state.step === 'awaiting_agent_name') {
      const agentName = cleanMessage || 'Zavorth';
      this.writeState({
        ...state,
        step: 'awaiting_user_name',
        agentName,
        locale: activeLocale,
        updatedAt: new Date().toISOString(),
      });
      return {
        handled: true,
        finished: false,
        reply: interpolate(catalog.ackAgentNameAskUserName, { agentName }),
      };
    }

    if (state.step === 'awaiting_user_name') {
      const userName = cleanMessage || 'Operator';
      this.writeState({
        ...state,
        step: 'awaiting_tone',
        userName,
        locale: activeLocale,
        updatedAt: new Date().toISOString(),
      });
      return {
        handled: true,
        finished: false,
        reply: interpolate(catalog.askTone, { userName }),
      };
    }

    if (state.step === 'awaiting_tone') {
      const normalizedChoice = cleanMessage.toLowerCase().trim();
      const preferredTone = TONE_CHOICES[normalizedChoice] || normalizedChoice || 'professional';
      const agentName = state.agentName || 'Zavorth';
      const userName = state.userName || 'Operator';
      const localizedTone = catalog.tones[preferredTone as keyof typeof catalog.tones] || preferredTone;

      this.personalization.applyAnswers(
        {
          agentName,
          userName,
          preferredAddress: userName,
          preferredTone,
          primaryLanguage: activeLocale,
        },
        { completeBootstrap: true },
      );

      this.writeState({
        ...state,
        step: 'completed',
        preferredTone,
        locale: activeLocale,
        updatedAt: new Date().toISOString(),
      });

      return {
        handled: true,
        finished: true,
        reply: interpolate(catalog.identitySet, {
          agentName,
          userName,
          preferredTone: localizedTone,
        }),
      };
    }

    return { handled: false, finished: true };
  }

  private sanitizeSegment(value: string): string {
    return String(value || '')
      .trim()
      .replace(/[^A-Za-z0-9._-]+/g, '_') || 'default';
  }

  private stateFilePath(scopeKey: string): string {
    const safeFile = scopeKey.replace(/[^A-Za-z0-9._-]+/g, '_');
    return path.join(this.stateDir, `${safeFile}.json`);
  }

  private readState(scopeKey: string): RitualState | null {
    const target = this.stateFilePath(scopeKey);
    if (!fs.existsSync(target)) {
      return null;
    }
    try {
      const raw = fs.readFileSync(target, 'utf8');
      return JSON.parse(raw) as RitualState;
    } catch {
      return null;
    }
  }

  private writeState(state: RitualState): void {
    fs.mkdirSync(this.stateDir, { recursive: true });
    fs.writeFileSync(this.stateFilePath(state.scopeKey), JSON.stringify(state, null, 2), 'utf8');
  }
}
