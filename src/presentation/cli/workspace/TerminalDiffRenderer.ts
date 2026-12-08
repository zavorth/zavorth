import {
  ANSI,
  paint,
  resolveTerminalCapabilities,
  type TerminalCapabilityContext,
} from './TerminalCapabilities.js';

export interface RenderTerminalDiffOptions {
  readonly maxLines?: number | undefined;
  readonly capabilities?: Partial<TerminalCapabilityContext> | undefined;
}

/** Renders a unified diff cleanly for terminal output with line numbers and bounded height. */
export function renderTerminalDiff(
  rawDiff: string,
  options: RenderTerminalDiffOptions = {},
): string {
  const ctx = resolveTerminalCapabilities(options.capabilities);
  const maxLines = Math.max(10, options.maxLines ?? 120);
  const inputLines = rawDiff.split(/\r?\n/);

  let filePath = 'patch';
  let added = 0;
  let removed = 0;
  let oldLine = 1;
  let newLine = 1;
  const bodyLines: string[] = [];

  for (const line of inputLines) {
    if (line.startsWith('+++ ')) {
      const candidate = line.slice(4).trim().replace(/^b\//, '');
      if (candidate && candidate !== '/dev/null') filePath = candidate;
      continue;
    }
    if (line.startsWith('diff --git ') || line.startsWith('--- ')) {
      continue;
    }
    const hunkMatch = /^@@\s+-(\d+)(?:,\d+)?\s+\+(\d+)(?:,\d+)?\s+@@(.*)$/.exec(line);
    if (hunkMatch) {
      oldLine = Number(hunkMatch[1]);
      newLine = Number(hunkMatch[2]);
      bodyLines.push(paint(`  ${line}`, ANSI.muted, ctx));
      continue;
    }
    if (line.startsWith('+')) {
      added += 1;
      const gutter = paint(`     ${String(newLine++).padStart(4)} `, ANSI.dim, ctx);
      bodyLines.push(`${gutter}${paint(`+ ${line.slice(1)}`, ANSI.success, ctx)}`);
      continue;
    }
    if (line.startsWith('-')) {
      removed += 1;
      const gutter = paint(`${String(oldLine++).padStart(4)}      `, ANSI.dim, ctx);
      bodyLines.push(`${gutter}${paint(`- ${line.slice(1)}`, ANSI.error, ctx)}`);
      continue;
    }
    if (line.startsWith(' ')) {
      const gutter = paint(
        `${String(oldLine++).padStart(4)} ${String(newLine++).padStart(4)} `,
        ANSI.dim,
        ctx,
      );
      bodyLines.push(`${gutter}  ${line.slice(1)}`);
    }
  }

  if (added === 0 && removed === 0) return '';

  const visibleBody = bodyLines.slice(0, maxLines);
  const hiddenCount = bodyLines.length - visibleBody.length;
  const bar = ctx.unicodeEnabled ? '─' : '-';
  const divider = paint(bar.repeat(Math.min(72, ctx.width)), ANSI.muted, ctx);
  const header = `${paint(filePath, ANSI.bold, ctx)}  ${paint(`+${added}`, ANSI.success, ctx)} ${paint(`-${removed}`, ANSI.error, ctx)}`;

  const output = [header, divider, ...visibleBody];
  if (hiddenCount > 0) {
    output.push(paint(`  … +${hiddenCount} more lines hidden`, ANSI.dim, ctx));
  }
  output.push(divider);
  return output.join('\n');
}
