import { z } from 'zod';
import type {
  PrismTemplateDescriptor,
  PrismTemplateExpansionResult,
  PrismWidgetSize,
} from '../../application/contracts/IPrismTemplateRepository.js';
import {
  escapeHtml,
  getBasePrismStyles,
  resolveSizeHeight,
  safeJsonScript,
} from './templateUtils.js';
import { CHANNEL_IDS } from '../../../channels/catalog/ChannelIdentifiers.js';

export const formFieldOptionSchema = z.object({
  label: z.string(),
  value: z.union([z.string(), z.number()]),
});

export const formFieldSchema = z.object({
  id: z.string().trim().min(1, "Field ID is required"),
  label: z.string().trim().min(1, "Field label is required"),
  type: z.enum([
    'text',
    'number',
    'select',
    'slider',
    'switch',
    'textarea',
    'checkbox',
  ]),
  defaultValue: z.unknown().optional(),
  placeholder: z.string().optional(),
  options: z.array(formFieldOptionSchema).optional(),
  min: z.number().optional(),
  max: z.number().optional(),
  step: z.number().optional(),
  required: z.boolean().optional().default(false),
});

export const interactiveFormPropsSchema = z.object({
  description: z.string().optional(),
  fields: z.array(formFieldSchema).min(1, "At least one form field is required"),
  submitLabel: z.string().optional().default('Submit'),
  actionId: z.string().optional().default('form_submit'),
  resetLabel: z.string().optional(),
});

export type InteractiveFormProps = z.infer<typeof interactiveFormPropsSchema>;

