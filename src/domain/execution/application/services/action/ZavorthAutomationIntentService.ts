import { safeParseInt } from '../../../../../ai-gateway/shared/utils/safeParseInt.js';
import {
  parseNaturalSchedule,
  parseNaturalScheduleAsync,
  type NaturalScheduleParseResult,
} from '../scheduling/NaturalScheduleParser.js';
import { isScheduleResolutionError } from '../scheduling/ScheduleResolutionError.js';
import { CHANNEL_IDS } from '../../../../channels/catalog/ChannelIdentifiers.js';

export type ZavorthAutomationIntentPlan = {
  intentText: string;
  prompt: string;
  schedule: string | null;
  scheduleLabel: string | null;
  delivery: typeof CHANNEL_IDS.telegram | 'app' | 'email' | 'webhook';
  deliveryTarget: string | null;
  posture: 'ready' | 'needs_schedule' | 'needs_prompt';
  summary: string;
  reasons: string[];
};

export class ZavorthAutomationIntentService {
  public buildPlan(input: {
    intentText: string;
    promptText?: string | null;
    scheduleText?: string | null;
    delivery?: typeof CHANNEL_IDS.telegram | 'app' | 'email' | 'webhook' | null;
    deliveryTarget?: string | null;
    defaultDelivery?: typeof CHANNEL_IDS.telegram | 'app' | 'email' | 'webhook' | null;
  }): ZavorthAutomationIntentPlan {
    const parsedSchedule = parseNaturalSchedule(String(input.scheduleText || '').trim());
    return this.buildPlanFromParsedSchedule(input, parsedSchedule);
  }

  public async buildPlanAsync(input: {
    intentText: string;
    promptText?: string | null;
    scheduleText?: string | null;
    delivery?: typeof CHANNEL_IDS.telegram | 'app' | 'email' | 'webhook' | null;
    deliveryTarget?: string | null;
    defaultDelivery?: typeof CHANNEL_IDS.telegram | 'app' | 'email' | 'webhook' | null;
  }): Promise<ZavorthAutomationIntentPlan> {
    let parsedSchedule: NaturalScheduleParseResult | null;
    try {
      parsedSchedule = await parseNaturalScheduleAsync(String(input.scheduleText || '').trim());
    } catch (error: unknown) {
      if (!isScheduleResolutionError(error)) throw error;
      parsedSchedule = null;
    }
    return this.buildPlanFromParsedSchedule(input, parsedSchedule);
  }

  private buildPlanFromParsedSchedule(
    input: {
      intentText: string;
      promptText?: string | null;
      scheduleText?: string | null;
      delivery?: typeof CHANNEL_IDS.telegram | 'app' | 'email' | 'webhook' | null;
      deliveryTarget?: string | null;
      defaultDelivery?: typeof CHANNEL_IDS.telegram | 'app' | 'email' | 'webhook' | null;
    },
    parsedSchedule: NaturalScheduleParseResult | null,
  ): ZavorthAutomationIntentPlan {
    const original = String(input.intentText || '').trim();
    const defaultDelivery = this.normalizeDelivery(input.defaultDelivery) || 'app';

    if (!original && !input.promptText && !parsedSchedule) {
      return {
        intentText: '',
        prompt: '',
        schedule: null,
        scheduleLabel: null,
        delivery: this.normalizeDelivery(input.delivery) || defaultDelivery,
        deliveryTarget: String(input.deliveryTarget || '').trim() || null,
        posture: 'needs_prompt',
        summary: 'Missing description of what the automation should do.',
        reasons: ['Tell me the frequency and task. Example: "every day at 9am check my channels".'],
      };
    }

    const extractedDelivery = this.extractDelivery(original, defaultDelivery);
    const extractedSchedule = parsedSchedule
      ? {
          normalized: parsedSchedule.normalized,
          label: parsedSchedule.label,
          remainingText: extractedDelivery.remainingText,
        }
      : this.extractSchedule(extractedDelivery.remainingText);

    const prompt = String(input.promptText || '').trim() || this.cleanupPrompt(extractedSchedule.remainingText);
    const delivery = this.normalizeDelivery(input.delivery) || extractedDelivery.delivery;
    const deliveryTarget = String(input.deliveryTarget || '').trim() || extractedDelivery.target;
    const reasons: string[] = [];

    if (!prompt) {
      reasons.push('Missing description of what the automation should do.');
    }
    if (!extractedSchedule.normalized) {
      reasons.push('Missing canonical schedule. Provide a stable JSON schedule or connect the schedule intent resolver so natural language can be converted before persistence.');
    }

    const posture =
      !prompt ? 'needs_prompt' : (!extractedSchedule.normalized ? 'needs_schedule' : 'ready');
    const summary =
      posture === 'ready' && extractedSchedule.normalized
        ? `Automation ready: ${extractedSchedule.label} -> ${prompt}${delivery === 'app' ? ' in app' : ` via ${delivery}`}.`
        : reasons[0] || 'More details are required to create the automation.';

    return {
      intentText: original,
      prompt,
      schedule: extractedSchedule.normalized,
      scheduleLabel: extractedSchedule.label,
      delivery,
      deliveryTarget,
      posture,
      summary,
      reasons,
    };
  }

