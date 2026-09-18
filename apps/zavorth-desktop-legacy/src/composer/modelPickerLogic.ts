import { t } from '../i18n';
import type { ModelOption } from '../modelCatalog';

/** Case-insensitive search across label, family, and id. */
export function filterModelOptions(options: ModelOption[], query: string): ModelOption[] {
  const term = query.trim().toLowerCase();
  if (!term) return options;
  return options.filter((option) => {
    return (
      option.label.toLowerCase().includes(term) ||
      option.family.toLowerCase().includes(term) ||
      option.id.toLowerCase().includes(term)
    );
  });
}

/** Group options by family, preserving first-seen order. */
export function groupModelOptionsByFamily(options: ModelOption[]): Array<[string, ModelOption[]]> {
  const groups = new Map<string, ModelOption[]>();
  for (const option of options) {
    const key = option.family || '';
    groups.set(key, [...(groups.get(key) ?? []), option]);
  }
  return [...groups.entries()];
}

export const EFFORT_ORDER = ['low', 'medium', 'high', 'ultra'] as const;

export type EffortValue = (typeof EFFORT_ORDER)[number];

export function effortIndexFor(value: string): number {
  const index = (EFFORT_ORDER as readonly string[]).indexOf(value);
  return index < 0 ? 1 : index;
}

export function effortValueAt(index: number): EffortValue {
  const clamped = Math.min(Math.max(Math.trunc(index), 0), EFFORT_ORDER.length - 1);
  return EFFORT_ORDER[clamped];
}

export function effortOptionsForLocale(): Array<{ value: EffortValue; label: string }> {
  return EFFORT_ORDER.map((value: EffortValue) => ({
    value,
    label: t(`effort.${value}`),
  }));
}
