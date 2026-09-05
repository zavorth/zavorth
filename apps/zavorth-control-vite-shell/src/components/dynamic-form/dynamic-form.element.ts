import { sanitizeRenderedHtml } from '../../html-utils.js';
import type { I18nPort } from '../../shell/ports.js';
import type { DynamicFormProps } from './dynamic-form.types.js';
import {
  coerceFormFieldValue,
  parseControlName,
  parseFormFieldPath,
  renderDynamicForm,
} from './dynamic-form.render.js';
import { FORM_ADD_NAME, FORM_REMOVE_NAME, FORM_SEARCH_NAME, FORM_TOGGLE_ADVANCED_NAME } from './nodes/form-node-scalar.js';

export interface DynamicFormBinding {
  readonly refresh: (props: DynamicFormProps) => void;
  readonly destroy: () => void;
}

function controlOf(target: EventTarget | null): HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null {
  if (
    target instanceof HTMLInputElement ||
    target instanceof HTMLSelectElement ||
    target instanceof HTMLTextAreaElement
  ) {
    return target;
  }
  return null;
}

export function mountDynamicForm(host: HTMLElement, initial: DynamicFormProps, i18n: I18nPort): DynamicFormBinding {
  let current = initial;
  const paint = (): void => {
    host.innerHTML = sanitizeRenderedHtml(renderDynamicForm(current, i18n), { allowTrustedUi: true });
  };

  const onFieldInput = (event: Event): void => {
    const target = controlOf(event.target);
    if (!target || target.name === FORM_SEARCH_NAME) return;
    const parsed = parseControlName(target.name);
    if (!parsed) return;
    let next: unknown;
    try {
      next = coerceFormFieldValue(parsed.kind, target.value);
    } catch {
      return;
    }
    try {
      current.onPatch(parsed.path, next);
    } catch {
      return;
    }
  };

  const onClick = (event: Event): void => {
    const target = event.target instanceof HTMLElement
      ? event.target.closest('button.zv-f')
      : null;
    if (!(target instanceof HTMLButtonElement)) return;
    if (target.name === FORM_TOGGLE_ADVANCED_NAME) {
      current = { ...current, showAdvanced: !(current.showAdvanced === true) };
      paint();
      return;
    }
    if (target.name === FORM_ADD_NAME && target.value) {
      try {
        current.onPatch(parseFormFieldPath(target.value), undefined);
      } catch {
        return;
      }
      return;
    }
    if (target.name === FORM_REMOVE_NAME && target.value) {
      const separator = target.value.lastIndexOf(':');
      if (separator > 0) {
        const arrayPath = parseFormFieldPath(target.value.slice(0, separator));
        const index = Number(target.value.slice(separator + 1));
        if (Number.isInteger(index)) {
          try {
            current.onRemove?.([...arrayPath, index]);
          } catch {
            return;
          }
        }
      }
    }
  };

  const onSearch = (event: Event): void => {
    const target = event.target;
    if (target instanceof HTMLInputElement && target.name === FORM_SEARCH_NAME) {
      current = { ...current, searchQuery: target.value };
      const selectionStart = target.selectionStart ?? target.value.length;
      paint();
      const next = host.querySelector<HTMLInputElement>(`input[name="${FORM_SEARCH_NAME}"]`);
      next?.focus();
      try {
        next?.setSelectionRange(selectionStart, selectionStart);
      } catch {
        return;
      }
    }
  };

  host.addEventListener('input', onFieldInput);
  host.addEventListener('change', onFieldInput);
  host.addEventListener('click', onClick);
  host.addEventListener('input', onSearch);
  paint();

  return {
    refresh: (props: DynamicFormProps): void => {
      current = props;
      paint();
    },
    destroy: (): void => {
      host.removeEventListener('input', onFieldInput);
      host.removeEventListener('change', onFieldInput);
      host.removeEventListener('click', onClick);
      host.removeEventListener('input', onSearch);
    },
  };
}
