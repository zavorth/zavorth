export interface TerminalTranscript {
  readonly lines: readonly string[];
  readonly lineCount: number;
}

export function appendTranscriptChunk(lines: readonly string[], chunk: string, maxLines: number): readonly string[] {
  const next = [...lines];
  const parts = chunk.split(/\r?\n/);
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index] ?? '';
    if (index === 0 && next.length > 0) {
      next[next.length - 1] = `${next[next.length - 1] ?? ''}${part}`;
    } else if (index === 0) {
      next.push(part);
    } else {
      next.push(part);
    }
  }
  while (next.length > 0 && next.length > maxLines) next.shift();
  return next;
}

export function tailTranscript(lines: readonly string[], count: number): readonly string[] {
  if (count <= 0) return [];
  return lines.slice(Math.max(0, lines.length - count));
}
