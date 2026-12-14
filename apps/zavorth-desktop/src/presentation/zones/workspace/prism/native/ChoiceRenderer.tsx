import React, { useEffect, useMemo, useState } from 'react';
import { useTranslator } from '@zavorth/ui';
import { recordDesktopWidgetOutcome, setDesktopWidgetState } from '@/core/prism/widgetsStore';
import {
  isRecord,
  parseChoiceOptions,
  parseSelectedOptionIds,
} from '@/core/prism/specs';
import { PRISM_OPTION_ATTRIBUTE, handlePrismOptionKeyDown, type NativeRendererProps } from './types';

export const ChoiceRenderer: React.FC<NativeRendererProps> = ({ widget, onSendIntent }) => {
  const t = useTranslator();
  const report = isRecord(widget.report) ? widget.report : {};
  const question = typeof report.question === 'string' && report.question.trim()
    ? report.question
    : widget.title;
  const description = typeof report.description === 'string' ? report.description : undefined;
  const options = useMemo(() => parseChoiceOptions(report.options), [report.options]);
  const isMulti = widget.template !== 'single-choice' && report.multiSelect !== false;
  const defaultSelected = useMemo(
    () => parseSelectedOptionIds(report.defaultSelected),
    [report.defaultSelected],
  );

  const [selected, setSelected] = useState<string[]>(() => {
    const persisted = isRecord(widget.state)
      ? parseSelectedOptionIds(widget.state.selected)
      : [];
    return persisted.length > 0 ? persisted : defaultSelected;
  });

  useEffect(() => {
    if (isRecord(widget.state) && Array.isArray(widget.state.selected)) {
      setSelected(parseSelectedOptionIds(widget.state.selected));
    }
  }, [widget.state]);

  const handleToggleOption = (optionId: string): void => {
    const next = isMulti
      ? selected.includes(optionId)
        ? selected.filter((id) => id !== optionId)
        : [...selected, optionId]
      : [optionId];
    setSelected(next);
    setDesktopWidgetState(widget.id, { selected: next });
  };

  const selectionLabel = options
    .filter((option) => selected.includes(option.id))
    .map((option) => option.title)
    .join(', ');

  const handleDone = (): void => {
    if (!selectionLabel) return;
    const summary = t('prism.widget.intent.choiceConfirmed', { selection: selectionLabel });
    recordDesktopWidgetOutcome(widget.id, {
      kind: 'choice',
      summary,
      data: { selected: [...selected], selectionLabel },
    });
    onSendIntent(summary);
  };

  const handleSkip = (): void => {
    onSendIntent(t('prism.widget.intent.choiceSkipped'));
  };

  return (
    <div className="flex flex-col gap-2.5 p-4 text-zv-primary">
      <div className="pr-24">
        <div className="text-[14px] font-semibold tracking-tight text-zv-primary">{question}</div>
        {description && <div className="mt-0.5 text-[12px] text-zv-muted">{description}</div>}
      </div>

      {options.length === 0 ? (
        <div className="py-4 text-center text-[12px] text-zv-muted">{t('common.empty')}</div>
      ) : (
        <div className="flex flex-col gap-1.5" onKeyDown={handlePrismOptionKeyDown}>
          {options.map((option, index) => {
            const isSelected = selected.includes(option.id);
            const badgeText =
              option.id.length > 0 && option.id.length <= 2 ? option.id : String(index + 1);
            return (
              <button
                key={option.id}
                type="button"
                {...{ [PRISM_OPTION_ATTRIBUTE]: true }}
                aria-pressed={isSelected}
                onClick={() => handleToggleOption(option.id)}
                className={`flex w-full items-start gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-zv-line bg-zv-overlay/85 text-zv-primary'
                    : 'border-zv-line-subtle/60 bg-transparent text-zv-secondary hover:bg-zv-hover/70 hover:text-zv-primary'
                }`}
              >
                <span
                  className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md font-mono text-[10px] font-bold transition-colors ${
                    isSelected
                      ? 'bg-zv-primary text-zv-canvas'
                      : 'border border-zv-line-subtle bg-zv-sunken text-zv-muted'
                  }`}
                >
                  {badgeText}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-medium leading-snug text-zv-primary">
                    {option.title}
                  </span>
                  {option.sub && (
                    <span className="mt-0.5 block text-[11px] leading-snug text-zv-muted">
                      {option.sub}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div className="flex items-center justify-end gap-2 border-t border-zv-line-subtle/70 pt-2.5">
        <button
          type="button"
          onClick={handleSkip}
          className="rounded-full px-3 py-1 text-[12px] font-medium text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
        >
          {t('team.skip')}
        </button>
        <button
          type="button"
          disabled={selected.length === 0}
          onClick={handleDone}
          className="rounded-full bg-zv-primary px-4 py-1 text-[12px] font-semibold text-zv-canvas transition-opacity hover:opacity-90 cursor-pointer disabled:opacity-40 disabled:cursor-default"
        >
          {t('action.done')}
        </button>
      </div>
    </div>
  );
};
