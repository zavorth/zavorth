/**
 * Preview-act engine.
 *
 * The guest page is out-of-process, so the engine is injected as source and
 * answers with serializable data only. It owns two jobs: keep a durable
 * inventory of what the page offers, and resolve an inventory handle back to
 * a live node with a screen point the driver can aim real Chromium input at.
 *
 * The same function runs in-process in tests against a DOM. Nothing it needs
 * may live in module scope: the injected copy has no module scope, so every
 * helper is declared inside and every input arrives as an argument.
 */

export type PreviewActVerb =
  | 'elements'
  | 'click'
  | 'hover'
  | 'type'
  | 'press'
  | 'scroll'
  | 'focus'
  | 'back'
  | 'forward'
  | 'reload';

export interface PreviewActAction {
  readonly verb: PreviewActVerb;
  readonly handle?: string;
  readonly selector?: string;
  readonly text?: string;
  readonly key?: string;
  readonly deltaX?: number;
  readonly deltaY?: number;
  /** Ask for the full inventory even when a previous snapshot exists. */
  readonly full?: boolean;
}

export interface PreviewPage {
  readonly url: string;
  readonly title: string;
}

export interface PreviewElementRecord {
  readonly handle: string;
  readonly role: string;
  readonly label: string;
  readonly tag: string;
  readonly selector: string;
  readonly value?: string;
  readonly checked?: boolean;
  readonly disabled?: boolean;
  readonly inViewport: boolean;
  readonly bounds: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
}

export interface PreviewElementChange {
  readonly handle: string;
  readonly kind: 'added' | 'removed' | 'changed';
  readonly label?: string;
}

export interface PreviewActResult {
  readonly ok: boolean;
  readonly page: PreviewPage;
  readonly elements?: readonly PreviewElementRecord[];
  readonly changes?: readonly PreviewElementChange[];
  readonly target?: { readonly handle: string; readonly x: number; readonly y: number };
  readonly error?: 'stale-handle' | 'missing-target' | 'not-visible';
}

export interface PreviewActHolder {
  nodes?: Record<string, Element>;
  snapshot?: readonly PreviewElementRecord[];
}

const MAX_ELEMENTS = 150;
const MAX_LABEL_CHARS = 80;

