import type { I18nPort } from '../../shell/ports.js';
import { mountDynamicForm, type DynamicFormBinding } from './dynamic-form.element.js';
import type { DynamicFormProps, FormPath } from './dynamic-form.types.js';
import { inferFormSchemaFromJson } from './json-schema-guess.js';

export interface StructuredConfigEditorOptions {
  readonly i18n: I18nPort;
}

function setPathValue(root: Record<string, unknown>, path: FormPath, value: unknown): Record<string, unknown> {
  const next: Record<string, unknown> = Array.isArray(root) ? [...root] as unknown as Record<string, unknown> : { ...root };
  let node: Record<string, unknown> = next;
  for (let index = 0; index < path.length - 1; index += 1) {
    const segment = String(path[index]);
    const child = node[segment];
    const copy: Record<string, unknown> =
      child && typeof child === 'object' ? { ...(child as Record<string, unknown>) } : {};
    node[segment] = copy;
    node = copy;
  }
  const leaf = String(path[path.length - 1] ?? '');
  if (value === undefined) {
    if (Array.isArray(node)) node.splice(Number(leaf), 1);
    else delete node[leaf];
  } else {
    node[leaf] = value;
  }
  return next;
}

/**
 * Structured-view toggle for the raw JSON config editor. Parses the
 * textarea, renders an inferred DynamicForm beside it, and serializes
 * patches back into the textarea (dispatching input so existing JSON
 * validation and the save button keep working untouched).
 */
export function attachStructuredConfigEditor(textarea: HTMLTextAreaElement, options: StructuredConfigEditorOptions): () => void {
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.textContent = options.i18n.translate('config.structuredView', 'Structured view');
  toggle.setAttribute('data-zv-structured-toggle', '');
  textarea.insertAdjacentElement('beforebegin', toggle);

  const host = document.createElement('div');
  host.hidden = true;
  host.setAttribute('data-zv-structured-host', '');
  textarea.insertAdjacentElement('beforebegin', host);

  let binding: DynamicFormBinding | null = null;
  let open = false;

  const readJson = (): Record<string, unknown> | null => {
    try {
      const parsed = JSON.parse(textarea.value) as unknown;
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  };

  const writeJson = (value: Record<string, unknown>): void => {
    textarea.value = JSON.stringify(value, null, 2);
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  };

  const close = (): void => {
    open = false;
    host.hidden = true;
    try {
      binding?.destroy();
    } catch {
      // Ignore teardown errors.
    }
    binding = null;
  };

  const onToggle = (): void => {
    if (open) {
      close();
      return;
    }
    const current = readJson();
    if (!current) return;
    const schema = inferFormSchemaFromJson(current);
    const props: DynamicFormProps = {
      schema,
      value: current,
      onPatch: (path, value) => {
        const latest = readJson() || {};
        writeJson(setPathValue(latest, path, value));
        const next = readJson();
        if (next && binding) binding.refresh({ ...props, schema: inferFormSchemaFromJson(next), value: next });
      },
    };
    binding = mountDynamicForm(host, props, options.i18n);
    host.hidden = false;
    open = true;
  };

  toggle.addEventListener('click', onToggle);
  return (): void => {
    toggle.removeEventListener('click', onToggle);
    close();
    try {
      toggle.remove();
      host.remove();
    } catch {
      return;
    }
  };
}

export function enhanceRawConfigEditor(root: ParentNode = document, i18n?: I18nPort): () => void {
  const fallback: I18nPort = i18n ?? { translate: (_key: string, fallbackText: string): string => fallbackText };
  const textarea = root.querySelector<HTMLTextAreaElement>('#zavorth-config-editor-textarea');
  if (!textarea || textarea.hasAttribute('data-zv-structured')) return (): void => undefined;
  textarea.setAttribute('data-zv-structured', 'true');
  try {
    return attachStructuredConfigEditor(textarea, { i18n: fallback });
  } catch {
    return (): void => undefined;
  }
}
