import { z } from 'zod';
import type {
  PrismTemplateDescriptor,
  PrismTemplateExpansionResult,
  PrismWidgetSize,
} from '../../contracts/IPrismTemplateRepository.js';
import { escapeHtml, getBasePrismStyles, resolveSizeHeight } from './templateUtils.js';

const formFieldSchema = z.object({
  name: z.string().min(1),
  label: z.string().min(1),
  type: z.enum(['text', 'number', 'select', 'switch', 'textarea', 'slider']).optional().default('text'),
  value: z.union([z.string(), z.number(), z.boolean()]).optional(),
  placeholder: z.string().optional(),
  options: z.array(z.object({ label: z.string(), value: z.string() })).optional(),
  min: z.number().optional(),
  max: z.number().optional(),
  step: z.number().optional(),
  required: z.boolean().optional().default(false),
});

const interactiveFormSchema = z.object({
  fields: z.array(formFieldSchema).min(1),
  submitLabel: z.string().optional().default('Submit'),
  actionId: z.string().optional().default('form_submit'),
});

type InteractiveFormProps = z.infer<typeof interactiveFormSchema>;

function renderHtml(title: string, props: InteractiveFormProps, size: PrismWidgetSize): string {
  const fields = props.fields.map((field) => {
    const label = `<label class="pf-label">${escapeHtml(field.label)}</label>`;
    switch (field.type) {
      case 'select':
        return `<div class="pf-field">${label}<select class="pf-input pf-select" name="${escapeHtml(field.name)}" ${field.required ? 'required' : ''}>${(field.options ?? []).map((o) => `<option value="${escapeHtml(o.value)}" ${o.value === String(field.value ?? '') ? 'selected' : ''}>${escapeHtml(o.label)}</option>`).join('')}</select></div>`;
      case 'switch':
        return `<div class="pf-field pf-switch-row">${label}<label class="pf-switch"><input type="checkbox" name="${escapeHtml(field.name)}" ${field.value ? 'checked' : ''} /><span class="pf-switch-slider"></span></label></div>`;
      case 'slider':
        return `<div class="pf-field">${label}<input type="range" class="pf-input pf-slider" name="${escapeHtml(field.name)}" min="${field.min ?? 0}" max="${field.max ?? 100}" step="${field.step ?? 1}" value="${field.value ?? 50}" data-counter-target="${escapeHtml(field.name)}-counter" /><span class="pf-slider-value" id="${escapeHtml(field.name)}-counter">${field.value ?? 50}</span></div>`;
      case 'textarea':
        return `<div class="pf-field">${label}<textarea class="pf-input pf-textarea" name="${escapeHtml(field.name)}" placeholder="${escapeHtml(field.placeholder ?? '')}" ${field.required ? 'required' : ''}>${escapeHtml(String(field.value ?? ''))}</textarea></div>`;
      case 'number':
        return `<div class="pf-field">${label}<input type="number" class="pf-input" name="${escapeHtml(field.name)}" value="${escapeHtml(String(field.value ?? ''))}" placeholder="${escapeHtml(field.placeholder ?? '')}" ${field.required ? 'required' : ''} /></div>`;
      default:
        return `<div class="pf-field">${label}<input type="text" class="pf-input" name="${escapeHtml(field.name)}" value="${escapeHtml(String(field.value ?? ''))}" placeholder="${escapeHtml(field.placeholder ?? '')}" ${field.required ? 'required' : ''} /></div>`;
    }
  }).join('\n');

  const fieldsData = safeJson(props.fields);

  return `
  <style>
    ${getBasePrismStyles()}
    .pf-form { display: flex; flex-direction: column; gap: 14px; }
    .pf-field { display: flex; flex-direction: column; gap: 4px; }
    .pf-label { font-size: 12px; font-weight: 500; color: var(--text-primary); }
    .pf-input { background: var(--bg-raised); border: 1px solid var(--border-subtle); border-radius: 6px; color: var(--text-primary); padding: 8px 12px; font-size: 13px; width: 100%; outline: none; transition: border-color 0.15s; }
    .pf-input:focus { border-color: var(--accent-color); }
    .pf-input::placeholder { color: var(--text-muted); }
    .pf-select { appearance: auto; }
    .pf-textarea { min-height: 72px; resize: vertical; }
    .pf-switch-row { flex-direction: row; justify-content: space-between; align-items: center; }
    .pf-switch { position: relative; width: 40px; height: 22px; display: inline-block; }
    .pf-switch input { opacity: 0; width: 0; height: 0; }
    .pf-switch-slider { position: absolute; inset: 0; background: var(--bg-raised); border: 1px solid var(--border-subtle); border-radius: 11px; cursor: pointer; transition: 0.2s; }
    .pf-switch-slider::before { content: ''; position: absolute; width: 16px; height: 16px; border-radius: 50%; left: 2px; top: 2px; background: var(--text-muted); transition: 0.2s; }
    .pf-switch input:checked + .pf-switch-slider { background: var(--accent-color); border-color: var(--accent-color); }
    .pf-switch input:checked + .pf-switch-slider::before { transform: translateX(18px); background: white; }
    .pf-slider { accent-color: var(--accent-color); }
    .pf-slider-row { flex-direction: row; align-items: center; }
    .pf-slider-value { font-size: 12px; color: var(--accent-color); min-width: 30px; text-align: right; font-variant-numeric: tabular-nums; }
    .pf-submit { background: var(--accent-color); color: white; border: none; border-radius: 6px; padding: 8px 20px; font-size: 13px; font-weight: 600; cursor: pointer; align-self: flex-start; transition: opacity 0.15s; }
    .pf-submit:hover { opacity: 0.9; }
    .pf-submit:disabled { opacity: 0.5; cursor: default; }
  </style>
  <div class="prism-container">
    <div class="prism-header">${escapeHtml(title)}</div>
    <form class="pf-form" id="prismForm">
      ${fields}
      <button type="submit" class="pf-submit">${escapeHtml(props.submitLabel)}</button>
    </form>
  </div>
  <script>
  (function() {
    var fieldsDef = ${fieldsData};
    var form = document.getElementById('prismForm');
    fieldsDef.forEach(function(f) {
      if (f.type === 'slider') {
        var slider = form.querySelector('[name="' + f.name + '"]');
        var counter = document.getElementById(f.name + '-counter');
        if (slider && counter) {
          slider.addEventListener('input', function() { counter.textContent = slider.value; });
        }
      }
    });
    if (form) {
      form.addEventListener('submit', function(e) {
        e.preventDefault();
        if (!navigator.userActivation || navigator.userActivation.isActive) {
          var data = {};
          fieldsDef.forEach(function(f) {
            var el = form.querySelector('[name="' + f.name + '"]');
            if (el) data[f.name] = f.type === 'switch' ? el.checked : el.value;
          });
          try { window.parent.postMessage({ type: 'prism:action', actionId: ${JSON.stringify(props.actionId)}, payload: data }, '*'); } catch(e) {}
        }
      });
    }
  })();
  </script>`;
}