  private extractDelivery(
    text: string,
    fallback: typeof CHANNEL_IDS.telegram | 'app' | 'email' | 'webhook',
  ): {
    delivery: typeof CHANNEL_IDS.telegram | 'app' | 'email' | 'webhook';
    target: string | null;
    remainingText: string;
  } {
    let remainingText = String(text || '').trim();
    let delivery = fallback;
    let target: string | null = null;

    const webhookTarget = remainingText.match(/(?:para|via|to)(?:\s+webhook)?\s+(https?:\/\/\S+)/iu);
    if (/webhook/iu.test(remainingText)) {
      delivery = 'webhook';
      target = webhookTarget ? webhookTarget[1].trim() : null;
      remainingText = remainingText.replace(/(?:por|via|no?|in|by)\s+webhook/giu, ' ');
      if (webhookTarget) {
        remainingText = remainingText.replace(webhookTarget[1], ' ');
      }
    } else if (/(?:por|via|no?|in|by)\s+email/iu.test(remainingText)) {
      delivery = 'email';
      const emailTarget = remainingText.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/iu);
      target = emailTarget ? emailTarget[0].trim() : null;
      remainingText = remainingText.replace(/(?:por|via|no?|in|by)\s+email/giu, ' ');
      if (emailTarget) {
        remainingText = remainingText.replace(emailTarget[0], ' ');
      }
    } else if (/(?:por|via|no?|in|by)\s+telegram/iu.test(remainingText)) {
      delivery = CHANNEL_IDS.telegram;
      remainingText = remainingText.replace(/(?:por|via|no?|in|by)\s+telegram/giu, ' ');
    } else if (/(?:por|via|no?|in|by)\s+(?:app|zavorthControl)/iu.test(remainingText)) {
      delivery = 'app';
      remainingText = remainingText.replace(/(?:por|via|no?|in|by)\s+(?:app|zavorthControl)/giu, ' ');
    }

    return {
      delivery,
      target,
      remainingText: remainingText.replace(/\s+/gu, ' ').trim(),
    };
  }

  private extractSchedule(text: string): {
    normalized: string | null;
    label: string | null;
    remainingText: string;
  } {
    let remainingText = String(text || '').trim();

    const dailyMatch = remainingText.match(
      /(?:todo\s+dia|todos\s+os\s+dias|every\s+day)\s*(?:as|às|at)?\s*(\d{1,2})(?::(\d{2}))?\s*h?/iu,
    );
    if (dailyMatch) {
      const hour = safeParseInt(dailyMatch[1], 0);
      const minute = safeParseInt(dailyMatch[2], 0);
      const hh = String(hour).padStart(2, '0');
      const mm = String(minute).padStart(2, '0');
      remainingText = remainingText.replace(dailyMatch[0], ' ').replace(/\s+/gu, ' ').trim();
      return {
        normalized: `daily ${hh}:${mm}`,
        label: `daily at ${hh}:${mm}`,
        remainingText,
      };
    }

    const intervalPt = remainingText.match(/a\s+cada\s+(\d+)\s*([mh])/iu);
    if (intervalPt) {
      const amount = safeParseInt(intervalPt[1], 1);
      const unit = intervalPt[2].toLowerCase();
      remainingText = remainingText.replace(intervalPt[0], ' ').replace(/\s+/gu, ' ').trim();
      return {
        normalized: `every ${amount}${unit}`,
        label: unit === 'm' ? `every ${amount} minute(s)` : `every ${amount} hour(s)`,
        remainingText,
      };
    }

    const intervalEn = remainingText.match(/every\s+(\d+)\s*([mh])/iu);
    if (intervalEn) {
      const amount = safeParseInt(intervalEn[1], 1);
      const unit = intervalEn[2].toLowerCase();
      remainingText = remainingText.replace(intervalEn[0], ' ').replace(/\s+/gu, ' ').trim();
      return {
        normalized: `every ${amount}${unit}`,
        label: unit === 'm' ? `every ${amount} minute(s)` : `every ${amount} hour(s)`,
        remainingText,
      };
    }

    return {
      normalized: null,
      label: null,
      remainingText,
    };
  }

  private cleanupPrompt(text: string): string {
    return String(text || '')
      .replace(/^(agende|crie\s+uma?\s+automacao\s+para|automatize|schedule)\s+/iu, '')
      .replace(/\s+/gu, ' ')
      .trim();
  }

  private normalizeDelivery(
    value: unknown,
  ): typeof CHANNEL_IDS.telegram | 'app' | 'email' | 'webhook' | null {
    const normalized = String(value || '').trim().toLowerCase();
    if (normalized === CHANNEL_IDS.telegram || normalized === 'app' || normalized === 'email' || normalized === 'webhook') {
      return normalized;
    }
    return null;
  }
}
