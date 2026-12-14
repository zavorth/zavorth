import type { PreviewActAction, PreviewActVerb } from './previewActEngine.js';
import { resolvePreviewActTarget } from './previewActTargets.js';

/**
 * `preview.act` server request: the agent asks the live preview pane to look
 * at or interact with the page. The handler stays thin — parse the wire
 * action, resolve a registered pane, run the driver, answer with structured
 * data. No pane means an honest refusal, never a silent success.
 */

const VERB_ALIASES: Readonly<Record<string, PreviewActVerb>> = {
  elements: 'elements',
  inventory: 'elements',
  survey: 'elements',
  click: 'click',
  hover: 'hover',
  type: 'type',
  fill: 'type',
  press: 'press',
  key: 'press',
  scroll: 'scroll',
  focus: 'focus',
  back: 'back',
  forward: 'forward',
  reload: 'reload',
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function readString(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function readNumber(record: Record<string, unknown>, key: string): number | undefined {
  const value = record[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

export function parsePreviewActAction(params: unknown): {
  readonly action: PreviewActAction;
  readonly surfaceId?: string;
} | null {
  const record = asRecord(params);
  const rawAction = readString(record, 'action');
  const verb = rawAction ? VERB_ALIASES[rawAction.toLowerCase()] : undefined;
  if (!verb) return null;

  const handle = readString(record, 'ref') ?? readString(record, 'handle');
  const selector = readString(record, 'selector');
  const text = readString(record, 'text');
  const key = readString(record, 'key');
  const to = readString(record, 'to');
  const surfaceId = surfaceIdOf(record);

  const action: PreviewActAction = {
    verb,
    ...(handle ? { handle } : {}),
    ...(selector ? { selector } : {}),
    ...(text ? { text } : {}),
    ...(key ? { key } : {}),
    ...(record.full === true ? { full: true } : {}),
  };

  let resolvedAction = action;
  if (verb === 'scroll') {
    const amount = readNumber(record, 'amount') ?? 600;
    const deltaY = to === 'top' ? -100_000 : to === 'bottom' ? 100_000 : amount;
    const scrollTarget =
      to && to !== 'top' && to !== 'bottom' && !handle && !selector ? { handle: to } : {};
    resolvedAction = { ...action, ...scrollTarget, deltaY };
  }

  return { action: resolvedAction, ...(surfaceId ? { surfaceId } : {}) };
}

function surfaceIdOf(record: Record<string, unknown>): string | undefined {
  return readString(record, 'surfaceId') ?? readString(record, 'paneId');
}

export interface PreviewActServerResult {
  readonly ok: boolean;
  readonly error?: string;
  readonly [key: string]: unknown;
}

export async function handlePreviewActServerRequest(params: unknown): Promise<PreviewActServerResult> {
  const parsed = parsePreviewActAction(params);
  if (!parsed) {
    return { ok: false, error: 'unsupported-action' };
  }

  const target = resolvePreviewActTarget(parsed.surfaceId);
  if (!target) {
    return { ok: false, error: 'no-live-preview' };
  }

  try {
    const result = await target.driver.run(parsed.action);
    return { ...result };
  } catch (error) {
    return {
      ok: false,
      error: 'preview-act-failed',
      message: error instanceof Error ? error.message : String(error),
    };
  }
}
