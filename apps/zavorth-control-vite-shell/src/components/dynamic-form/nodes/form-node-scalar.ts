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

function stringify(value: unknown): string {
  if (value === undefined || value === null) return '';
  return String(value);
}

export function renderScalarNode(options: ScalarNodeOptions): string {
  const { path, key, schema, value, i18n, revealSensitive } = options;
  const type = getFieldType(schema);
  const fieldId = `zv-form-${path.map((segment) => String(segment)).join('-')}`;
  const required = schema.required === true ? ` <small>*${escapeHtml(i18n.translate('form.required', 'Required'))}</small>` : '';
  const label = `<label for="${escapeHtml(fieldId)}">${escapeHtml(schema.title ?? key)}${required}</label>`;
  const hint = schema.description ? `<small>${escapeHtml(schema.description)}</small>` : '';
  const pathAttr = escapeHtml(path.map((segment) => String(segment)).join('.'));

  if (type === 'boolean') {
    const checked = value === true ? ' checked' : '';
    return `${label}<input id="${escapeHtml(fieldId)}" type="checkbox" data-zv-form-path="${pathAttr}" data-zv-form-kind="boolean"${checked} />${hint}`;
  }
  if (type === 'enum') {
    const items = (schema.enum ?? [])
      .map((item) => `<option value="${escapeHtml(item)}"${String(value) === item ? ' selected' : ''}>${escapeHtml(item)}</option>`)
      .join('');
    return `${label}<select id="${escapeHtml(fieldId)}" data-zv-form-path="${pathAttr}" data-zv-form-kind="enum">${items}</select>${hint}`;
  }
  if (type === 'number' || type === 'integer') {
    const min = schema.minimum !== undefined ? ` min="${schema.minimum}"` : '';
    const max = schema.maximum !== undefined ? ` max="${schema.maximum}"` : '';
    const step = type === 'integer' ? ' step="1"' : ' step="any"';
    return `${label}<input id="${escapeHtml(fieldId)}" type="number" value="${escapeHtml(stringify(value))}" data-zv-form-path="${pathAttr}" data-zv-form-kind="${type}"${min}${max}${step} />${hint}`;
  }
  const inputType = schema.sensitive === true && !revealSensitive ? 'password' : 'text';
  const placeholder = schema.placeholder ? ` placeholder="${escapeHtml(schema.placeholder)}"` : '';
  return `${label}<input id="${escapeHtml(fieldId)}" type="${inputType}" value="${escapeHtml(stringify(value))}" data-zv-form-path="${pathAttr}" data-zv-form-kind="string"${placeholder} />${hint}`;
}

export interface CollectionNodeOptions {
  readonly path: FormPath;
  readonly key: string;
  readonly schema: FormFieldSchema;
  readonly value: unknown;
}

export function renderArrayNode(options: CollectionNodeOptions): string {
  const items = Array.isArray(options.value) ? options.value : [];
  const pathAttr = escapeHtml(options.path.map((segment) => String(segment)).join('.'));
  const rows = items
    .map((item, index) => `<li><code>${escapeHtml(typeof item === 'string' ? item : JSON.stringify(item))}</code><button type="button" data-zv-form-remove="${pathAttr}:${index}">×</button></li>`)
    .join('');
  return `<ul data-zv-form-array="${pathAttr}">${rows}</ul><button type="button" data-zv-form-add="${pathAttr}">+</button>`;
}

export function renderJsonNode(options: CollectionNodeOptions): string {
  const pathAttr = escapeHtml(options.path.map((segment) => String(segment)).join('.'));
  const text = options.value === undefined ? '' : JSON.stringify(options.value, null, 2);
  return `<textarea data-zv-form-path="${pathAttr}" data-zv-form-kind="json" rows="4">${escapeHtml(text)}</textarea>`;
}
