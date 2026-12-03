import { clearChildren, createElement } from '../components/ElementBuilder';

/** Leading keywords that get a soft accent tint inside diff/code lines. */
const DIFF_KEYWORD_PATTERN = /^(\s*)(const|await|return|function|import|export)\b/;

export function resolveDiffLineClass(line: string): string {
  if (line.startsWith('+') && !line.startsWith('+++')) {
    return 'z-dock-diff-line z-dock-diff-line--add';
  }
  if (line.startsWith('-') && !line.startsWith('---')) {
    return 'z-dock-diff-line z-dock-diff-line--del';
  }
  return 'z-dock-diff-line';
}

/** Appends line content, splitting the gutter sign and tinting keywords. */
function appendLineContent(lineSpan: HTMLElement, line: string): void {
  let rest = line;
  const marker = rest[0];
  if (marker === '+' || marker === '-') {
    lineSpan.append(createElement('span', { class: 'z-dock-diff-sign', text: marker }));
    rest = rest.slice(1);
  }
  const keywordMatch = DIFF_KEYWORD_PATTERN.exec(rest);
  if (!keywordMatch) {
    lineSpan.append(rest);
    return;
  }
  lineSpan.append(keywordMatch[1]);
  lineSpan.append(createElement('span', { class: 'z-diff-kw', text: keywordMatch[2] }));
  lineSpan.append(rest.slice(keywordMatch[0].length));
}

/** Renders a multi-line diff snippet into a container, one span per line. */
export function renderDiffSnippetLines(container: HTMLElement, snippet: string): void {
  clearChildren(container);
  snippet.split('\n').forEach((line, index) => {
    if (index > 0) container.append('\n');
    const lineSpan = createElement('span', { class: resolveDiffLineClass(line) });
    appendLineContent(lineSpan, line);
    container.append(lineSpan);
  });
}
