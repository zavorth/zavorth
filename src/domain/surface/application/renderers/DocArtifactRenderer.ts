/**
 * Doc Artifact Renderer (PLANO-N Phase 2).
 * Pure deterministic transformation: ArtifactTree -> { html: string, css: string }.
 *
 * Implements fluid typography clamps, DesignTokenSet CSS variables,
 * data-zv-node-id attributes for surgical patching, and UnsupportedNodeTypeBlock fallback.
 * Strictly typed (Zero any), English-First, and Linear-grade resilience.
 */

import type {
  ArtifactTree,
  ArtifactNode,
  ArtifactMark,
  ArtifactAesthetic,
} from '../contracts/artifact/ArtifactTreeContract.js';

export interface RenderedArtifactOutput {
  readonly html: string;
  readonly css: string;
}

function escapeHtml(text: string): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Wraps text content with formatted HTML marks.
 */
function applyMarksToHtml(text: string, marks?: readonly ArtifactMark[]): string {
  let escaped = escapeHtml(text);
  if (!marks || marks.length === 0) return escaped;

  for (const mark of marks) {
    switch (mark) {
      case 'bold':
        escaped = `<strong>${escaped}</strong>`;
        break;
      case 'italic':
        escaped = `<em>${escaped}</em>`;
        break;
      case 'strike':
        escaped = `<s>${escaped}</s>`;
        break;
      case 'code':
        escaped = `<code>${escaped}</code>`;
        break;
      case 'highlight':
        escaped = `<mark>${escaped}</mark>`;
        break;
      case 'link':
        escaped = `<a href="#">${escaped}</a>`;
        break;
    }
  }
  return escaped;
}

/**
 * Fallback block for unsupported or unknown node types.
 */
function renderUnsupportedBlock(node: ArtifactNode): string {
  const safeDump = escapeHtml(JSON.stringify(node, null, 2));
  return `<div data-zv-node-id="${escapeHtml(node.nodeId)}" class="zv-unsupported-block" data-zv-unsupported="true">
    <div class="zv-unsupported-header">Unsupported Node Type: <code>${escapeHtml(node.type)}</code></div>
    <pre class="zv-unsupported-dump">${safeDump}</pre>
  </div>`;
}

/**
 * Recursively renders an ArtifactNode to semantic HTML.
 */
function renderNodeToHtml(node: ArtifactNode): string {
  const nodeIdAttr = `data-zv-node-id="${escapeHtml(node.nodeId)}"`;

  switch (node.type) {
    case 'section': {
      const childrenHtml = (node.children || []).map(renderNodeToHtml).join('\n');
      return `<section ${nodeIdAttr} class="zv-section">\n${childrenHtml}\n</section>`;
    }

    case 'heading': {
      const level = Math.max(1, Math.min(6, Number(node.props.level) || 1));
      const content = applyMarksToHtml(node.content || '', node.marks);
      return `<h${level} ${nodeIdAttr} class="zv-heading zv-heading-${level}">${content}</h${level}>`;
    }

    case 'paragraph': {
      const content = applyMarksToHtml(node.content || '', node.marks);
      const childrenHtml = (node.children || []).map(renderNodeToHtml).join('');
      return `<p ${nodeIdAttr} class="zv-paragraph">${content}${childrenHtml}</p>`;
    }

    case 'list': {
      const isOrdered = node.props.kind === 'ordered';
      const tag = isOrdered ? 'ol' : 'ul';
      const itemsHtml = (node.children || [])
        .map((child) => `<li data-zv-node-id="${escapeHtml(child.nodeId)}">${applyMarksToHtml(child.content || '', child.marks)}</li>`)
        .join('\n');
      return `<${tag} ${nodeIdAttr} class="zv-list zv-list-${isOrdered ? 'ordered' : 'unordered'}">\n${itemsHtml}\n</${tag}>`;
    }

    case 'table': {
      const rowsHtml = (node.children || []).map(renderNodeToHtml).join('\n');
      return `<div class="zv-table-wrapper"><table ${nodeIdAttr} class="zv-table">\n${rowsHtml}\n</table></div>`;
    }

    case 'code': {
      const language = escapeHtml(String(node.props.language || 'text'));
      const codeContent = escapeHtml(node.content || '');
      return `<pre ${nodeIdAttr} class="zv-code-block" data-language="${language}"><code class="language-${language}">${codeContent}</code></pre>`;
    }

    case 'image': {
      const src = escapeHtml(String(node.props.src || ''));
      const alt = escapeHtml(String(node.props.alt || node.content || ''));
      return `<figure ${nodeIdAttr} class="zv-figure"><img src="${src}" alt="${alt}" class="zv-image" /><figcaption>${alt}</figcaption></figure>`;
    }

    case 'note': {
      const content = applyMarksToHtml(node.content || '', node.marks);
      const childrenHtml = (node.children || []).map(renderNodeToHtml).join('\n');
      return `<blockquote ${nodeIdAttr} class="zv-note">\n<p>${content}</p>\n${childrenHtml}\n</blockquote>`;
    }

    case 'embed': {
      const src = escapeHtml(String(node.props.src || ''));
      return `<div ${nodeIdAttr} class="zv-embed"><iframe src="${src}" sandbox="allow-scripts" title="embedded content"></iframe></div>`;
    }

    case 'unsupported':
      return renderUnsupportedBlock(node);

    default:
      return renderUnsupportedBlock(node);
  }
}