export class InteractiveFormTemplate
  implements PrismTemplateDescriptor<InteractiveFormProps> {
  public readonly id = 'interactive-form';
  public readonly name = 'Interactive Form';
  public readonly description =
    'Generates interactive forms with text inputs, sliders, toggles, selects, and structured action submission.';
  public readonly category = 'interactive' as const;
  public readonly schema = interactiveFormPropsSchema;
  public readonly supportedChannels = [
    'web',
    'desktop',
    'cli',
    CHANNEL_IDS.telegram,
    CHANNEL_IDS.discord,
    'whatsapp',
  ] as const;
  public readonly defaultSize: PrismWidgetSize = 'expanded';
  public readonly promptSignature =
    '{ fields: Array<{ id: string, label: string, type: "text"|"number"|"select"|"slider"|"switch"|"textarea"|"checkbox", options?: Array<{label: string, value: string|number}>, min?: number, max?: number, defaultValue?: unknown }>, submitLabel?: string, actionId?: string, description?: string }';

  public expand(input: {
    readonly title: string;
    readonly size?: PrismWidgetSize;
    readonly props: InteractiveFormProps;
  }): PrismTemplateExpansionResult {
    const validated = this.schema.parse(input.props);
    const size = input.size ?? this.defaultSize;
    const initialHeight = resolveSizeHeight(size, 360);

    const descriptionHtml = validated.description
      ? `<div class="prism-subtitle">${escapeHtml(validated.description)}</div>`
      : '';

    const fieldsHtml = validated.fields
      .map((field) => {
        const reqStar = field.required ? '<span class="prism-required">*</span>' : '';
        const defVal = field.defaultValue !== undefined ? String(field.defaultValue) : '';

        let inputElement = '';
        if (field.type === 'textarea') {
          inputElement = `
            <textarea id="field_${escapeHtml(field.id)}" name="${escapeHtml(field.id)}"
              class="prism-input prism-textarea" placeholder="${escapeHtml(field.placeholder || '')}"
              ${field.required ? 'required' : ''}>${escapeHtml(defVal)}</textarea>`;
        } else if (field.type === 'select') {
          const opts = (field.options || [])
            .map((opt) => {
              const selected = String(opt.value) === defVal ? 'selected' : '';
              return `<option value="${escapeHtml(opt.value)}" ${selected}>${escapeHtml(opt.label)}</option>`;
            })
            .join('');
          inputElement = `
            <select id="field_${escapeHtml(field.id)}" name="${escapeHtml(field.id)}" class="prism-input prism-select" ${field.required ? 'required' : ''}>
              ${opts}
            </select>`;
        } else if (field.type === 'slider') {
          const min = field.min ?? 0;
          const max = field.max ?? 100;
          const step = field.step ?? 1;
          const current = defVal || String(min);
          inputElement = `
            <div class="prism-slider-wrap">
              <input type="range" id="field_${escapeHtml(field.id)}" name="${escapeHtml(field.id)}"
                class="prism-slider" min="${min}" max="${max}" step="${step}" value="${escapeHtml(current)}" />
              <span class="prism-slider-val" id="val_${escapeHtml(field.id)}">${escapeHtml(current)}</span>
            </div>`;
        } else if (field.type === 'switch' || field.type === 'checkbox') {
          const checked = defVal === 'true' || field.defaultValue === true ? 'checked' : '';
          inputElement = `
            <label class="prism-switch-wrap">
              <input type="checkbox" id="field_${escapeHtml(field.id)}" name="${escapeHtml(field.id)}" ${checked} />
              <span class="prism-switch-slider"></span>
            </label>`;
        } else {
          // text or number
          const type = field.type === 'number' ? 'number' : 'text';
          inputElement = `
            <input type="${type}" id="field_${escapeHtml(field.id)}" name="${escapeHtml(field.id)}"
              class="prism-input" value="${escapeHtml(defVal)}" placeholder="${escapeHtml(field.placeholder || '')}"
              ${field.required ? 'required' : ''} />`;
        }

        return `
          <div class="prism-form-group">
            <label for="field_${escapeHtml(field.id)}" class="prism-form-label">
              ${escapeHtml(field.label)} ${reqStar}
            </label>
            ${inputElement}
          </div>
        `;
      })
      .join('');

    const html = `
      <div class="prism-container prism-form-container">
        <div class="prism-header">
          <div>
            <div class="prism-title">${escapeHtml(input.title || 'Form')}</div>
            ${descriptionHtml}
          </div>
          <span class="prism-badge prism-badge-info">INTERACTIVE</span>
        </div>
        <form id="prismForm" class="prism-form-body">
          ${fieldsHtml}
          <div class="prism-form-actions">
            <button type="submit" class="prism-btn prism-btn-primary" id="formSubmitBtn">
              ${escapeHtml(validated.submitLabel || 'Submit')}
            </button>
            <div id="formFeedback" class="prism-form-feedback" style="display:none;"></div>
          </div>
        </form>
      </div>
    `.trim();

    const css = `
      ${getBasePrismStyles()}

      .prism-form-container {
        padding: 14px;
        gap: 12px;
      }

      .prism-form-body {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }

      .prism-form-group {
        display: flex;
        flex-direction: column;
        gap: 5px;
      }

      .prism-form-label {
        font-size: 12px;
        font-weight: 500;
        color: var(--prism-text-muted);
      }

      .prism-required {
        color: var(--prism-danger);
      }

      .prism-input {
        background: var(--prism-bg);
        border: 1px solid var(--prism-border);
        border-radius: 6px;
        padding: 7px 10px;
        font-size: 13px;
        color: var(--prism-text);
        outline: none;
        width: 100%;
        transition: border-color 0.15s ease;
      }

      .prism-input:focus {
        border-color: var(--prism-border-focus);
      }

      .prism-textarea {
        resize: vertical;
        min-height: 60px;
      }

      .prism-select {
        cursor: pointer;
      }

      .prism-slider-wrap {
        display: flex;
        align-items: center;
        gap: 12px;
      }

      .prism-slider {
        flex: 1;
        accent-color: var(--prism-accent);
      }

      .prism-slider-val {
        font-size: 12px;
        font-weight: 600;
        min-width: 32px;
        text-align: right;
        color: var(--prism-text);
      }

      .prism-switch-wrap {
        position: relative;
        display: inline-block;
        width: 38px;
        height: 20px;
      }

      .prism-switch-wrap input {
        opacity: 0;
        width: 0;
        height: 0;
      }

      .prism-switch-slider {
        position: absolute;
        cursor: pointer;
        top: 0; left: 0; right: 0; bottom: 0;
        background-color: rgba(255, 255, 255, 0.15);
        border-radius: 20px;
        transition: 0.2s;
      }

      .prism-switch-slider:before {
        position: absolute;
        content: "";
        height: 14px;
        width: 14px;
        left: 3px;
        bottom: 3px;
        background-color: white;
        border-radius: 50%;
        transition: 0.2s;
      }

      input:checked + .prism-switch-slider {
        background-color: var(--prism-accent);
      }

      input:checked + .prism-switch-slider:before {
        transform: translateX(18px);
      }

      .prism-form-actions {
        display: flex;
        align-items: center;
        gap: 10px;
        padding-top: 6px;
      }

      .prism-btn-primary {
        background: var(--prism-accent);
        border: 1px solid var(--prism-accent);
        color: #ffffff;
        font-weight: 600;
        padding: 6px 14px;
        border-radius: 6px;
        cursor: pointer;
        transition: opacity 0.15s ease;
      }

      .prism-btn-primary:hover {
        opacity: 0.9;
      }

      .prism-form-feedback {
        font-size: 12px;
        color: #3fb950;
      }
    `.trim();

    const config = {
      actionId: validated.actionId || 'form_submit',
      fields: validated.fields.map((f) => ({ id: f.id, type: f.type })),
    };

    const jsFunctions = `
      function initPrismForm(config) {
        const form = document.getElementById('prismForm');
        const feedback = document.getElementById('formFeedback');

        // Bind live slider labels
        config.fields.forEach(f => {
          if (f.type === 'slider') {
            const el = document.getElementById('field_' + f.id);
            const valEl = document.getElementById('val_' + f.id);
            if (el && valEl) {
              el.addEventListener('input', () => { valEl.textContent = el.value; });
            }
          }
        });

        if (form) {
          form.addEventListener('submit', (e) => {
            e.preventDefault();
            const payload = {};
            config.fields.forEach(f => {
              const el = document.getElementById('field_' + f.id);
              if (!el) return;
              if (f.type === 'switch' || f.type === 'checkbox') {
                payload[f.id] = el.checked;
              } else if (f.type === 'number' || f.type === 'slider') {
                payload[f.id] = Number(el.value);
              } else {
                payload[f.id] = el.value;
              }
            });

            // Dispatch postMessage to parent host
            const eventPayload = {
              type: 'prism:action',
              actionId: config.actionId,
              data: payload,
              timestamp: Date.now()
            };
            window.parent.postMessage(eventPayload, '*');

            if (window.PrismState && typeof window.PrismState.submitAction === 'function') {
              window.PrismState.submitAction(config.actionId, payload).catch(function(err) { window.__zvLastSubmitError = String(err); });
              window.PrismState.patch(payload).catch(function(err) { window.__zvLastSubmitError = String(err); });
            }

            if (feedback) {
              feedback.textContent = 'Submitted successfully!';
              feedback.style.display = 'inline';
              setTimeout(() => { feedback.style.display = 'none'; }, 2500);
            }
          });
        }
      }
    `.trim();

    const jsExpressions = [
      `initPrismForm(${safeJsonScript(config)});`,
    ];

    return {
      templateId: this.id,
      title: input.title || 'Form',
      size,
      html,
      css,
      jsFunctions,
      jsExpressions,
      externalScripts: [],
      initialHeight,
    };
  }

  public degradeToText(props: InteractiveFormProps, title?: string): string {
    const validated = this.schema.parse(props);
    const header = `[FORM: ${title || 'Interactive Form'}]`;
    const fieldLines = validated.fields.map((f) => {
      const def = f.defaultValue !== undefined ? ` (default: ${f.defaultValue})` : '';
      return `  - ${f.label} [${f.type}]${def}`;
    });
    return `${header}\n${fieldLines.join('\n')}\nAction on submit: ${validated.actionId || 'form_submit'}`;
  }
}
