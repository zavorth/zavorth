/**
 * ActionAuditTool — native safe tool for deterministic inspection of the
 * durable causal event trail: reads a session's persisted events from the
 * SQLite journal ordered by sequenceId, with cursor pagination and exact
 * event-type filtering (e.g. 'terminal.spawned',
 * 'agent-control.action.compensated').
 *
 * Implements the canonical IZavorthTool contract with a strict Zod schema.
 * Category note: the canonical ToolCategory union ('OS' | 'IOT' | 'WEB' |
 * 'INTERNAL') has no 'AUDIT' member; INTERNAL is the semantic match, and
 * adding 'AUDIT' belongs to the tool-runtime lane's contract scope.
 */

import { z } from 'zod';
import type {
  IZavorthTool,
  ToolExecutionResult,
} from '../../ecosystem/tool-runtime/types/IZavorthTool.js';
import type { SqliteEventJournal } from '../SqliteEventJournal.js';
import { extractSessionId } from './ProcessControlTool.js';

export const actionAuditSchema = z.object({
  sessionId: z
    .string()
    .min(1)
    .optional()
    .describe('Session whose causal event trail to inspect. Defaults to the active session from the execution context.'),
  cursor: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Starting sequenceId for the replay (0 or omitted replays from the beginning of the retained history).'),
  limit: z
    .number()
    .int()
    .positive()
    .max(200)
    .default(50)
    .describe('Maximum number of events returned (default 50, maximum 200).'),
  eventType: z
    .string()
    .min(1)
    .optional()
    .describe("Optional exact event type filter (e.g. 'terminal.spawned', 'agent-control.action.compensated')."),
  naturalQuery: z
    .string()
    .min(1)
    .optional()
    .describe('Optional natural-language audit query translated into structured event filters.'),
});

export interface TranslatedAuditFilter {
  readonly eventType?: string;
  readonly limit?: number;
}

export type NaturalAuditQueryTranslator = (
  query: string,
) => TranslatedAuditFilter | Promise<TranslatedAuditFilter>;

export interface ActionAuditToolOptions {
  journal: SqliteEventJournal;
  naturalQueryTranslator?: NaturalAuditQueryTranslator;
}

export class ActionAuditTool implements IZavorthTool {
  public readonly name = 'action.audit';
  public readonly description =
    'Reads the durable causal event trail of a session from the SQLite journal, ordered by sequenceId, '
    + 'with cursor pagination and event-type filtering. Useful to inspect compensated actions, terminal '
    + 'lifecycle history and recent governance events.';

  public readonly schema = actionAuditSchema;
  public readonly category = 'INTERNAL' as const;
  /** Closed danger typing: read-only audit over persisted events. */
  public readonly dangerLevel = 'safe' as const;
  public readonly requiresPermission = false;

  private readonly journal: SqliteEventJournal;
  private readonly naturalQueryTranslator?: NaturalAuditQueryTranslator;

  constructor(options: ActionAuditToolOptions) {
    this.journal = options.journal;
    this.naturalQueryTranslator = options.naturalQueryTranslator;
  }

  public async execute(
    params: Record<string, unknown>,
    context?: Record<string, unknown>,
  ): Promise<ToolExecutionResult> {
    const parsed = actionAuditSchema.safeParse(params);
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues.map((issue) => issue.message).join('; ') };
    }
    const sessionId = parsed.data.sessionId ?? extractSessionId(context);
    if (!sessionId) {
      return {
        success: false,
        error: 'A sessionId must be provided in the parameters or the execution context.',
      };
    }

    let translatedFilter: TranslatedAuditFilter | null = null;
    if (parsed.data.naturalQuery && this.naturalQueryTranslator) {
      translatedFilter = await this.naturalQueryTranslator(parsed.data.naturalQuery);
    }

    const effectiveEventType = parsed.data.eventType ?? translatedFilter?.eventType;
    const effectiveLimit = translatedFilter?.limit ?? parsed.data.limit;
    const hasManualOverrideDivergence = Boolean(
      parsed.data.naturalQuery &&
        translatedFilter?.eventType &&
        parsed.data.eventType &&
        parsed.data.eventType !== translatedFilter.eventType,
    );

    const cursor = parsed.data.cursor ?? 0;
    const events = this.journal.getEventsAfter(sessionId, cursor, {
      limit: effectiveLimit,
      eventType: effectiveEventType,
    });

    return {
      success: true,
      data: {
        sessionId,
        cursor,
        eventType: effectiveEventType ?? null,
        translatedFilter,
        hasManualOverrideDivergence,
        divergenceWarning: hasManualOverrideDivergence
          ? `Manual eventType "${parsed.data.eventType}" overrides translated filter "${translatedFilter?.eventType}".`
          : null,
        count: events.length,
        events,
      },
    };
  }
}
