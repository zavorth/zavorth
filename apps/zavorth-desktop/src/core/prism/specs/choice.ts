import { asTrimmedString, isRecord, unwrapArray } from './primitives';

/** One selectable option of a choice widget. */
export interface ChoiceOption {
  readonly id: string;
  readonly title: string;
  readonly sub?: string;
}

/**
 * Reads the options of a choice widget.
 *
 * An option without a title is not an option: it would render as an empty
 * row that the operator could select but not understand. Such an entry is
 * dropped instead of being replaced with a placeholder.
 */
export function parseChoiceOptions(raw: unknown): ChoiceOption[] {
  const list = unwrapArray(raw);
  if (list.length === 0) return [];

  const options: ChoiceOption[] = [];
  for (let index = 0; index < list.length; index += 1) {
    const item = list[index];
    if (typeof item === 'string') {
      const title = asTrimmedString(item);
      if (title) options.push({ id: String(index + 1), title });
      continue;
    }
    if (!isRecord(item)) continue;

    const title =
      asTrimmedString(item.title) ??
      asTrimmedString(item.label) ??
      asTrimmedString(item.text);
    if (!title) continue;

    const id = asTrimmedString(item.id) ?? String(index + 1);
    const sub = asTrimmedString(item.sub);
    options.push({ id, title, ...(sub ? { sub } : {}) });
  }
  return options;
}

/** Reads a list of selected option ids from persisted widget state. */
export function parseSelectedOptionIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}
