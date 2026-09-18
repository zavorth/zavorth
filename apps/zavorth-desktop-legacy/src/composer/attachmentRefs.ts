/**
 * Composer attachment references.
 *
 * The agent contract is plain text: `@file:"relative/path"` and
 * `@image:"..."` mentions inside the submitted message. These helpers parse
 * that same text into visual chips and remove chips by editing the same text,
 * so what the user sees is exactly what the agent receives.
 */

const REF_PATTERN = /@(file|image):"([^"]*)"/g;

export interface ComposerRefAttachment {
  kind: 'file' | 'image';
  /** Exact matched substring, used for removal. */
  ref: string;
  /** File path or image payload. */
  target: string;
  /** Display name (basename, or empty for pasted image payloads). */
  name: string;
  isDataUrl: boolean;
}

export function parseAttachmentRefs(value: string): ComposerRefAttachment[] {
  const found: ComposerRefAttachment[] = [];
  REF_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = REF_PATTERN.exec(value)) !== null) {
    const kind = match[1] === 'image' ? 'image' : 'file';
    const target = match[2];
    if (!target) continue;
    const isDataUrl = target.startsWith('data:');
    const rawName = target.split('/').pop() || target;
    found.push({
      kind,
      ref: match[0],
      target,
      name: kind === 'image' && isDataUrl ? '' : rawName,
      isDataUrl,
    });
  }
  return found;
}

/** Remove the first occurrence of an attachment ref, tidying leftover spaces. */
export function removeAttachmentRef(value: string, ref: string): string {
  if (!ref || !value.includes(ref)) return value;
  return value.replace(ref, '').replace(/[ \t]{2,}/g, ' ').trim();
}

/** Append an `@` mention trigger so the workspace file picker opens. */
export function appendMentionTrigger(value: string): string {
  if (/@\S*$/.test(value)) return value;
  if (value === '' || /[\s\n]$/.test(value)) return `${value}@`;
  return `${value} @`;
}
