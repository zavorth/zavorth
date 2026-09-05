import { escapeHtml } from '../../html-utils.js';
import type { I18nPort } from '../../shell/ports.js';
import type { DynamicFormProps } from './dynamic-form.types.js';
import type { FormChrome } from './form-chrome.port.js';
import { filterPropertiesBySearch } from './form-search.js';
import { splitSchemaByTier } from './form-tiers.js';
import { FORM_SEARCH_NAME, FORM_TOGGLE_ADVANCED_NAME } from './nodes/form-node-scalar.js';
import { renderFormNode } from './nodes/form-node.js';

export const defaultFormChrome: FormChrome = {
  wrapGroup: (title: string, body: string): string =>
    `<div class="zv-form-group"><p><strong>${escapeHtml(title)}</strong></p>${body}</div>`,
  wrapField: (label: string, control: string, hint: string): string =>
    `<div class="zv-form-field"><div>${escapeHtml(label)}</div>${control}${hint ? `<span>${escapeHtml(hint)}</span>` : ''}</div>`,
};

export function renderDynamicForm(props: DynamicFormProps, i18n: I18nPort, chrome: FormChrome = defaultFormChrome): string {
  const filtered = filterPropertiesBySearch(props.schema.properties, props.searchQuery ?? '');
  const keys = Object.keys(filtered);
  if (keys.length === 0) {
    return `<div class="zv-form"><p>${escapeHtml(i18n.translate('form.noResults', 'No settings match this filter.'))}</p></div>`;
  }
  const { common, advanced } = splitSchemaByTier(filtered, props.uiHints);
  const renderEntry = (key: string, schema: (typeof common)[number]['schema']): string => {
    const node = renderFormNode({
      path: [key],
      fieldKey: key,
      schema,
      value: props.value[key],
      i18n,
      revealSensitive: props.revealSensitive ?? false,
    });
    return `<div class="zv-form-field">${node}</div>`;
  };
  const searchBox = `<input type="search" class="zv-f" name="${FORM_SEARCH_NAME}" placeholder="${escapeHtml(i18n.translate('form.searchPlaceholder', 'Filter settings…'))}" value="${escapeHtml(props.searchQuery ?? '')}" />`;
  const commonBody = common.map(({ key, schema }) => renderEntry(key, schema)).join('');
  const showAdvanced = props.showAdvanced === true;
  const toggleLabel = showAdvanced
    ? i18n.translate('form.hideAdvanced', 'Hide advanced')
    : i18n.translate('form.showAdvanced', 'Show advanced');
  const advancedBody = advanced.length > 0 && showAdvanced
    ? advanced.map(({ key, schema }) => renderEntry(key, schema)).join('')
    : '';
  const advancedToggle = advanced.length > 0
    ? `<button type="button" class="zv-f" name="${FORM_TOGGLE_ADVANCED_NAME}" value="">${escapeHtml(toggleLabel)} (${advanced.length})</button>`
    : '';
  return `<div class="zv-form">${searchBox}${commonBody}${advancedToggle}${advancedBody}</div>`;
}

export function parseFormFieldPath(raw: string): Array<string | number> {
  return raw
    .split('.')
    .filter((segment) => segment.length > 0)
    .map((segment) => (/^\d+$/.test(segment) ? Number(segment) : segment));
}

export function coerceFormFieldValue(kind: string, raw: string): unknown {
  switch (kind) {
    case 'boolean':
      return raw === 'true';
    case 'number':
      return raw === '' ? undefined : Number(raw);
    case 'integer':
      return raw === '' ? undefined : Math.trunc(Number(raw));
    case 'json':
      if (!raw.trim()) return undefined;
      try {
        return JSON.parse(raw) as unknown;
      } catch {
        return raw;
      }
    default:
      return raw;
  }
}

export function parseControlName(name: string): { kind: string; path: Array<string | number> } | null {
  if (!name.startsWith('zv-f:')) return null;
  const rest = name.slice('zv-f:'.length);
  const separator = rest.indexOf(':');
  if (separator <= 0) return null;
  return { kind: rest.slice(0, separator), path: parseFormFieldPath(rest.slice(separator + 1)) };
}
