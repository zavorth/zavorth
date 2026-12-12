import {
  parsePrismBlockTree,
  type PrismBlockNode,
  type PrismBlockTreeDocument,
} from './prismBlockSchema';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeStatePath(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().replace(/^@+/, '').replace(/^\//, '').replace(/\//g, '.');
  return cleaned || fallback;
}

function translateNode(raw: unknown, indexHint: number): PrismBlockNode | null {
  if (!isRecord(raw)) return null;
  const kind = String(raw.component ?? raw.type ?? '').trim();
  const props = isRecord(raw.props) ? raw.props : raw;
  const rawChildren = Array.isArray(props.children)
    ? props.children
    : Array.isArray(raw.children)
      ? raw.children
      : [];
  const children = rawChildren
    .map((child, idx) => translateNode(child, idx))
    .filter((node): node is PrismBlockNode => node !== null);

  switch (kind) {
    case 'Card':
    case 'Column':
      return { type: 'stack', direction: 'vertical', children };
    case 'Row':
      return { type: 'stack', direction: 'horizontal', children };
    case 'Heading':
      return {
        type: 'heading',
        text: String(props.text ?? props.title ?? '').trim(),
        subtitle: typeof props.subtitle === 'string' ? props.subtitle : undefined,
      };
    case 'Text':
    case 'Markdown':
      return {
        type: 'text',
        content: String(props.text ?? props.content ?? props.markdown ?? '').trim(),
        tone: props.tone === 'muted' ? 'muted' : 'primary',
      };
    case 'Divider':
      return { type: 'divider' };
    case 'Badge':
      return {
        type: 'badge',
        text: String(props.text ?? props.label ?? '').trim(),
      };
    case 'Metric':
      return {
        type: 'metric',
        label: String(props.label ?? '').trim(),
        value: typeof props.value === 'string' || typeof props.value === 'number' ? props.value : undefined,
        formula: typeof props.calc === 'string' ? props.calc.replace(/@([a-zA-Z0-9_./-]+)/g, '$1') : typeof props.formula === 'string' ? props.formula : undefined,
        prefix: typeof props.prefix === 'string' ? props.prefix : undefined,
        suffix: typeof props.suffix === 'string' ? props.suffix : undefined,
      };
    case 'TextField': {
      const variant = String(props.variant ?? props.inputType ?? 'text').toLowerCase();
      const inputType = variant === 'number' ? 'number' : 'text';
      const rawDefault = props.value ?? props.defaultValue;
      const defaultValue =
        inputType === 'number'
          ? Number.isFinite(Number(rawDefault))
            ? Number(rawDefault)
            : 0
          : typeof rawDefault === 'string'
            ? rawDefault
            : '';
      return {
        type: 'input',
        stateKey: normalizeStatePath(props.bind ?? props.path ?? props.stateKey, `field_${indexHint}`),
        label: String(props.label ?? `Field ${indexHint + 1}`),
        inputType,
        placeholder: typeof props.placeholder === 'string' ? props.placeholder : undefined,
        defaultValue,
      };
    }
    case 'Slider':
      return {
        type: 'slider',
        stateKey: normalizeStatePath(props.bind ?? props.path ?? props.stateKey, `slider_${indexHint}`),
        label: String(props.label ?? `Slider ${indexHint + 1}`),
        min: Number.isFinite(Number(props.min)) ? Number(props.min) : 0,
        max: Number.isFinite(Number(props.max)) ? Number(props.max) : 100,
        step: Number.isFinite(Number(props.step)) ? Number(props.step) : 1,
        unit: typeof props.unit === 'string' ? props.unit : undefined,
        defaultValue: Number.isFinite(Number(props.value ?? props.defaultValue))
          ? Number(props.value ?? props.defaultValue)
          : undefined,
      };
    case 'ChoicePicker': {
      const rawOptions = Array.isArray(props.options) ? props.options : [];
      const options = rawOptions
        .map((opt) => {
          if (typeof opt === 'string') return { id: opt, label: opt };
          if (isRecord(opt)) {
            const id = String(opt.id ?? opt.value ?? opt.label ?? '').trim();
            const label = String(opt.label ?? id).trim();
            return id ? { id, label } : null;
          }
          return null;
        })
        .filter((o): o is { id: string; label: string } => o !== null);
      if (options.length === 0) return null;
      return {
        type: 'radio-group',
        stateKey: normalizeStatePath(props.bind ?? props.path ?? props.stateKey, `choice_${indexHint}`),
        label: String(props.label ?? 'Choose'),
        options,
      };
    }
    case 'CheckBox':
      return {
        type: 'checkbox',
        stateKey: normalizeStatePath(props.bind ?? props.path ?? props.stateKey, `check_${indexHint}`),
        label: String(props.label ?? 'Enable'),
        defaultChecked: Boolean(props.checked ?? props.defaultChecked),
      };
    case 'DateTimeInput':
      return {
        type: 'date-input',
        stateKey: normalizeStatePath(props.bind ?? props.path ?? props.stateKey, `date_${indexHint}`),
        label: String(props.label ?? 'Date'),
        defaultValue: typeof props.value === 'string' ? props.value : undefined,
      };
    case 'Tabs': {
      const rawTabs = Array.isArray(props.tabs) ? props.tabs : [];
      const tabs = rawTabs
        .filter(isRecord)
        .map((tab, idx) => ({
          id: String(tab.id ?? `tab_${idx}`),
          label: String(tab.label ?? tab.title ?? `Tab ${idx + 1}`),
          children: (Array.isArray(tab.children) ? tab.children : [])
            .map((c, ci) => translateNode(c, ci))
            .filter((n): n is PrismBlockNode => n !== null),
        }));
      if (tabs.length === 0) return null;
      return { type: 'tabs', defaultTabId: tabs[0].id, tabs };
    }
    case 'Modal':
      return {
        type: 'modal',
        triggerLabel: String(props.triggerLabel ?? props.label ?? 'Open details'),
        title: String(props.title ?? props.label ?? 'Details'),
        children,
      };
    case 'Breakdown': {
      const rawParts = Array.isArray(props.parts) ? props.parts : Array.isArray(props.items) ? props.items : [];
      const parts = rawParts
        .filter(isRecord)
        .map((part, idx) => ({
          key: String(part.key ?? part.id ?? `part_${idx}`),
          label: String(part.label ?? `Part ${idx + 1}`),
          value: Number.isFinite(Number(part.value)) ? Number(part.value) : 0,
          min: Number.isFinite(Number(part.min)) ? Number(part.min) : 0,
          max: Number.isFinite(Number(part.max)) ? Number(part.max) : undefined,
          step: Number.isFinite(Number(part.step)) ? Number(part.step) : 1,
        }));
      if (parts.length === 0) return null;
      return {
        type: 'breakdown',
        stateKey: normalizeStatePath(props.bind ?? props.path ?? props.stateKey, `breakdown_${indexHint}`),
        title: typeof props.title === 'string' ? props.title : undefined,
        unit: typeof props.unit === 'string' ? props.unit : undefined,
        parts,
      };
    }
    case 'Button':
      return {
        type: 'button',
        label: String(props.label ?? props.text ?? 'Action'),
        variant: props.variant === 'secondary' ? 'secondary' : 'primary',
        intentPrompt: typeof props.intentPrompt === 'string' ? props.intentPrompt : typeof props.action === 'string' ? props.action : undefined,
      };
    default:
      return null;
  }
}

/**
 * Translates an A2UI 1.0 declarative tree payload into a validated Zavorth
 * PrismBlockTreeDocument with reactive @path state binding preserved.
 */
export function translateA2uiToPrismTree(payload: unknown): PrismBlockTreeDocument | null {
  if (!isRecord(payload)) return null;
  const rawNodes = Array.isArray(payload.components)
    ? payload.components
    : Array.isArray(payload.surface)
      ? payload.surface
      : payload.root
        ? [payload.root]
        : [];

  if (rawNodes.length === 0) return null;

  const translated = rawNodes
    .map((node, idx) => translateNode(node, idx))
    .filter((node): node is PrismBlockNode => node !== null);

  if (translated.length === 0) return null;

  const dataModel: Record<string, string | number> = {};
  if (isRecord(payload.dataModel)) {
    for (const [key, val] of Object.entries(payload.dataModel)) {
      if (typeof val === 'string' || typeof val === 'number') {
        dataModel[normalizeStatePath(key, key)] = val;
      }
    }
  }

  return parsePrismBlockTree({
    initialState: dataModel,
    blocks: translated,
  });
}
