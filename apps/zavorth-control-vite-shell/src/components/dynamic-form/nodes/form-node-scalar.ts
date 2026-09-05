import { escapeHtml } from '../../../html-utils.js';
import type { I18nPort } from '../../../shell/ports.js';
import type { FormFieldSchema, FormPath } from '../dynamic-form.types.js';
import { getFieldType } from '../form-schema.js';

export interface ScalarNodeOptions {
  readonly path: FormPath;
  readonly key: string;
  readonly schema: FormFieldSchema;
  readonly value: unknown;
  readonly i18n: I18nPort;
  readonly revealSensitive: boolean;
}

/**
 * Sanitizer-safe markup contract (see inbox-panel.view.ts): only
 * div/span/p/strong/ul/li/code/label/input/select/option/textarea/button
 * with class/id/name/value/type/placeholder/for attributes. Field identity
 * travels in control[name] as `zv-f:<kind>:<dotted-path>`; the element
 * binding reads name/value directly, never data-* attributes. Boolean uses
 * select (the sanitizer strips `checked`); numeric bounds render as hint
 * text (the sanitizer strips min/max/step) and validate on patch.
 */
export const FORM_CONTROL_CLASS = 'zv-f';
export const FORM_SEARCH_NAME = 'zv-f-search';
export const FORM_TOGGLE_ADVANCED_NAME = 'zv-f-toggle-advanced';
export const FORM_ADD_NAME = 'zv-f-add';
export const FORM_REMOVE_NAME = 'zv-f-remove';

export function dottedPath(path: FormPath): string {
  return path.map((segment) => String(segment)).join('.');
}

export function controlName(kind: string, path: FormPath): string {
  return `zv-f:${kind}:${dottedPath(path)}`;
}

function stringify(value: unknown): string {
  if (value === undefined || value === null) return '';
  return String(value);
}

export function renderScalarNode(options: ScalarNodeOptions): string {
  const { path, key, schema, value, i18n, revealSensitive } = options;
  const type = getFieldType(schema);
  const fieldId = `zv-form-${path.map((segment) => String(segment)).join('-')}`;
  const required = schema.required === true ? ` <span>*${escapeHtml(i18n.translate('form.required', 'Required'))}</span>` : '';
  const label = `<label for="${escapeHtml(fieldId)}">${escapeHtml(schema.title ?? key)}${required}</label>`;
  const hint = schema.description ? `<span>${escapeHtml(schema.description)}</span>` : '';

  if (type === 'boolean') {
    const truthy = value === true;
    return `${label}<select id="${escapeHtml(fieldId)}" class="${FORM_CONTROL_CLASS}" name="${escapeHtml(controlName('boolean', path))}">`
      + `<option value="true"${truthy ? ' selected' : ''}>true</option>`
      + `<option value="false"${truthy ? '' : ' selected'}>false</option></select>${hint}`;
  }
  if (type === 'enum') {
    const items = (schema.enum ?? [])
      .map((item) => `<option value="${escapeHtml(item)}"${String(value) === item ? ' selected' : ''}>${escapeHtml(item)}</option>`)
      .join('');
    return `${label}<select id="${escapeHtml(fieldId)}" class="${FORM_CONTROL_CLASS}" name="${escapeHtml(controlName('enum', path))}">${items}</select>${hint}`;
  }
  if (type === 'number' || type === 'integer') {
    const range = schema.minimum !== undefined || schema.maximum !== undefined
      ? `<span>${escapeHtml(`Range: ${schema.minimum ?? '−∞'} … ${schema.maximum ?? '+∞'}`)}</span>`
      : '';
    return `${label}<input id="${escapeHtml(fieldId)}" class="${FORM_CONTROL_CLASS}" type="number" value="${escapeHtml(stringify(value))}" name="${escapeHtml(controlName(type, path))}" />${hint}${range}`;
  }
  const inputType = schema.sensitive === true && !revealSensitive ? 'password' : 'text';
  const placeholder = schema.placeholder ? ` placeholder="${escapeHtml(schema.placeholder)}"` : '';
  return `${label}<input id="${escapeHtml(fieldId)}" class="${FORM_CONTROL_CLASS}" type="${inputType}" value="${escapeHtml(stringify(value))}" name="${escapeHtml(controlName('string', path))}"${placeholder} />${hint}`;
}

export interface CollectionNodeOptions {
  readonly path: FormPath;
  readonly key: string;
  readonly schema: FormFieldSchema;
  readonly value: unknown;
}

export function renderArrayNode(options: CollectionNodeOptions): string {
  const items = Array.isArray(options.value) ? options.value : [];
  const pathText = escapeHtml(dottedPath(options.path));
  const rows = items
    .map((item, index) => `<li><code>${escapeHtml(typeof item === 'string' ? item : JSON.stringify(item))}</code><button type="button" class="zv-f" name="${FORM_REMOVE_NAME}" value="${pathText}:${index}">×</button></li>`)
    .join('');
  return `<ul>${rows}</ul><button type="button" class="zv-f" name="${FORM_ADD_NAME}" value="${pathText}">+</button>`;
}

export function renderJsonNode(options: CollectionNodeOptions): string {
  const text = options.value === undefined ? '' : JSON.stringify(options.value, null, 2);
  return `<textarea class="${FORM_CONTROL_CLASS}" name="${escapeHtml(controlName('json', options.path))}">${escapeHtml(text)}</textarea>`;
}
