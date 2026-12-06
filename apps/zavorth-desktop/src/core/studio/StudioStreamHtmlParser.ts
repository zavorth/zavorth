/**
 * Pure incremental HTML stream extractor for live Studio previews.
 *
 * Extracts completed `<style>...</style>` rules and completed top-level visual
 * elements inside `<body>` (drilling past a single outer `<main>` / wrapper
 * container if present) so each card/section can be mounted and animated the
 * instant the LLM closes its tag.
 */

export interface ExtractedStreamBlocks {
  readonly stylesCss: string;
  readonly blocksHtml: readonly string[];
}

const VOID_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

function extractCompletedStyles(html: string): string {
  const styles: string[] = [];
  let cursor = 0;
  const lower = html.toLowerCase();

  while (cursor < html.length) {
    const openIdx = lower.indexOf('<style', cursor);
    if (openIdx === -1) break;
    const openEnd = html.indexOf('>', openIdx);
    if (openEnd === -1) break;
    const closeIdx = lower.indexOf('</style>', openEnd + 1);
    if (closeIdx === -1) break;
    styles.push(html.slice(openEnd + 1, closeIdx));
    cursor = closeIdx + '</style>'.length;
  }

  return styles.join('\n');
}

function scanCompletedSiblingElements(fragment: string): string[] {
  const blocks: string[] = [];
  const len = fragment.length;
  let i = 0;

  while (i < len) {
    const start = fragment.indexOf('<', i);
    if (start === -1) break;

    // Skip comments, doctypes, closing tags
    if (
      fragment.startsWith('<!--', start) ||
      fragment.startsWith('<!', start) ||
      fragment.startsWith('</', start)
    ) {
      const endTag = fragment.startsWith('<!--', start)
        ? fragment.indexOf('-->', start + 4)
        : fragment.indexOf('>', start + 2);
      if (endTag === -1) break;
      i = endTag + (fragment.startsWith('<!--', start) ? 3 : 1);
      continue;
    }

    // Read tag name
    let nameEnd = start + 1;
    while (nameEnd < len && /[a-zA-Z0-9-]/.test(fragment[nameEnd] ?? '')) {
      nameEnd += 1;
    }
    const rootTag = fragment.slice(start + 1, nameEnd).toLowerCase();
    if (!rootTag) {
      i = start + 1;
      continue;
    }

    const openTagClose = fragment.indexOf('>', nameEnd);
    if (openTagClose === -1) break;

    const selfClosing = fragment[openTagClose - 1] === '/' || VOID_TAGS.has(rootTag);
    if (selfClosing) {
      if (rootTag !== 'script' && rootTag !== 'style') {
        blocks.push(fragment.slice(start, openTagClose + 1));
      }
      i = openTagClose + 1;
      continue;
    }

    // Track balanced nesting for rootTag
    let depth = 1;
    let scan = openTagClose + 1;
    let closedAt = -1;

    while (scan < len && depth > 0) {
      const nextLt = fragment.indexOf('<', scan);
      if (nextLt === -1) break;

      if (fragment.startsWith('<!--', nextLt)) {
        const cEnd = fragment.indexOf('-->', nextLt + 4);
        if (cEnd === -1) break;
        scan = cEnd + 3;
        continue;
      }

      const isClose = fragment[nextLt + 1] === '/';
      let tStart = nextLt + (isClose ? 2 : 1);
      let tEnd = tStart;
      while (tEnd < len && /[a-zA-Z0-9-]/.test(fragment[tEnd] ?? '')) {
        tEnd += 1;
      }
      const tag = fragment.slice(tStart, tEnd).toLowerCase();
      const gt = fragment.indexOf('>', tEnd);
      if (gt === -1) break;

      if (tag === rootTag) {
        if (isClose) {
          depth -= 1;
          if (depth === 0) {
            closedAt = gt + 1;
            break;
          }
        } else if (fragment[gt - 1] !== '/' && !VOID_TAGS.has(tag)) {
          depth += 1;
        }
      }
      scan = gt + 1;
    }

    if (closedAt === -1) {
      // Tag is still streaming — stop here; if it is an outer `<main>` / `<div class="shell">`
      // wrapper that has already streamed completed inner children, extract those inner children!
      if (rootTag === 'main' || rootTag === 'div') {
        const innerBlocks = scanCompletedSiblingElements(fragment.slice(openTagClose + 1));
        if (innerBlocks.length > 0) {
          const openTag = fragment.slice(start, openTagClose + 1);
          const closeTag = `</${rootTag}>`;
          for (const inner of innerBlocks) {
            blocks.push(`${openTag}${inner}${closeTag}`);
          }
        }
      }
      break;
    }

    if (rootTag !== 'script' && rootTag !== 'style') {
      blocks.push(fragment.slice(start, closedAt));
    }
    i = closedAt;
  }

  return blocks;
}

export function extractCompletedStreamBlocks(accumulatedHtml: string): ExtractedStreamBlocks {
  const stylesCss = extractCompletedStyles(accumulatedHtml);
  const lower = accumulatedHtml.toLowerCase();
  const bodyOpen = lower.indexOf('<body');
  if (bodyOpen === -1) {
    return { stylesCss, blocksHtml: [] };
  }
  const bodyTagEnd = accumulatedHtml.indexOf('>', bodyOpen);
  if (bodyTagEnd === -1) {
    return { stylesCss, blocksHtml: [] };
  }
  const bodyClose = lower.indexOf('</body>', bodyTagEnd + 1);
  const bodyInner =
    bodyClose === -1
      ? accumulatedHtml.slice(bodyTagEnd + 1)
      : accumulatedHtml.slice(bodyTagEnd + 1, bodyClose);

  const blocksHtml = scanCompletedSiblingElements(bodyInner);
  return { stylesCss, blocksHtml };
}
