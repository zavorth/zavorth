import React, { useMemo, useState } from 'react';
import { useTranslator } from '@zavorth/ui';
import { setDesktopWidgetState } from '@/core/prism/widgetsStore';
import { isRecord, parseFormFields } from '@/core/prism/specs';
import type { NativeRendererProps } from './types';

export const InteractiveFormRenderer: React.FC<NativeRendererProps> = ({
  widget,
  onSendIntent,
}) => {
  const t = useTranslator();
  const report = isRecord(widget.report) ? widget.report : {};
  const fields = useMemo(() => parseFormFields(report.fields), [report.fields]);
  const [values, setValues] = useState<Record<string, string>>({});

  const singlePlaceholder =
    typeof report.placeholder === 'string' && report.placeholder.trim()
      ? report.placeholder
      : t('composer.clarify.customPlaceholder');

  const hasValues = fields.some((field) => (values[field.name] ?? '').trim().length > 0);

  const handleSubmit = (event: React.FormEvent): void => {
    event.preventDefault();
    const entries = fields
      .map((field) => ({
        label: field.label ?? field.name,
        name: field.name,
        value: (values[field.name] ?? '').trim(),
      }))
      .filter((entry) => entry.value.length > 0);
    if (entries.length === 0) return;

    setDesktopWidgetState(widget.id, { submitted: values });
    if (entries.length === 1 && fields.length === 1) {
      onSendIntent(entries[0].value);
      return;
    }
    onSendIntent(entries.map((entry) => `${entry.label}: ${entry.value}`).join(', '));
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3 p-4">
      <div className="pr-24 text-[13px] font-semibold text-zv-primary">{widget.title}</div>

      {fields.length === 0 ? (
        <div className="py-4 text-center text-[12px] text-zv-muted">{t('common.empty')}</div>
      ) : (
        <div className="flex flex-col gap-2">
          {fields.map((field) => (
            <div key={field.name} className="flex flex-col gap-1">
              {field.label && (
                <label className="text-[11px] font-medium text-zv-secondary">{field.label}</label>
              )}
              <input
                type={field.type}
                value={values[field.name] ?? ''}
                aria-label={field.label ?? field.name}
                onChange={(event) =>
                  setValues((previous) => ({ ...previous, [field.name]: event.target.value }))
                }
                placeholder={field.placeholder ?? singlePlaceholder}
                className="w-full rounded-xl border border-zv-line-subtle bg-zv-sunken/70 px-3 py-2 text-[13px] text-zv-primary placeholder:text-zv-muted focus:border-zv-line focus:outline-none"
              />
            </div>
          ))}
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={!hasValues}
          className="cursor-pointer rounded-full bg-zv-primary px-4 py-1.5 text-[12px] font-semibold text-zv-canvas transition-opacity hover:opacity-90 disabled:cursor-default disabled:opacity-40"
        >
          {t('composer.clarify.submit')}
        </button>
      </div>
    </form>
  );
};
