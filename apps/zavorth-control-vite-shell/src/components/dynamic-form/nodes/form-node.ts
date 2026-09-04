import { escapeHtml } from '../../../html-utils.js';
import type { I18nPort } from '../../../shell/ports.js';
import type { FormFieldSchema, FormPath } from '../dynamic-form.types.js';
import { getFieldType } from '../form-schema.js';
import { renderArrayNode, renderJsonNode, renderScalarNode } from './form-node-scalar.js';

export interface FormNodeOptions {
  readonly path: FormPath;
  readonly fieldKey: string;
  readonly schema: FormFieldSchema;
  readonly value: unknown;
  readonly i18n: I18nPort;
  readonly revealSensitive: boolean;
}

export function renderFormNode(options: FormNodeOptions): string {
  const { path, fieldKey, schema, value, i18n, revealSensitive } = options;
  const type = getFieldType(schema);

  if (type === 'object' && schema.properties) {
    const children = Object.entries(schema.properties)
      .map(([childKey, childSchema]) =>
        renderFormNode({
          path: [...path, childKey],
          fieldKey: childKey,
          schema: childSchema,
          value: (value as Record<string, unknown> | undefined)?.[childKey],
          i18n,
          revealSensitive,
        }),
      )
      .join('');
    return `<fieldset data-zv-form-object="${escapeHtml(path.map((segment) => String(segment)).join('.'))}"><legend>${escapeHtml(schema.title ?? fieldKey)}</legend>${children}</fieldset>`;
  }
  if (type === 'array') {
    return renderArrayNode({ path, key: fieldKey, schema, value });
  }
  if (type === 'object' || type === 'json') {
    return renderJsonNode({ path, key: fieldKey, schema, value });
  }
  if (type === 'string' || type === 'number' || type === 'integer' || type === 'boolean' || type === 'enum') {
    return renderScalarNode({ path, key: fieldKey, schema, value, i18n, revealSensitive });
  }
  return `<p>${escapeHtml(i18n.translate('form.unsupported', 'Unsupported field'))}: ${escapeHtml(fieldKey)}</p>`;
}
