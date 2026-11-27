/**
 * Pure domain contracts, boundary parser, and safe arithmetic evaluator for
 * composable native PrismUI block trees.
 */

export interface PrismRadioOption {
  readonly id: string;
  readonly label: string;
}

export type PrismBlockNode =
  | { readonly type: 'heading'; readonly text: string; readonly subtitle?: string }
  | { readonly type: 'text'; readonly content: string; readonly tone?: 'primary' | 'muted' }
  | { readonly type: 'divider' }
  | { readonly type: 'stack'; readonly direction?: 'vertical' | 'horizontal'; readonly children: readonly PrismBlockNode[] }
  | { readonly type: 'grid'; readonly columns?: 2 | 3; readonly children: readonly PrismBlockNode[] }
  | {
      readonly type: 'metric';
      readonly label: string;
      readonly value?: string | number;
      readonly formula?: string;
      readonly prefix?: string;
      readonly suffix?: string;
      readonly decimals?: number;
    }
  | {
      readonly type: 'input';
      readonly stateKey: string;
      readonly label: string;
      readonly inputType?: 'text' | 'number';
      readonly placeholder?: string;
      readonly defaultValue?: string | number;
    }
  | {
      readonly type: 'slider';
      readonly stateKey: string;
      readonly label: string;
      readonly min: number;
      readonly max: number;
      readonly step?: number;
      readonly unit?: string;
      readonly defaultValue?: number;
    }
  | {
      readonly type: 'radio-group';
      readonly stateKey: string;
      readonly label: string;
      readonly options: readonly PrismRadioOption[];
      readonly layout?: 'inline' | 'stack';
    }
  | {
      readonly type: 'button';
      readonly label: string;
      readonly variant?: 'primary' | 'secondary';
      readonly intentPrompt?: string;
    };

export interface PrismBlockTreeDocument {
  readonly initialState: Readonly<Record<string, string | number>>;
  readonly blocks: readonly PrismBlockNode[];
}

const MAX_TREE_DEPTH = 6;
const MAX_NODES = 80;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asTrimmedString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function asFiniteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function parseRadioOptions(raw: unknown): readonly PrismRadioOption[] {
  if (!Array.isArray(raw)) return [];
  const options: PrismRadioOption[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (typeof item === 'string' && item.trim()) {
      options.push({ id: item.trim(), label: item.trim() });
    } else if (isRecord(item)) {
      const label = asTrimmedString(item.label) ?? asTrimmedString(item.title);
      if (label) {
        const id = asTrimmedString(item.id) ?? label;
        options.push({ id, label });
      }
    }
  }
  return options;
}