const CANDIDATE_SELECTOR = [
  'a[href]',
  'button',
  'input:not([type="hidden"])',
  'select',
  'textarea',
  'summary',
  'label[for]',
  '[role="button"]',
  '[role="link"]',
  '[role="checkbox"]',
  '[role="radio"]',
  '[role="tab"]',
  '[role="menuitem"]',
  '[role="switch"]',
  '[role="option"]',
  '[role="combobox"]',
  '[role="searchbox"]',
  '[role="textbox"]',
  '[contenteditable=""]',
  '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

function slugify(raw: string): string {
  const value = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return value.slice(0, 32) || 'element';
}

function describeElement(el: Element): {
  label: string;
  role: string;
  selector: string;
  value?: string;
  checked?: boolean;
  disabled?: boolean;
} {
  const tag = el.tagName.toLowerCase();
  const inputType = tag === 'input' ? (el.getAttribute('type') || 'text').toLowerCase() : '';

  const role =
    el.getAttribute('role') ||
    (tag === 'a'
      ? 'link'
      : tag === 'button' || tag === 'summary'
        ? 'button'
        : tag === 'select'
          ? 'combobox'
          : tag === 'textarea'
            ? 'textbox'
            : tag === 'input'
              ? inputType === 'checkbox'
                ? 'checkbox'
                : inputType === 'radio'
                  ? 'radio'
                  : inputType === 'submit' || inputType === 'button'
                    ? 'button'
                    : 'textbox'
              : el.getAttribute('contenteditable') !== null
                ? 'textbox'
                : tag);

  const labelledBy = el.getAttribute('aria-labelledby');
  let ariaLabel = '';
  if (labelledBy) {
    const parts: string[] = [];
    for (const id of labelledBy.split(/\s+/)) {
      const owner = el.ownerDocument?.getElementById(id);
      if (owner && owner.textContent) parts.push(owner.textContent.trim());
    }
    ariaLabel = parts.join(' ');
  }

  const rawLabel =
    el.getAttribute('aria-label') ||
    ariaLabel ||
    el.getAttribute('placeholder') ||
    el.getAttribute('alt') ||
    el.getAttribute('title') ||
    (el.textContent ? el.textContent.trim() : '') ||
    el.getAttribute('name') ||
    el.getAttribute('id') ||
    tag;
  const label = rawLabel.replace(/\s+/g, ' ').trim().slice(0, MAX_LABEL_CHARS) || tag;

  let selector = '';
  const id = el.getAttribute('id');
  if (id && /^[A-Za-z][\w-]*$/.test(id)) {
    selector = `#${id}`;
  } else {
    const parts: string[] = [];
    let cursor: Element | null = el;
    while (cursor && parts.length < 5 && cursor.tagName.toLowerCase() !== 'html') {
      const currentTag = cursor.tagName.toLowerCase();
      const parent: Element | null = cursor.parentElement;
      if (!parent) {
        parts.unshift(currentTag);
        break;
      }
      const sameTag = Array.from(parent.children).filter(
        (child) => child.tagName === cursor!.tagName,
      );
      const index = sameTag.indexOf(cursor) + 1;
      parts.unshift(sameTag.length > 1 ? `${currentTag}:nth-of-type(${index})` : currentTag);
      cursor = parent;
    }
    selector = parts.join(' > ');
  }

  const value =
    tag === 'input' || tag === 'textarea' || tag === 'select'
      ? String((el as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement).value ?? '')
      : undefined;
  const checked =
    tag === 'input' ? Boolean((el as HTMLInputElement).checked) : undefined;
  const disabled =
    'disabled' in el ? Boolean((el as HTMLButtonElement).disabled) : undefined;

  return {
    label,
    role,
    selector,
    ...(value !== undefined ? { value } : {}),
    ...(checked !== undefined ? { checked } : {}),
    ...(disabled !== undefined ? { disabled } : {}),
  };
}

/**
 * Run one action inside `doc`. Mutates `holder` so handles survive between
 * calls; the result is structured-clone safe (never contains a node).
 */
export function previewActRuntime(
  doc: Document,
  holder: PreviewActHolder,
  action: PreviewActAction,
): PreviewActResult {
  const nodes: Record<string, Element> = holder.nodes ?? (holder.nodes = {});
  const previous: readonly PreviewElementRecord[] = holder.snapshot ?? [];
  const page: PreviewPage = {
    url: String(doc.location?.href ?? ''),
    title: String(doc.title ?? ''),
  };

  const isVisible = (el: Element): boolean => {
    const view = doc.defaultView;
    if (!view) return true;
    const style = view.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  };

  const inViewport = (el: Element): boolean => {
    const rect = el.getBoundingClientRect();
    const view = doc.defaultView;
    const width = view?.innerWidth ?? 0;
    const height = view?.innerHeight ?? 0;
    return rect.bottom >= 0 && rect.right >= 0 && rect.top <= height && rect.left <= width;
  };

  const inventory = (): readonly PreviewElementRecord[] => {
    const seen = new Map<string, number>();
    const records: PreviewElementRecord[] = [];
    const candidates = Array.from(doc.querySelectorAll(CANDIDATE_SELECTOR));
    for (const el of candidates) {
      if (records.length >= MAX_ELEMENTS) break;
      if (!isVisible(el)) continue;

      const described = describeElement(el);
      const base = `${described.role}-${slugify(described.label)}`;
      const count = seen.get(base) ?? 0;
      seen.set(base, count + 1);
      const handle = count === 0 ? base : `${base}-${count + 1}`;
      const rect = el.getBoundingClientRect();

      nodes[handle] = el;
      records.push({
        handle,
        role: described.role,
        label: described.label,
        tag: el.tagName.toLowerCase(),
        selector: described.selector,
        ...(described.value !== undefined ? { value: described.value } : {}),
        ...(described.checked !== undefined ? { checked: described.checked } : {}),
        ...(described.disabled !== undefined ? { disabled: described.disabled } : {}),
        inViewport: inViewport(el),
        bounds: {
          x: Math.round(rect.x),
          y: Math.round(rect.y),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        },
      });
    }
    holder.snapshot = records;
    return records;
  };

  const diff = (
    next: readonly PreviewElementRecord[],
    before: readonly PreviewElementRecord[],
  ): readonly PreviewElementChange[] => {
    const oldByHandle = new Map(before.map((item) => [item.handle, item]));
    const nextHandles = new Set(next.map((item) => item.handle));
    const changes: PreviewElementChange[] = [];
    for (const item of next) {
      const old = oldByHandle.get(item.handle);
      if (!old) {
        changes.push({ handle: item.handle, kind: 'added', label: item.label });
      } else if (
        old.value !== item.value ||
        old.checked !== item.checked ||
        old.disabled !== item.disabled ||
        old.label !== item.label
      ) {
        changes.push({ handle: item.handle, kind: 'changed', label: item.label });
      }
    }
    for (const item of before) {
      if (!nextHandles.has(item.handle)) {
        changes.push({ handle: item.handle, kind: 'removed', label: item.label });
      }
    }
    return changes;
  };

  if (action.verb === 'elements') {
    const next = inventory();
    return {
      ok: true,
      page,
      ...(action.full || previous.length === 0
        ? { elements: next }
        : { changes: diff(next, previous) }),
    };
  }

  // History verbs belong to the pane, not the guest page; the driver answers
  // them without asking the engine for a target.
  if (action.verb === 'back' || action.verb === 'forward' || action.verb === 'reload') {
    return { ok: true, page };
  }

  const resolve = (): Element | null => {
    if (action.handle && nodes[action.handle]?.isConnected) return nodes[action.handle];
    if (action.selector) return doc.querySelector(action.selector);
    return null;
  };

  const element = resolve();
  if (!element) {
    return {
      ok: false,
      page,
      error: action.handle ? 'stale-handle' : 'missing-target',
    };
  }
  if (!isVisible(element)) {
    return { ok: false, page, error: 'not-visible' };
  }

  const rect = element.getBoundingClientRect();
  const handle =
    action.handle ??
    Object.keys(nodes).find((key) => nodes[key] === element) ??
    action.selector ??
    'target';
  const target = {
    handle,
    x: Math.round(rect.x + Math.min(rect.width, 24) / 2),
    y: Math.round(rect.y + Math.min(rect.height, 24) / 2),
  };

  if (action.verb === 'click' || action.verb === 'hover' || action.verb === 'type') {
    return { ok: true, page, target };
  }

  if (action.verb === 'focus') {
    (element as HTMLElement).focus?.();
    return { ok: true, page, target };
  }

  if (action.verb === 'press') {
    return { ok: true, page, target };
  }

  if (action.verb === 'scroll') {
    const view = doc.defaultView;
    const deltaX = Number.isFinite(action.deltaX) ? Number(action.deltaX) : 0;
    const deltaY = Number.isFinite(action.deltaY) ? Number(action.deltaY) : 0;
    if (element === doc.scrollingElement || element === doc.documentElement || element === doc.body) {
      view?.scrollBy(deltaX, deltaY);
    } else {
      element.scrollBy?.(deltaX, deltaY);
      if (typeof element.scrollBy !== 'function') {
        (element as HTMLElement).scrollTop += deltaY;
        (element as HTMLElement).scrollLeft += deltaX;
      }
    }
    const next = inventory();
    return { ok: true, page, changes: diff(next, previous), elements: next };
  }

  return { ok: false, page, error: 'missing-target' };
}