function safeJson(data: unknown): string {
  return JSON.stringify(data).replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<!--');
}

function degrade(props: InteractiveFormProps, title?: string): string {
  const header = title ? `[${title}]` : '';
  const lines = props.fields.map((f) => {
    const value = f.value !== undefined ? ` (default: ${f.value})` : '';
    const req = f.required ? ' [required]' : '';
    const opts = f.options ? ` options: ${f.options.map((o) => o.label).join(', ')}` : '';
    return `  ${f.label} (${f.type})${value}${req}${opts}`;
  });
  return `${header}\n${lines.join('\n')}\nSubmit: ${props.submitLabel}`;
}

export const InteractiveFormTemplate: PrismTemplateDescriptor<InteractiveFormProps> = {
  id: 'interactive-form',
  name: 'Interactive Form',
  description: 'Dynamic form with text, number, select, switch, textarea and slider inputs. Submits via structured action.',
  category: 'interactive',
  schema: interactiveFormSchema as z.ZodType<InteractiveFormProps>,
  supportedChannels: ['web', 'desktop', 'cli', 'telegram', 'discord', 'whatsapp'],
  defaultSize: 'expanded',
  promptSignature: 'interactive-form: { fields: [{ name, label, type? "text"|"number"|"select"|"switch"|"textarea"|"slider", value?, placeholder?, options?: [{label,value}], min?, max?, step?, required? }], submitLabel?, actionId? }',
  expand(input) {
    const parsed = interactiveFormSchema.safeParse(input.props);
    if (!parsed.success) {
      throw new Error(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
    }
    const size = input.size ?? this.defaultSize;
    return {
      templateId: this.id,
      title: input.title,
      size,
      html: renderHtml(input.title, parsed.data, size),
      css: getBasePrismStyles(),
      jsFunctions: '',
      jsExpressions: [],
      externalScripts: [],
      initialHeight: resolveSizeHeight(size),
    };
  },
  degradeToText(props, title) {
    const parsed = interactiveFormSchema.safeParse(props);
    if (!parsed.success) return title ?? '[interactive-form]';
    return degrade(parsed.data, title);
  },
};