function parseBlockNode(
  raw: unknown,
  depth: number,
  counter: { count: number },
): PrismBlockNode | null {
  if (!isRecord(raw) || depth > MAX_TREE_DEPTH || counter.count >= MAX_NODES) {
    return null;
  }
  const type = asTrimmedString(raw.type);
  if (!type) return null;
  counter.count += 1;

  switch (type) {
    case 'heading': {
      const text = asTrimmedString(raw.text);
      if (!text) return null;
      return { type: 'heading', text, subtitle: asTrimmedString(raw.subtitle) };
    }
    case 'text': {
      const content = asTrimmedString(raw.content) ?? asTrimmedString(raw.text);
      if (!content) return null;
      const tone = raw.tone === 'muted' ? 'muted' : 'primary';
      return { type: 'text', content, tone };
    }
    case 'divider':
      return { type: 'divider' };
    case 'stack': {
      const rawChildren = Array.isArray(raw.children) ? raw.children : [];
      const children = rawChildren
        .map((child) => parseBlockNode(child, depth + 1, counter))
        .filter((node): node is PrismBlockNode => node !== null);
      if (children.length === 0) return null;
      const direction = raw.direction === 'horizontal' ? 'horizontal' : 'vertical';
      return { type: 'stack', direction, children };
    }
    case 'grid': {
      const rawChildren = Array.isArray(raw.children) ? raw.children : [];
      const children = rawChildren
        .map((child) => parseBlockNode(child, depth + 1, counter))
        .filter((node): node is PrismBlockNode => node !== null);
      if (children.length === 0) return null;
      const columns = raw.columns === 3 ? 3 : 2;
      return { type: 'grid', columns, children };
    }
    case 'metric': {
      const label = asTrimmedString(raw.label);
      if (!label) return null;
      const value =
        typeof raw.value === 'string' || typeof raw.value === 'number'
          ? raw.value
          : undefined;
      return {
        type: 'metric',
        label,
        value,
        formula: asTrimmedString(raw.formula),
        prefix: asTrimmedString(raw.prefix),
        suffix: asTrimmedString(raw.suffix),
        decimals: asFiniteNumber(raw.decimals),
      };
    }
    case 'input': {
      const stateKey = asTrimmedString(raw.stateKey) ?? asTrimmedString(raw.name);
      const label = asTrimmedString(raw.label);
      if (!stateKey || !label) return null;
      const defaultValue =
        typeof raw.defaultValue === 'string' || typeof raw.defaultValue === 'number'
          ? raw.defaultValue
          : undefined;
      return {
        type: 'input',
        stateKey,
        label,
        inputType: raw.inputType === 'number' ? 'number' : 'text',
        placeholder: asTrimmedString(raw.placeholder),
        defaultValue,
      };
    }
    case 'slider': {
      const stateKey = asTrimmedString(raw.stateKey) ?? asTrimmedString(raw.name);
      const label = asTrimmedString(raw.label);
      const min = asFiniteNumber(raw.min);
      const max = asFiniteNumber(raw.max);
      if (!stateKey || !label || min === undefined || max === undefined || max <= min) {
        return null;
      }
      return {
        type: 'slider',
        stateKey,
        label,
        min,
        max,
        step: asFiniteNumber(raw.step) ?? 1,
        unit: asTrimmedString(raw.unit),
        defaultValue: asFiniteNumber(raw.defaultValue) ?? min,
      };
    }
    case 'radio-group': {
      const stateKey = asTrimmedString(raw.stateKey) ?? asTrimmedString(raw.name);
      const label = asTrimmedString(raw.label);
      const options = parseRadioOptions(raw.options);
      if (!stateKey || !label || options.length === 0) return null;
      const layout = raw.layout === 'stack' ? 'stack' : 'inline';
      return { type: 'radio-group', stateKey, label, options, layout };
    }
    case 'button': {
      const label = asTrimmedString(raw.label);
      if (!label) return null;
      const variant = raw.variant === 'secondary' ? 'secondary' : 'primary';
      return {
        type: 'button',
        label,
        variant,
        intentPrompt: asTrimmedString(raw.intentPrompt) ?? asTrimmedString(raw.prompt),
      };
    }
    default:
      return null;
  }
}

function collectDefaultState(
  nodes: readonly PrismBlockNode[],
  acc: Record<string, string | number>,
): void {
  for (const node of nodes) {
    if (node.type === 'input' && node.defaultValue !== undefined && acc[node.stateKey] === undefined) {
      acc[node.stateKey] = node.defaultValue;
    } else if (node.type === 'slider' && node.defaultValue !== undefined && acc[node.stateKey] === undefined) {
      acc[node.stateKey] = node.defaultValue;
    } else if (node.type === 'stack' || node.type === 'grid') {
      collectDefaultState(node.children, acc);
    }
  }
}

export function parsePrismBlockTree(report: unknown): PrismBlockTreeDocument {
  if (!isRecord(report)) {
    return { initialState: {}, blocks: [] };
  }
  const rawBlocks = Array.isArray(report.blocks) ? report.blocks : [];
  const counter = { count: 0 };
  const blocks = rawBlocks
    .map((item) => parseBlockNode(item, 0, counter))
    .filter((node): node is PrismBlockNode => node !== null);

  const initialState: Record<string, string | number> = {};
  if (isRecord(report.initialState)) {
    for (const [k, v] of Object.entries(report.initialState)) {
      if (typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v))) {
        initialState[k] = v;
      }
    }
  }
  collectDefaultState(blocks, initialState);

  return { initialState, blocks };
}