/**
 * Generates CSS custom properties from the aesthetic palette tokens.
 */
function generateTokensCss(aesthetic: ArtifactAesthetic): string {
  const { tokens } = aesthetic.palette;
  const lines: string[] = [':root {'];

  // Colors
  for (const [k, v] of Object.entries(tokens.color || {})) {
    lines.push(`  --zv-color-${k}: ${v};`);
  }
  // Spacing
  for (const [k, v] of Object.entries(tokens.spacing || {})) {
    lines.push(`  --zv-space-${k}: ${v};`);
  }
  // Typography
  for (const [k, v] of Object.entries(tokens.typography || {})) {
    lines.push(`  --zv-font-${k}: ${v};`);
  }
  // Radius
  for (const [k, v] of Object.entries(tokens.radius || {})) {
    lines.push(`  --zv-radius-${k}: ${v};`);
  }
  // Shadow
  for (const [k, v] of Object.entries(tokens.shadow || {})) {
    lines.push(`  --zv-shadow-${k}: ${v};`);
  }

  // Fluid typography scale clamps
  const ratio = aesthetic.typography.ratio || 1.25;
  const floorPx = aesthetic.typography.scaleFloorPx || 11;

  lines.push(`  --zv-scale-ratio: ${ratio};`);
  lines.push(`  --zv-scale-floor-px: ${floorPx}px;`);
  lines.push(`  --zv-font-title: clamp(1.75rem, 1.2rem + 2.5vw, 3.5rem);`);
  lines.push(`  --zv-font-subtitle: clamp(1.25rem, 1rem + 1.2vw, 2.25rem);`);
  lines.push(`  --zv-font-body: clamp(${floorPx}px, 0.85rem + 0.5vw, 1.25rem);`);
  lines.push(`  --zv-line-height: calc(1.35em + 0.25vw);`);

  lines.push('}');
  return lines.join('\n');
}

/**
 * Core base CSS for document rendering.
 */
const BASE_DOC_CSS = `
body {
  margin: 0;
  padding: 0;
  font-family: var(--zv-font-fontSans, system-ui, -apple-system, sans-serif);
  font-size: var(--zv-font-body);
  line-height: var(--zv-line-height);
  color: var(--zv-color-primary, #111827);
  background-color: var(--zv-color-background, #ffffff);
}

.zv-doc-container {
  max-width: 860px;
  margin: 0 auto;
  padding: clamp(16px, 4vw, 48px);
  box-sizing: border-box;
}

.zv-heading-1 { font-size: var(--zv-font-title); line-height: 1.15; margin: 1.2em 0 0.5em; font-weight: 800; }
.zv-heading-2 { font-size: var(--zv-font-subtitle); line-height: 1.25; margin: 1.1em 0 0.4em; font-weight: 700; }
.zv-heading-3 { font-size: calc(var(--zv-font-body) * 1.35); margin: 1em 0 0.3em; font-weight: 600; }
.zv-paragraph { margin: 0 0 1em; }

.zv-code-block {
  background: #0f172a;
  color: #f8fafc;
  padding: 16px;
  border-radius: var(--zv-radius-sm, 6px);
  overflow-x: auto;
  font-size: max(var(--zv-scale-floor-px), 13px);
}

.zv-note {
  border-left: 4px solid var(--zv-color-primary, #2563eb);
  padding: 12px 18px;
  margin: 1.2em 0;
  background: rgba(37, 99, 235, 0.05);
  border-radius: 0 var(--zv-radius-sm, 6px) var(--zv-radius-sm, 6px) 0;
}

.zv-table {
  width: 100%;
  border-collapse: collapse;
  margin: 1.5em 0;
}
.zv-table th, .zv-table td {
  border: 1px solid rgba(0, 0, 0, 0.1);
  padding: 8px 12px;
  text-align: left;
}

.zv-unsupported-block {
  border: 1px dashed #94a3b8;
  background: #f1f5f9;
  color: #475569;
  padding: 12px;
  margin: 12px 0;
  border-radius: 6px;
}
.zv-unsupported-header {
  font-weight: 600;
  margin-bottom: 6px;
}
.zv-unsupported-dump {
  margin: 0;
  font-size: 11px;
  max-height: 160px;
  overflow: auto;
}
`;

/**
 * Pure deterministic document renderer.
 */
export function renderDocArtifact(tree: ArtifactTree): RenderedArtifactOutput {
  const tokensCss = generateTokensCss(tree.aesthetic);
  const fullCss = `${tokensCss}\n${BASE_DOC_CSS}`;

  const bodyNodesHtml = tree.nodes.map(renderNodeToHtml).join('\n');
  const html = `<div class="zv-doc-container" data-zv-artifact-id="${escapeHtml(tree.artifactId)}">\n${bodyNodesHtml}\n</div>`;

  return { html, css: fullCss };
}
