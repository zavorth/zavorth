import {
  parsePrismBlockTree,
  type PrismBlockNode,
  type PrismBlockTreeDocument,
} from './prismBlockSchema';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function splitCallArgs(argsRaw: string): string[] {
  const args: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let escaped = false;

  for (let i = 0; i < argsRaw.length; i += 1) {
    const ch = argsRaw[i]!;
    if (quote) {
      if (escaped) {
        current += ch;
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
      continue;
    }

    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === ',') {
      const cleaned = current.trim();
      if (cleaned.length > 0) args.push(cleaned);
      current = '';
    } else {
      current += ch;
    }
  }
  const tail = current.trim();
  if (tail.length > 0) args.push(tail);
  return args;
}

/**
 * Extracts only syntactically complete OpenUI DSL lines during token-by-token
 * streaming so partially typed trailing calls never cause visual flicker.
 */
export function extractCompleteOpenUiDslLines(partialRaw: string): string {
  const lines = partialRaw.split(/\r?\n/);
  const complete: string[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!.trim();
    if (!line || line.startsWith('//') || line.startsWith('#')) continue;
    const isLastLine = i === lines.length - 1;
    const openIdx = line.indexOf('(');
    const closeIdx = line.lastIndexOf(')');
    if (isLastLine && (openIdx <= 0 || closeIdx <= openIdx)) {
      continue;
    }
    complete.push(line);
  }
  return complete.join('\n');
}

/**
 * Parses a compact OpenUI streaming DSL line such as:
 *   Card("Title") | Heading("Revenue", "Q4") | Metric("MRR", "$42k") | Button("Run", "run audit")
 */
function parseOpenUiDslCall(line: string, indexHint: number): PrismBlockNode | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('#')) return null;

  const openIdx = trimmed.indexOf('(');
  const closeIdx = trimmed.lastIndexOf(')');
  if (openIdx <= 0 || closeIdx <= openIdx) {
    return { type: 'text', content: trimmed, tone: 'primary' };
  }

  const componentName = trimmed.slice(0, openIdx).trim();
  const argsRaw = trimmed.slice(openIdx + 1, closeIdx).trim();
  const args = argsRaw ? splitCallArgs(argsRaw) : [];

  switch (componentName.toLowerCase()) {
    case 'card':
    case 'header':
    case 'heading':
    case 'title':
      return {
        type: 'heading',
        text: args[0] ?? 'Untitled',
        subtitle: args[1],
      };
    case 'text':
    case 'paragraph':
    case 'markdown':
      return {
        type: 'text',
        content: args.join(', '),
        tone: 'primary',
      };
    case 'metric':
    case 'kpi':
      return {
        type: 'metric',
        label: args[0] ?? `Metric ${indexHint + 1}`,
        value: args[1] ?? '0',
        suffix: args[2],
      };
    case 'badge':
    case 'tag':
      return {
        type: 'badge',
        text: args[0] ?? 'Tag',
        tone: 'accent',
      };
    case 'button':
    case 'action':
      return {
        type: 'button',
        label: args[0] ?? 'Action',
        variant: 'primary',
        intentPrompt: args[1] ?? args[0],
      };
    case 'input':
    case 'textfield':
      return {
        type: 'input',
        stateKey: `openui_input_${indexHint}`,
        label: args[0] ?? `Field ${indexHint + 1}`,
        placeholder: args[1],
        inputType: 'text',
      };
    case 'slider':
      return {
        type: 'slider',
        stateKey: `openui_slider_${indexHint}`,
        label: args[0] ?? `Slider ${indexHint + 1}`,
        min: Number(args[1] ?? 0) || 0,
        max: Number(args[2] ?? 100) || 100,
        defaultValue: Number(args[3] ?? 50) || 50,
      };
    case 'math':
    case 'formula':
    case 'equation':
      return {
        type: 'math',
        expression: args[0] ?? '',
        caption: args[1],
        displayMode: true,
      };
    case 'source':
    case 'citation':
      return args[1]
        ? {
            type: 'sources',
            items: [{ title: args[0] ?? args[1], url: args[1], snippet: args[2] }],
          }
        : null;
    case 'divider':
    case 'hr':
      return { type: 'divider' };
    default:
      return {
        type: 'text',
        content: args.length > 0 ? `${componentName}: ${args.join(' · ')}` : componentName,
        tone: 'muted',
      };
  }
}

