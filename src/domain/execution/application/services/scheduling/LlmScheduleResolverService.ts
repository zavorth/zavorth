type ChatMessage = import('../../../../providers/domain/ports/ILanguageModelProvider.js').ChatMessage;
type LlmRuntimeService = import('../../../../providers/infrastructure/llm/LlmRuntimeService.js').LlmRuntimeService;
import type { LlmScheduleIntentResolver, NaturalScheduleParseResult } from './NaturalScheduleParser.js';
import { parseCanonicalSchedule } from './NaturalScheduleParser.js';
import { ScheduleResolutionError } from './ScheduleResolutionError.js';

export type ScheduleResolverLlmRuntime = Pick<LlmRuntimeService, 'chat'>;

export type LlmScheduleResolverOptions = {
  llmRuntime: ScheduleResolverLlmRuntime;
  maxAttempts?: number;
};

const SYSTEM_PROMPT = [
  'You convert a schedule request into exactly one JSON object and nothing else.',
  'Supported kinds and their fields:',
  '- {"kind":"interval","intervalMs":<positive number of milliseconds>}',
  '- {"kind":"calendar_day","targetHour":<0-23>,"targetMinute":<0-59>}',
  '- {"kind":"calendar_week","targetWeekday":<0-6, 0=Sunday>,"targetHour":<0-23>,"targetMinute":<0-59>}',
  '- {"kind":"cron","cron":"<standard 5-field cron: minute hour day-of-month month day-of-week>"}',
  '- {"kind":"one_shot","targetTimestamp":"<ISO-8601 timestamp>"}',
  'Add "timezone":"<IANA timezone>" (for example "America/Sao_Paulo") whenever the request states a timezone or refers to local clock times in a specific place; omit it otherwise.',
  'Never translate, guess, or echo prose. If the request cannot be expressed with these kinds, reply with the single word: UNSUPPORTED.',
].join('\n');

function buildUserPrompt(userRequest: string, correction?: string): string {
  const lines = [`Schedule request: ${userRequest}`];
  if (correction) {
    lines.push(`Your previous reply was invalid: ${correction}`);
    lines.push('Reply again with a single corrected JSON object only.');
  }
  return lines.join('\n');
}

function extractJsonCandidate(text: string): string {
  const trimmed = String(text || '').trim();
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start >= 0 && end > start) {
    return trimmed.slice(start, end + 1);
  }
  return trimmed;
}

export class LlmScheduleResolverService implements LlmScheduleIntentResolver {
  private readonly llmRuntime: ScheduleResolverLlmRuntime;
  private readonly maxAttempts: number;

  constructor(options: LlmScheduleResolverOptions) {
    this.llmRuntime = options.llmRuntime;
    this.maxAttempts = Math.max(1, Math.min(3, options.maxAttempts ?? 2));
  }

  public async resolveScheduleIntent(userPrompt: string): Promise<NaturalScheduleParseResult | null> {
    const request = String(userPrompt || '').trim();
    if (!request) {
      throw new ScheduleResolutionError('unresolved', userPrompt, 'Schedule text is empty.');
    }

    const messages: ChatMessage[] = [{ role: 'system', content: SYSTEM_PROMPT }];
    let lastCorrection: string | undefined;

    for (let attempt = 0; attempt < this.maxAttempts; attempt += 1) {
      messages.push({ role: 'user', content: buildUserPrompt(request, lastCorrection) });

      let reply: string;
      try {
        const response = await this.llmRuntime.chat(messages, undefined, { allowFallback: true });
        reply = typeof response.content === 'string' ? response.content : '';
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        throw new ScheduleResolutionError('llm-unavailable', userPrompt, `No model could resolve the schedule: ${message}`);
      }

      messages.push({ role: 'assistant', content: reply });

      const candidate = extractJsonCandidate(reply);
      if (candidate.toUpperCase() === 'UNSUPPORTED') {
        throw new ScheduleResolutionError(
          'unresolved',
          userPrompt,
          'The request cannot be expressed as a supported schedule (interval, calendar_day, calendar_week, cron, one_shot).',
        );
      }

      const parsed = parseCanonicalSchedule(candidate);
      if (parsed) return parsed;

      lastCorrection = 'expected one JSON object matching a supported schedule kind, got unparseable output';
    }

    throw new ScheduleResolutionError('llm-invalid-output', userPrompt);
  }
}
