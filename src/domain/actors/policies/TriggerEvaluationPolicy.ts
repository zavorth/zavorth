export type TriggerMode = 'always' | 'native' | 'custom' | 'never';
export type TriggerPosition = 'anywhere' | 'prefix';

export interface TriggerPolicy {
  readonly mode: TriggerMode;
  readonly triggers: readonly string[];
  readonly position: TriggerPosition;
  readonly caseSensitive: boolean;
  readonly stripTrigger: boolean;
  readonly applyEveryMessage: boolean;
}

export interface TriggerEvaluationInput {
  readonly text: string;
  readonly policy: TriggerPolicy;
  readonly isSelf?: boolean;
  readonly isOtherBot?: boolean;
  readonly isDirectMessage?: boolean;
}

export interface TriggerEvaluationResult {
  readonly shouldTrigger: boolean;
  readonly matchedTrigger: string | null;
  readonly processedText: string;
  readonly reason: string;
}

export class TriggerEvaluationPolicy {
  public static evaluate(input: TriggerEvaluationInput): TriggerEvaluationResult {
    const rawText = input.text ?? '';
    const trimmedText = rawText.trim();

    // Anti-loop safety: ignore messages from self or other bots
    if (input.isSelf) {
      return {
        shouldTrigger: false,
        matchedTrigger: null,
        processedText: rawText,
        reason: 'Anti-loop: ignored message sent by self.',
      };
    }

    if (input.isOtherBot) {
      return {
        shouldTrigger: false,
        matchedTrigger: null,
        processedText: rawText,
        reason: 'Anti-loop: ignored message sent by another bot.',
      };
    }

    if (input.policy.mode === 'never') {
      return {
        shouldTrigger: false,
        matchedTrigger: null,
        processedText: rawText,
        reason: 'Trigger mode is set to never.',
      };
    }

    // Direct messages trigger unconditionally under native or always modes
    if (input.isDirectMessage && (input.policy.mode === 'native' || input.policy.mode === 'always')) {
      return {
        shouldTrigger: true,
        matchedTrigger: null,
        processedText: rawText,
        reason: 'Direct message triggers automatically in native/always mode.',
      };
    }

    if (input.policy.mode === 'always') {
      return {
        shouldTrigger: true,
        matchedTrigger: null,
        processedText: rawText,
        reason: 'Trigger mode is set to always.',
      };
    }

    if (input.policy.triggers.length === 0) {
      return {
        shouldTrigger: false,
        matchedTrigger: null,
        processedText: rawText,
        reason: 'No triggers defined for custom/native matching.',
      };
    }

    const comparisonText = input.policy.caseSensitive ? trimmedText : trimmedText.toLowerCase();

    for (const rawTrigger of input.policy.triggers) {
      const trigger = String(rawTrigger || '').trim();
      if (!trigger) {
        continue;
      }

      const comparisonTrigger = input.policy.caseSensitive ? trigger : trigger.toLowerCase();

      if (input.policy.position === 'prefix') {
        if (comparisonText.startsWith(comparisonTrigger)) {
          let processedText = rawText;
          if (input.policy.stripTrigger) {
            // Find where the trigger ends in rawText and strip it
            const startIdx = input.policy.caseSensitive
              ? rawText.indexOf(trigger)
              : rawText.toLowerCase().indexOf(comparisonTrigger);
            if (startIdx !== -1) {
              const before = rawText.slice(0, startIdx);
              const after = rawText.slice(startIdx + trigger.length);
              processedText = (before + after).trim();
            }
          }
          return {
            shouldTrigger: true,
            matchedTrigger: trigger,
            processedText,
            reason: `Matched prefix trigger: "${trigger}".`,
          };
        }
      } else {
        // Anywhere in text
        const foundIndex = comparisonText.indexOf(comparisonTrigger);
        if (foundIndex !== -1) {
          let processedText = rawText;
          if (input.policy.stripTrigger) {
            const startIdx = input.policy.caseSensitive
              ? rawText.indexOf(trigger)
              : rawText.toLowerCase().indexOf(comparisonTrigger);
            if (startIdx !== -1) {
              const before = rawText.slice(0, startIdx);
              const after = rawText.slice(startIdx + trigger.length);
              processedText = (before + after).trim();
            }
          }
          return {
            shouldTrigger: true,
            matchedTrigger: trigger,
            processedText,
            reason: `Matched inline trigger: "${trigger}".`,
          };
        }
      }
    }

    return {
      shouldTrigger: false,
      matchedTrigger: null,
      processedText: rawText,
      reason: 'No matching triggers found in text.',
    };
  }
}
