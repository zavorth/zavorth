/**
 * Pure domain contracts, boundary parser, and safe arithmetic evaluator for
 * composable native PrismUI block trees.
 */

export interface PrismRadioOption {
  readonly id: string;
  readonly label: string;
}

export interface PrismMediaImageItem {
  readonly src: string;
  readonly alt?: string;
  readonly title?: string;
  readonly sourceUrl?: string;
  readonly sourceTitle?: string;
}

export interface PrismSourceItem {
  readonly title: string;
  readonly url: string;
  readonly snippet?: string;
  readonly domain?: string;
}

export interface PrismTabItem {
  readonly id: string;
  readonly label: string;
  readonly children: readonly PrismBlockNode[];
}

export interface PrismBreakdownPart {
  readonly key: string;
  readonly label: string;
  readonly value: number;
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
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
    }
  | {
      readonly type: 'badge';
      readonly text: string;
      readonly tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'danger';
    }
  | {
      readonly type: 'link';
      readonly label: string;
      readonly url: string;
      readonly description?: string;
      readonly external?: boolean;
    }
  | {
      readonly type: 'file-item';
      readonly title: string;
      readonly subtitle?: string;
      readonly filePath: string;
      readonly fileName?: string;
      readonly badge?: string;
      readonly openLabel?: string;
      readonly externalLabel?: string;
    }
  | {
      readonly type: 'image';
      readonly src: string;
      readonly alt?: string;
      readonly title?: string;
      readonly sourceUrl?: string;
      readonly sourceTitle?: string;
    }
  | {
      readonly type: 'media-row';
      readonly src: string;
      readonly alt?: string;
      readonly title: string;
      readonly subtitle?: string;
      readonly badge?: string;
      readonly badgeTone?: 'neutral' | 'accent' | 'success' | 'warning' | 'danger';
      readonly note?: string;
      readonly sourceUrl?: string;
      readonly sourceTitle?: string;
    }
  | {
      readonly type: 'media-gallery';
      readonly items: readonly PrismMediaImageItem[];
    }
  | {
      readonly type: 'tabs';
      readonly defaultTabId?: string;
      readonly tabs: readonly PrismTabItem[];
    }
  | {
      readonly type: 'modal';
      readonly triggerLabel: string;
      readonly title: string;
      readonly children: readonly PrismBlockNode[];
    }
  | {
      readonly type: 'date-input';
      readonly stateKey: string;
      readonly label: string;
      readonly defaultValue?: string;
      readonly min?: string;
      readonly max?: string;
    }
  | {
      readonly type: 'checkbox';
      readonly stateKey: string;
      readonly label: string;
      readonly defaultChecked?: boolean;
    }
  | {
      readonly type: 'breakdown';
      readonly stateKey: string;
      readonly title?: string;
      readonly unit?: string;
      readonly parts: readonly PrismBreakdownPart[];
    }
  | {
      readonly type: 'math';
      readonly expression: string;
      readonly caption?: string;
      readonly displayMode?: boolean;
    }
  | {
      readonly type: 'sources';
      readonly label?: string;
      readonly items: readonly PrismSourceItem[];
    }
  | {
      readonly type: 'audio';
      readonly src: string;
      readonly title?: string;
      readonly caption?: string;
    }
  | {
      readonly type: 'video';
      readonly src: string;
      readonly poster?: string;
      readonly title?: string;
      readonly caption?: string;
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

function asSafeUrl(value: unknown): string | undefined {
  const raw = asTrimmedString(value);
  if (!raw) return undefined;
  if (/^https?:\/\//i.test(raw)) return raw;
  return undefined;
}

function asSafeMediaSrc(value: unknown): string | undefined {
  const raw = asTrimmedString(value);
  if (!raw) return undefined;
  if (/^(https?:\/\/|data:(image|audio|video)\/|blob:|file:\/\/)/i.test(raw)) {
    return raw;
  }
  return undefined;
}

function groupConsecutiveMetrics(nodes: readonly PrismBlockNode[]): readonly PrismBlockNode[] {
  const out: PrismBlockNode[] = [];
  let metricRun: PrismBlockNode[] = [];

  const flushRun = (): void => {
    if (metricRun.length === 0) return;
    if (metricRun.length === 1) {
      out.push(metricRun[0]!);
    } else {
      out.push({
        type: 'grid',
        columns: metricRun.length >= 3 ? 3 : 2,
        children: metricRun,
      });
    }
    metricRun = [];
  };

  for (const node of nodes) {
    if (node.type === 'metric') {
      metricRun.push(node);
      continue;
    }
    flushRun();
    if (node.type === 'stack' && node.direction !== 'horizontal') {
      out.push({ ...node, children: groupConsecutiveMetrics(node.children) });
    } else if (node.type === 'tabs') {
      out.push({
        ...node,
        tabs: node.tabs.map((tab) => ({ ...tab, children: groupConsecutiveMetrics(tab.children) })),
      });
    } else if (node.type === 'modal') {
      out.push({ ...node, children: groupConsecutiveMetrics(node.children) });
    } else {
      out.push(node);
    }
  }
  flushRun();
  return out;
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
    case 'badge': {
      const text = asTrimmedString(raw.text) ?? asTrimmedString(raw.label);
      if (!text) return null;
      const tone =
        raw.tone === 'accent' ||
        raw.tone === 'success' ||
        raw.tone === 'warning' ||
        raw.tone === 'danger'
          ? raw.tone
          : 'neutral';
      return {
        type: 'badge',
        text,
        tone,
      };
    }
    case 'link': {
      const url = asTrimmedString(raw.url) ?? asTrimmedString(raw.href);
      if (!url) return null;
      try {
        const parsed = new URL(url);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          return null;
        }
      } catch {
        return null;
      }
      const label = asTrimmedString(raw.label) ?? asTrimmedString(raw.text) ?? url;
      return {
        type: 'link',
        label,
        url,
        description: asTrimmedString(raw.description) ?? asTrimmedString(raw.subtitle),
        external: raw.external === true,
      };
    }
    case 'file-item': {
      const filePath = asTrimmedString(raw.filePath) ?? asTrimmedString(raw.path);
      if (!filePath) return null;
      const title =
        asTrimmedString(raw.title) ??
        asTrimmedString(raw.label) ??
        filePath.split(/[\\/]/).pop() ??
        filePath;
      return {
        type: 'file-item',
        title,
        subtitle: asTrimmedString(raw.subtitle) ?? asTrimmedString(raw.description),
        filePath,
        fileName: asTrimmedString(raw.fileName) ?? filePath.split(/[\\/]/).pop(),
        badge: asTrimmedString(raw.badge) ?? asTrimmedString(raw.status),
        openLabel: asTrimmedString(raw.openLabel),
        externalLabel: asTrimmedString(raw.externalLabel),
      };
    }
    case 'image': {
      const src = asTrimmedString(raw.src) ?? asTrimmedString(raw.url);
      if (!src) return null;
      const sourceUrl = asTrimmedString(raw.sourceUrl) ?? asTrimmedString(raw.source_url);
      let validatedSourceUrl: string | undefined;
      if (sourceUrl) {
        try {
          const parsed = new URL(sourceUrl);
          if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
            validatedSourceUrl = parsed.toString();
          }
        } catch {
          validatedSourceUrl = undefined;
        }
      }
      return {
        type: 'image',
        src,
        alt: asTrimmedString(raw.alt) ?? asTrimmedString(raw.title),
        title: asTrimmedString(raw.title) ?? asTrimmedString(raw.caption),
        sourceUrl: validatedSourceUrl,
        sourceTitle: asTrimmedString(raw.sourceTitle) ?? asTrimmedString(raw.source_title),
      };
    }
    case 'media-row': {
      const src = asTrimmedString(raw.src) ?? asTrimmedString(raw.imageUrl) ?? asTrimmedString(raw.url);
      const title = asTrimmedString(raw.title) ?? asTrimmedString(raw.label);
      if (!src || !title) return null;
      const sourceUrl = asTrimmedString(raw.sourceUrl) ?? asTrimmedString(raw.source_url);
      let validatedSourceUrl: string | undefined;
      if (sourceUrl) {
        try {
          const parsed = new URL(sourceUrl);
          if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
            validatedSourceUrl = parsed.toString();
          }
        } catch {
          validatedSourceUrl = undefined;
        }
      }
      return {
        type: 'media-row',
        src,
        alt: asTrimmedString(raw.alt) ?? title,
        title,
        subtitle: asTrimmedString(raw.subtitle) ?? asTrimmedString(raw.description),
        badge: asTrimmedString(raw.badge),
        badgeTone:
          raw.badgeTone === 'accent' ||
          raw.badgeTone === 'success' ||
          raw.badgeTone === 'warning' ||
          raw.badgeTone === 'danger' ||
          raw.badgeTone === 'neutral'
            ? raw.badgeTone
            : undefined,
        note: asTrimmedString(raw.note),
        sourceUrl: validatedSourceUrl,
        sourceTitle: asTrimmedString(raw.sourceTitle) ?? asTrimmedString(raw.source_title),
      };
    }
    case 'media-gallery': {
      const rawItems = Array.isArray(raw.items) ? raw.items : [];
      const items: PrismMediaImageItem[] = [];
      for (const entry of rawItems) {
        if (!isRecord(entry)) continue;
        const src = asTrimmedString(entry.src) ?? asTrimmedString(entry.imageUrl) ?? asTrimmedString(entry.url);
        if (!src) continue;
        const sourceUrl = asTrimmedString(entry.sourceUrl) ?? asTrimmedString(entry.source_url);
        let validatedSourceUrl: string | undefined;
        if (sourceUrl) {
          try {
            const parsed = new URL(sourceUrl);
            if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
              validatedSourceUrl = parsed.toString();
            }
          } catch {
            validatedSourceUrl = undefined;
          }
        }
        items.push({
          src,
          alt: asTrimmedString(entry.alt) ?? asTrimmedString(entry.title),
          title: asTrimmedString(entry.title) ?? asTrimmedString(entry.caption),
          sourceUrl: validatedSourceUrl,
          sourceTitle: asTrimmedString(entry.sourceTitle) ?? asTrimmedString(entry.source_title),
        });
        if (items.length >= 12) break;
      }
      if (items.length === 0) return null;
      return { type: 'media-gallery', items };
    }
    case 'tabs': {
      const rawTabs = Array.isArray(raw.tabs) ? raw.tabs : [];
      const tabs: PrismTabItem[] = [];
      for (const entry of rawTabs) {
        if (!isRecord(entry)) continue;
        const id = asTrimmedString(entry.id) ?? asTrimmedString(entry.label);
        const label = asTrimmedString(entry.label) ?? id;
        if (!id || !label) continue;
        const rawChildren = Array.isArray(entry.children) ? entry.children : [];
        const children: PrismBlockNode[] = [];
        for (const child of rawChildren) {
          const parsedChild = parseBlockNode(child, depth + 1, counter);
          if (parsedChild) children.push(parsedChild);
        }
        tabs.push({ id, label, children });
        if (tabs.length >= 8) break;
      }
      if (tabs.length === 0) return null;
      return {
        type: 'tabs',
        defaultTabId: asTrimmedString(raw.defaultTabId) ?? tabs[0].id,
        tabs,
      };
    }
    case 'modal': {
      const triggerLabel = asTrimmedString(raw.triggerLabel) ?? asTrimmedString(raw.label);
      const title = asTrimmedString(raw.title) ?? triggerLabel;
      if (!triggerLabel || !title) return null;
      const rawChildren = Array.isArray(raw.children) ? raw.children : [];
      const children: PrismBlockNode[] = [];
      for (const child of rawChildren) {
        const parsedChild = parseBlockNode(child, depth + 1, counter);
        if (parsedChild) children.push(parsedChild);
      }
      return { type: 'modal', triggerLabel, title, children };
    }
    case 'date-input': {
      const stateKey = asTrimmedString(raw.stateKey);
      const label = asTrimmedString(raw.label);
      if (!stateKey || !label) return null;
      return {
        type: 'date-input',
        stateKey,
        label,
        defaultValue: asTrimmedString(raw.defaultValue),
        min: asTrimmedString(raw.min),
        max: asTrimmedString(raw.max),
      };
    }
    case 'checkbox': {
      const stateKey = asTrimmedString(raw.stateKey);
      const label = asTrimmedString(raw.label);
      if (!stateKey || !label) return null;
      return {
        type: 'checkbox',
        stateKey,
        label,
        defaultChecked: raw.defaultChecked === true,
      };
    }
    case 'breakdown': {
      const stateKey = asTrimmedString(raw.stateKey) ?? 'breakdown_total';
      const rawParts = Array.isArray(raw.parts) ? raw.parts : [];
      const parts: PrismBreakdownPart[] = [];
      for (const entry of rawParts) {
        if (!isRecord(entry)) continue;
        const key = asTrimmedString(entry.key) ?? asTrimmedString(entry.id) ?? asTrimmedString(entry.label);
        const label = asTrimmedString(entry.label) ?? key;
        const value = asFiniteNumber(entry.value) ?? 0;
        if (!key || !label) continue;
        parts.push({
          key,
          label,
          value,
          min: asFiniteNumber(entry.min) ?? 0,
          max: asFiniteNumber(entry.max) ?? Math.max(100, value * 2),
          step: asFiniteNumber(entry.step) ?? 1,
        });
        if (parts.length >= 12) break;
      }
      if (parts.length === 0) return null;
      return {
        type: 'breakdown',
        stateKey,
        title: asTrimmedString(raw.title),
        unit: asTrimmedString(raw.unit),
        parts,
      };
    }
    case 'math':
    case 'formula':
    case 'equation': {
      const expression =
        asTrimmedString(raw.expression) ??
        asTrimmedString(raw.latex) ??
        asTrimmedString(raw.formula) ??
        asTrimmedString(raw.content);
      if (!expression) return null;
      return {
        type: 'math',
        expression,
        caption: asTrimmedString(raw.caption) ?? asTrimmedString(raw.label),
        displayMode: raw.displayMode !== false,
      };
    }
    case 'sources':
    case 'citations':
    case 'references': {
      const rawItems = Array.isArray(raw.items)
        ? raw.items
        : Array.isArray(raw.sources)
          ? raw.sources
          : [];
      const items: PrismSourceItem[] = [];
      for (const entry of rawItems) {
        if (!isRecord(entry)) continue;
        const url = asSafeUrl(entry.url ?? entry.href ?? entry.sourceUrl);
        if (!url) continue;
        const title =
          asTrimmedString(entry.title) ??
          asTrimmedString(entry.label) ??
          asTrimmedString(entry.name) ??
          url;
        items.push({
          title,
          url,
          snippet: asTrimmedString(entry.snippet) ?? asTrimmedString(entry.description),
          domain: asTrimmedString(entry.domain),
        });
        if (items.length >= 12) break;
      }
      if (items.length === 0) return null;
      return {
        type: 'sources',
        label: asTrimmedString(raw.label) ?? asTrimmedString(raw.title),
        items,
      };
    }
    case 'audio': {
      const src = asSafeMediaSrc(raw.src ?? raw.url);
      if (!src) return null;
      return {
        type: 'audio',
        src,
        title: asTrimmedString(raw.title) ?? asTrimmedString(raw.label),
        caption: asTrimmedString(raw.caption) ?? asTrimmedString(raw.description),
      };
    }
    case 'video': {
      const src = asSafeMediaSrc(raw.src ?? raw.url);
      if (!src) return null;
      return {
        type: 'video',
        src,
        poster: asSafeMediaSrc(raw.poster ?? raw.thumbnail),
        title: asTrimmedString(raw.title) ?? asTrimmedString(raw.label),
        caption: asTrimmedString(raw.caption) ?? asTrimmedString(raw.description),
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
    } else if (node.type === 'date-input' && node.defaultValue !== undefined && acc[node.stateKey] === undefined) {
      acc[node.stateKey] = node.defaultValue;
    } else if (node.type === 'checkbox' && acc[node.stateKey] === undefined) {
      acc[node.stateKey] = node.defaultChecked ? 1 : 0;
    } else if (node.type === 'breakdown') {
      let total = 0;
      for (const part of node.parts) {
        const partStateKey = `${node.stateKey}.${part.key}`;
        if (acc[partStateKey] === undefined) {
          acc[partStateKey] = part.value;
        }
        total += Number(acc[partStateKey]) || 0;
      }
      acc[node.stateKey] = total;
    } else if (node.type === 'tabs') {
      for (const tab of node.tabs) {
        collectDefaultState(tab.children, acc);
      }
    } else if (node.type === 'modal') {
      collectDefaultState(node.children, acc);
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
  const rawParsedBlocks = rawBlocks
    .map((item) => parseBlockNode(item, 0, counter))
    .filter((node): node is PrismBlockNode => node !== null);
  const blocks = groupConsecutiveMetrics(rawParsedBlocks);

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
  const tokenList = tokens;

  let pos = 0;

  function parseExpression(): number | null {
    let left = parseTerm();
    if (left === null) return null;
    while (pos < tokenList.length) {
      const tok = tokenList[pos];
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
    while (pos < tokenList.length) {
      const tok = tokenList[pos];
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
    const tok = tokenList[pos];
    if (tok && tok.kind === 'op' && tok.op === '-') {
      pos += 1;
      const val = parseUnary();
      return val === null ? null : -val;
    }
    return parsePrimary();
  }

  function parsePrimary(): number | null {
    const tok = tokenList[pos];
    if (!tok) return null;
    if (tok.kind === 'num') {
      pos += 1;
      return tok.value;
    }
    if (tok.kind === 'ident') {
      pos += 1;
      const raw = state[tok.name];
      if (raw === undefined || raw === '') return null;
      const num = typeof raw === 'number' ? raw : Number(raw);
      return Number.isFinite(num) ? num : null;
    }
    if (tok.kind === 'op' && tok.op === '(') {
      pos += 1;
      const inner = parseExpression();
      const close = tokenList[pos];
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