function translateOpenUiJsonNode(raw: unknown, indexHint: number): PrismBlockNode | null {
  if (!isRecord(raw)) return null;
  const kind = String(raw.component ?? raw.type ?? raw.kind ?? '').trim().toLowerCase();
  const props = isRecord(raw.props) ? raw.props : raw;
  const rawChildren = Array.isArray(props.children)
    ? props.children
    : Array.isArray(raw.children)
      ? raw.children
      : [];
  const children = rawChildren
    .map((child, idx) => translateOpenUiJsonNode(child, idx))
    .filter((node): node is PrismBlockNode => node !== null);

  switch (kind) {
    case 'card':
    case 'column':
    case 'col':
    case 'stack':
      return { type: 'stack', direction: 'vertical', children };
    case 'row':
    case 'hstack':
      return { type: 'stack', direction: 'horizontal', children };
    case 'grid':
      return { type: 'grid', columns: props.columns === 3 ? 3 : 2, children };
    case 'heading':
    case 'header':
      return {
        type: 'heading',
        text: String(props.text ?? props.title ?? '').trim(),
        subtitle: typeof props.subtitle === 'string' ? props.subtitle : undefined,
      };
    case 'text':
    case 'markdown':
      return {
        type: 'text',
        content: String(props.text ?? props.content ?? props.value ?? '').trim(),
        tone: props.tone === 'muted' ? 'muted' : 'primary',
      };
    case 'metric':
    case 'kpi':
      return {
        type: 'metric',
        label: String(props.label ?? '').trim(),
        value:
          typeof props.value === 'string' || typeof props.value === 'number'
            ? props.value
            : undefined,
        prefix: typeof props.prefix === 'string' ? props.prefix : undefined,
        suffix: typeof props.suffix === 'string' ? props.suffix : undefined,
      };
    case 'badge':
    case 'tag':
      return {
        type: 'badge',
        text: String(props.text ?? props.label ?? '').trim(),
      };
    case 'button':
      return {
        type: 'button',
        label: String(props.label ?? props.text ?? 'Action').trim(),
        variant: props.variant === 'secondary' ? 'secondary' : 'primary',
        intentPrompt:
          typeof props.intentPrompt === 'string'
            ? props.intentPrompt
            : typeof props.prompt === 'string'
              ? props.prompt
              : undefined,
      };
    case 'divider':
      return { type: 'divider' };
    default:
      if (children.length > 0) {
        return { type: 'stack', direction: 'vertical', children };
      }
      return null;
  }
}

/**
 * Translates OpenUI JSON specs or streaming line-oriented DSL payloads into a
 * native sovereign `PrismBlockTreeDocument`.
 */
export function translateOpenUiToPrismTree(raw: unknown): PrismBlockTreeDocument | null {
  if (typeof raw === 'string') {
    const lines = raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    if (lines.length === 0) return null;
    const nodes = lines
      .map((line, idx) => parseOpenUiDslCall(line, idx))
      .filter((node): node is PrismBlockNode => node !== null);
    if (nodes.length === 0) return null;
    return parsePrismBlockTree({
      blocks: [{ type: 'stack', direction: 'vertical', children: nodes }],
    });
  }

  if (!isRecord(raw)) return null;
  const candidate = isRecord(raw.openui) ? raw.openui : isRecord(raw.ui) ? raw.ui : raw;
  const rootNode = translateOpenUiJsonNode(candidate, 0);
  if (!rootNode) return null;

  const doc = parsePrismBlockTree({
    blocks: [rootNode],
    initialState: isRecord(raw.state) ? (raw.state as Record<string, string | number>) : undefined,
  });
  return doc.blocks.length > 0 ? doc : null;
}
