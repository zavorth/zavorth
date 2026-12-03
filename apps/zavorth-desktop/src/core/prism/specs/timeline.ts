import { asTrimmedString, isRecord } from './primitives';

/** One milestone of a timeline. */
export interface TimelineItem {
  readonly id: string;
  readonly title: string;
  readonly status?: string;
  readonly timestamp?: string;
  readonly description?: string;
  readonly actor?: string;
}

/** Reads the milestones of a timeline. An entry without a title is dropped. */
export function parseTimelineItems(raw: unknown): TimelineItem[] {
  if (!Array.isArray(raw)) return [];

  const items: TimelineItem[] = [];
  for (let index = 0; index < raw.length; index += 1) {
    const entry = raw[index];
    if (!isRecord(entry)) continue;

    const title = asTrimmedString(entry.title);
    if (!title) continue;

    const status = asTrimmedString(entry.status);
    const timestamp = asTrimmedString(entry.timestamp);
    const description = asTrimmedString(entry.description);
    const actor = asTrimmedString(entry.actor);

    items.push({
      id: asTrimmedString(entry.id) ?? `step-${index + 1}`,
      title,
      ...(status ? { status } : {}),
      ...(timestamp ? { timestamp } : {}),
      ...(description ? { description } : {}),
      ...(actor ? { actor } : {}),
    });
  }
  return items;
}