type Token =
  | { readonly kind: 'num'; readonly value: number }
  | { readonly kind: 'ident'; readonly name: string }
  | { readonly kind: 'op'; readonly op: '+' | '-' | '*' | '/' | '(' | ')' };

function tokenizeFormula(input: string): Token[] | null {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (ch === ' ' || ch === '\t' || ch === '\n') {
      i += 1;
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '(' || ch === ')') {
      tokens.push({ kind: 'op', op: ch });
      i += 1;
      continue;
    }
    if ((ch >= '0' && ch <= '9') || ch === '.') {
      let end = i;
      let hasDot = false;
      while (end < input.length) {
        const c = input[end];
        if (c >= '0' && c <= '9') {
          end += 1;
        } else if (c === '.' && !hasDot) {
          hasDot = true;
          end += 1;
        } else {
          break;
        }
      }
      const num = Number(input.slice(i, end));
      if (!Number.isFinite(num)) return null;
      tokens.push({ kind: 'num', value: num });
      i = end;
      continue;
    }
    if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_') {
      let end = i;
      while (end < input.length) {
        const c = input[end];
        if (
          (c >= 'a' && c <= 'z') ||
          (c >= 'A' && c <= 'Z') ||
          (c >= '0' && c <= '9') ||
          c === '_'
        ) {
          end += 1;
        } else {
          break;
        }
      }
      tokens.push({ kind: 'ident', name: input.slice(i, end) });
      i = end;
      continue;
    }
    return null;
  }
  return tokens;
}

/**
 * Deterministic recursive-descent arithmetic evaluator supporting +, -, *, /,
 * parentheses, numeric literals, and bound state variable identifiers.
 */
export function evaluatePrismFormula(
  expression: string,
  state: Readonly<Record<string, string | number>>,
): number | null {
  const tokens = tokenizeFormula(expression);
  if (!tokens || tokens.length === 0) return null;

  let pos = 0;

  function parseExpression(): number | null {
    let left = parseTerm();
    if (left === null) return null;
    while (pos < tokens.length) {
      const tok = tokens[pos];
      if (tok.kind === 'op' && (tok.op === '+' || tok.op === '-')) {
        pos += 1;
        const right = parseTerm();
        if (right === null) return null;
        left = tok.op === '+' ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  }

  function parseTerm(): number | null {
    let left = parseUnary();
    if (left === null) return null;
    while (pos < tokens.length) {
      const tok = tokens[pos];
      if (tok.kind === 'op' && (tok.op === '*' || tok.op === '/')) {
        pos += 1;
        const right = parseUnary();
        if (right === null) return null;
        if (tok.op === '/') {
          if (right === 0) return null;
          left = left / right;
        } else {
          left = left * right;
        }
      } else {
        break;
      }
    }
    return left;
  }

  function parseUnary(): number | null {
    const tok = tokens[pos];
    if (tok && tok.kind === 'op' && tok.op === '-') {
      pos += 1;
      const val = parseUnary();
      return val === null ? null : -val;
    }
    return parsePrimary();
  }

  function parsePrimary(): number | null {
    const tok = tokens[pos];
    if (!tok) return null;
    if (tok.kind === 'num') {
      pos += 1;
      return tok.value;
    }
    if (tok.kind === 'ident') {
      pos += 1;
      const raw = state[tok.name];
      const num = typeof raw === 'number' ? raw : Number(raw);
      return Number.isFinite(num) ? num : 0;
    }
    if (tok.kind === 'op' && tok.op === '(') {
      pos += 1;
      const inner = parseExpression();
      const close = tokens[pos];
      if (inner === null || !close || close.kind !== 'op' || close.op !== ')') {
        return null;
      }
      pos += 1;
      return inner;
    }
    return null;
  }

  const result = parseExpression();
  if (result === null || pos !== tokens.length || !Number.isFinite(result)) {
    return null;
  }
  return result;
}
