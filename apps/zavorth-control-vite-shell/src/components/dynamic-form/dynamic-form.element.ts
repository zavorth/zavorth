import { sanitizeRenderedHtml } from '../../html-utils.js';
import type { I18nPort } from '../../shell/ports.js';
import type { DynamicFormProps } from './dynamic-form.types.js';
import { coerceFormFieldValue, parseFormFieldPath, renderDynamicForm } from './dynamic-form.render.js';

export interface DynamicFormBinding {
  readonly refresh: (props: DynamicFormProps) => void;
  readonly destroy: () => void;
}

export function mountDynamicForm(host: HTMLElement, initial: DynamicFormProps, i18n: I18nPort): DynamicFormBinding {
  let current = initial;
  const paint = (): void => {
    host.innerHTML = sanitizeRenderedHtml(renderDynamicForm(current, i18n), { allowTrustedUi: true });
  };

  const onInput = (event: Event): void => {
    const target = event.target instanceof HTMLElement ? event.target : null;
    if (!(target instanceof HTMLInputElement) && !(target instanceof HTMLSelectElement) && !(target instanceof HTMLTextAreaElement)) return;
    if (target.hasAttribute('data-zv-form-search')) return;
    const rawPath = target.getAttribute('data-zv-form-path');
    if (!rawPath) return;
    const kind = target.getAttribute('data-zv-form-kind') ?? 'string';
    const checked = target instanceof HTMLInputElement ? target.checked : false;
    const next = coerceFormFieldValue(kind, target.value, checked);
    const path = parseFormFieldPath(rawPath);
    try {
      current.onPatch(path, next);
    } catch {
      return;
    }
  };

  const onChange = (event: Event): void => {
    const target = event.target instanceof HTMLElement ? event.target : null;
    if (!(target instanceof HTMLInputElement) || target.type !== 'checkbox') {
      onInput(event);
      return;
    }
    onInput(event);
  };

  const onClick = (event: Event): void => {
    const target = event.target instanceof HTMLElement
      ? event.target.closest<HTMLElement>('[data-zv-form-toggle-advanced],[data-zv-form-add],[data-zv-form-remove]')
      : null;
    if (!target) return;
    if (target.hasAttribute('data-zv-form-toggle-advanced')) {
      current = { ...current, showAdvanced: !(current.showAdvanced === true) };
      paint();
      return;
    }
    const addPath = target.getAttribute('data-zv-form-add');
    if (addPath) {
      try {
        current.onPatch(parseFormFieldPath(addPath), undefined);
      } catch {
        return;
      }
    }
    const remove = target.getAttribute('data-zv-form-remove');
    if (remove) {
      const separator = remove.lastIndexOf(':');
      if (separator > 0) {
        try {
          current.onRemove?.(parseFormFieldPath(remove.slice(0, separator)));
        } catch {
          return;
        }
      }
    }
  };

  const onSearch = (event: Event): void => {
    const target = event.target;
    if (target instanceof HTMLInputElement && target.hasAttribute('data-zv-form-search')) {
      current = { ...current, searchQuery: target.value };
      const selectionStart = target.selectionStart ?? target.value.length;
      paint();
      const next = host.querySelector<HTMLInputElement>('[data-zv-form-search]');
      next?.focus();
      try {
        next?.setSelectionRange(selectionStart, selectionStart);
      } catch {
        return;
      }
    }
  };

  host.addEventListener('input', onInput);
  host.addEventListener('change', onChange);
  host.addEventListener('click', onClick);
  host.addEventListener('input', onSearch);
  paint();

  return {
    refresh: (props: DynamicFormProps): void => {
      current = props;
      paint();
    },
    destroy: (): void => {
      host.removeEventListener('input', onInput);
      host.removeEventListener('change', onChange);
      host.removeEventListener('click', onClick);
      host.removeEventListener('input', onSearch);
    },
  };
}
