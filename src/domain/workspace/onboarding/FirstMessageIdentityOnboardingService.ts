import fs from 'fs';
import path from 'path';
import type { FirstRunPersonalizationService } from '../../../application/services/FirstRunPersonalizationService.js';

export type FirstMessageIdentitySurface = 'telegram' | 'cli' | 'web' | 'desktop' | string;

export interface FirstMessageIdentityOnboardingServiceOptions {
  projectRoot: string;
  personalization: FirstRunPersonalizationService;
  stateDir?: string;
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
  agentName?: string;
  userName?: string;
  preferredTone?: string;
  updatedAt: string;
}

const CURRENT_USER_MESSAGE_MARKER = 'CURRENT USER MESSAGE:';

const TONE_CHOICES: Record<string, string> = {
  '1': 'casual',
  casual: 'casual',
  '2': 'professional',
  professional: 'professional',
  '3': 'friendly',
  friendly: 'friendly',
  '4': 'technical',
  technical: 'technical',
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

  constructor(options: FirstMessageIdentityOnboardingServiceOptions) {
    this.projectRoot = options.projectRoot;
    this.personalization = options.personalization;
    this.stateDir =
      options.stateDir ||
      path.join(this.projectRoot, '.zavorth', 'onboarding', 'first-message-identity');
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

    if (!state) {
      this.writeState({
        scopeKey: input.scopeKey,
        surface: String(input.surface || 'default'),
        step: 'awaiting_agent_name',
        updatedAt: new Date().toISOString(),
      });
      return {
        handled: true,
        finished: false,
        reply:
          'Welcome to Zavorth! Before we begin, what would you like to call me (your agent name)?',
      };
    }

    if (state.step === 'awaiting_agent_name') {
      const agentName = cleanMessage || 'Zavorth';
      this.writeState({
        ...state,
        step: 'awaiting_user_name',
        agentName,
        updatedAt: new Date().toISOString(),
      });
      return {
        handled: true,
        finished: false,
        reply: `Great, I will go by ${agentName}. What should I call you?`,
      };
    }

    if (state.step === 'awaiting_user_name') {
      const userName = cleanMessage || 'Operator';
      this.writeState({
        ...state,
        step: 'awaiting_tone',
        userName,
        updatedAt: new Date().toISOString(),
      });
      return {
        handled: true,
        finished: false,
        reply: [
          `Nice to meet you, ${userName}. Which tone should I use by default?`,
          '1. Casual',
          '2. Professional',
          '3. Friendly',
          '4. Technical',
        ].join('\n'),
      };
    }

    if (state.step === 'awaiting_tone') {
      const normalizedChoice = cleanMessage.toLowerCase().trim();
      const preferredTone = TONE_CHOICES[normalizedChoice] || normalizedChoice || 'friendly';
      const agentName = state.agentName || 'Zavorth';
      const userName = state.userName || 'Operator';

      this.personalization.applyAnswers(
        {
          agentName,
          userName,
          preferredAddress: userName,
          preferredTone,
        },
        { completeBootstrap: true },
      );

      this.writeState({
        ...state,
        step: 'completed',
        preferredTone,
        updatedAt: new Date().toISOString(),
      });

      return {
        handled: true,
        finished: true,
        reply: `Identity set! I am ${agentName}, addressing you as ${userName} with a ${preferredTone} tone.`,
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
