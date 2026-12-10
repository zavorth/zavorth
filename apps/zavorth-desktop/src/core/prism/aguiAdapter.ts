import {
  parsePrismBlockTree,
  type PrismBlockNode,
  type PrismBlockTreeDocument,
} from './prismBlockSchema';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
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
    case 'STATE_SNAPSHOT':
    case 'STATE_DELTA': {
      const snapshot = isRecord(raw.snapshot)
        ? raw.snapshot
        : isRecord(raw.delta)
          ? raw.delta
          : null;
      if (!snapshot) return null;
      const metrics: PrismBlockNode[] = Object.entries(snapshot)
        .slice(0, 6)
        .map(([key, val]) => ({
          type: 'metric',
          label: key,
          value:
            typeof val === 'string' || typeof val === 'number'
              ? val
              : JSON.stringify(val),
        }));
      return metrics.length > 0
        ? { type: 'grid', columns: 2, children: metrics }
        : null;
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
 * Translates a single AG-UI / CopilotKit protocol event into a native
 * sovereign `PrismBlockTreeDocument`.
 */
export function translateAgUiEventToPrismTree(raw: unknown): PrismBlockTreeDocument | null {
  const node = translateSingleAgUiEvent(raw, 0);
  if (!node) return null;
  const doc = parsePrismBlockTree({ blocks: [node] });
  return doc.blocks.length > 0 ? doc : null;
}

/**
 * Translates a stream/array of AG-UI / CopilotKit protocol events into a single
 * composed `PrismBlockTreeDocument`.
 */
export function translateAgUiStreamToPrismTree(
  events: readonly unknown[],
): PrismBlockTreeDocument | null {
  if (!Array.isArray(events) || events.length === 0) return null;
  const children = events
    .map((evt, idx) => translateSingleAgUiEvent(evt, idx))
    .filter((node): node is PrismBlockNode => node !== null);
  if (children.length === 0) return null;
  const doc = parsePrismBlockTree({
    blocks: [{ type: 'stack', direction: 'vertical', children }],
  });
  return doc.blocks.length > 0 ? doc : null;
}
