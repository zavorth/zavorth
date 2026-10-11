import { clearChildren, createElement } from '../components/ElementBuilder';

export function resolveDiffLineClass(line: string): string {
  if (line.startsWith('+') && !line.startsWith('+++')) {
    return 'z-dock-diff-line z-dock-diff-line--add';
  }
  if (line.startsWith('-') && !line.startsWith('---')) {
    return 'z-dock-diff-line z-dock-diff-line--del';
  }
  return 'z-dock-diff-line';
}

/** Renders a multi-line diff snippet into a container, one span per line. */
export function renderDiffSnippetLines(container: HTMLElement, snippet: string): void {
  clearChildren(container);
  snippet.split('\n').forEach((line, index) => {
    if (index > 0) container.append('\n');
    container.append(createElement('span', { class: resolveDiffLineClass(line), text: line }));
  });
}
