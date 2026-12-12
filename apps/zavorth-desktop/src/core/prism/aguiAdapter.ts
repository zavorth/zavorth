import {
  parsePrismBlockTree,
  type PrismBlockNode,
  type PrismBlockTreeDocument,
} from './prismBlockSchema';

export interface AgUiJsonPatchOperation {
  readonly op: 'add' | 'replace' | 'remove';
  readonly path: string;
  readonly value?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizePatchKey(path: string): string {
  return path.replace(/^\/+/, '').replace(/\//g, '.').trim();
}

export function isJsonPatchArray(value: unknown): value is readonly AgUiJsonPatchOperation[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        isRecord(item) &&
        (item.op === 'add' || item.op === 'replace' || item.op === 'remove') &&
        typeof item.path === 'string',
    )
  );
}

export function applyJsonPatchToState(
  base: Readonly<Record<string, unknown>>,
  ops: readonly AgUiJsonPatchOperation[],
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...base };
  for (const op of ops) {
    const key = normalizePatchKey(op.path);
    if (!key) continue;
    if (op.op === 'remove') {
      delete next[key];
    } else {
      next[key] = op.value;
    }
  }
  return next;
}

export function buildMetricsFromStateRecord(
  record: Readonly<Record<string, unknown>>,
): PrismBlockNode | null {
  const metrics: PrismBlockNode[] = Object.entries(record)
    .slice(0, 6)
    .map(([key, val]) => ({
      type: 'metric',
      label: key,
      value:
        typeof val === 'string' || typeof val === 'number'
          ? val
          : JSON.stringify(val),
    }));
  return metrics.length > 0 ? { type: 'grid', columns: 2, children: metrics } : null;
}

function extractPrimitiveState(
  record: Readonly<Record<string, unknown>>,
): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const [key, val] of Object.entries(record)) {
    if (typeof val === 'string' || typeof val === 'number') {
      out[key] = val;
    }
  }
  return out;
}

function translateSingleAgUiEvent(raw: unknown, indexHint: number): PrismBlockNode | null {
  if (!isRecord(raw)) return null;
  const eventType = String(raw.type ?? raw.event ?? '').trim().toUpperCase();

  switch (eventType) {
    case 'TEXT_MESSAGE_CONTENT':
    case 'TEXT_MESSAGE_CHUNK': {
      const content = String(raw.delta ?? raw.content ?? '').trim();
      return content ? { type: 'text', content, tone: 'primary' } : null;
    }
    case 'TOOL_CALL_START':
    case 'TOOL_CALL_ARGS': {
      const toolName = String(raw.toolCallName ?? raw.name ?? 'tool').trim();
      return {
        type: 'badge',
        text: toolName,
        tone: 'accent',
      };
    }
    case 'TOOL_CALL_RESULT': {
      const result = raw.result ?? raw.content;
      if (isRecord(result)) {
        const directTree = parsePrismBlockTree(result);
        if (directTree.blocks.length > 0) {
          return { type: 'stack', direction: 'vertical', children: directTree.blocks };
        }
        const summary = JSON.stringify(result);
        return { type: 'text', content: summary, tone: 'muted' };
      }
      const text = String(result ?? '').trim();
      return text ? { type: 'text', content: text, tone: 'primary' } : null;
    }
    case 'STATE_SNAPSHOT': {
      const snapshot = isRecord(raw.snapshot) ? raw.snapshot : null;
      return snapshot ? buildMetricsFromStateRecord(snapshot) : null;
    }
    case 'STATE_DELTA': {
      if (isJsonPatchArray(raw.delta)) {
        const patched = applyJsonPatchToState({}, raw.delta);
        return buildMetricsFromStateRecord(patched);
      }
      if (isRecord(raw.delta)) {
        return buildMetricsFromStateRecord(raw.delta);
      }
      return null;
    }
    case 'CUSTOM': {
      const payload = isRecord(raw.value) ? raw.value : raw;
      const direct = parsePrismBlockTree(payload);
      if (direct.blocks.length > 0) {
        return { type: 'stack', direction: 'vertical', children: direct.blocks };
      }
      const title = String(raw.name ?? `Event ${indexHint + 1}`).trim();
      return { type: 'badge', text: title, tone: 'neutral' };
    }
    default:
      return null;
  }
}

/**
 * Translates a single AG-UI / CopilotKit protocol event (including RFC 6902
 * STATE_DELTA JSON Patch arrays) into a native sovereign `PrismBlockTreeDocument`.
 */
export function translateAgUiEventToPrismTree(raw: unknown): PrismBlockTreeDocument | null {
  const node = translateSingleAgUiEvent(raw, 0);
  if (!node) return null;
  const doc = parsePrismBlockTree({ blocks: [node] });
  return doc.blocks.length > 0 ? doc : null;
}

/**
 * Translates a stream/array of AG-UI / CopilotKit protocol events into a single
 * composed `PrismBlockTreeDocument`, folding sequential TEXT_MESSAGE_CONTENT
 * deltas and applying RFC 6902 STATE_DELTA patches onto STATE_SNAPSHOT.
 */
export function translateAgUiStreamToPrismTree(
  events: readonly unknown[],
): PrismBlockTreeDocument | null {
  if (!Array.isArray(events) || events.length === 0) return null;

  const children: PrismBlockNode[] = [];
  let accumulatedState: Record<string, unknown> = {};
  let hasStateEvents = false;
  let textBuffer = '';

  const flushTextBuffer = (): void => {
    const trimmed = textBuffer.trim();
    if (trimmed) {
      children.push({ type: 'text', content: trimmed, tone: 'primary' });
    }
    textBuffer = '';
  };

  for (let idx = 0; idx < events.length; idx += 1) {
    const evt = events[idx];
    if (!isRecord(evt)) continue;
    const eventType = String(evt.type ?? evt.event ?? '').trim().toUpperCase();

    if (eventType === 'TEXT_MESSAGE_CONTENT' || eventType === 'TEXT_MESSAGE_CHUNK') {
      const chunk = String(evt.delta ?? evt.content ?? '');
      if (chunk) {
        textBuffer += chunk;
      }
      continue;
    }

    flushTextBuffer();

    if (eventType === 'STATE_SNAPSHOT' && isRecord(evt.snapshot)) {
      accumulatedState = { ...evt.snapshot };
      hasStateEvents = true;
      continue;
    }

    if (eventType === 'STATE_DELTA') {
      if (isJsonPatchArray(evt.delta)) {
        accumulatedState = applyJsonPatchToState(accumulatedState, evt.delta);
        hasStateEvents = true;
        continue;
      }
      if (isRecord(evt.delta)) {
        accumulatedState = { ...accumulatedState, ...evt.delta };
        hasStateEvents = true;
        continue;
      }
    }

    const node = translateSingleAgUiEvent(evt, idx);
    if (node) {
      children.push(node);
    }
  }

  flushTextBuffer();

  if (hasStateEvents) {
    const metricsGrid = buildMetricsFromStateRecord(accumulatedState);
    if (metricsGrid) {
      children.unshift(metricsGrid);
    }
  }

  if (children.length === 0) return null;

  const doc = parsePrismBlockTree({
    initialState: extractPrimitiveState(accumulatedState),
    blocks: [{ type: 'stack', direction: 'vertical', children }],
  });
  return doc.blocks.length > 0 ? doc : null;
}
