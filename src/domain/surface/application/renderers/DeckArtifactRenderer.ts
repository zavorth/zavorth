/**
 * Deck Artifact Renderer (PLANO-N Phase 2).
 * Pure deterministic slide deck generator with 16:9 auto-fit layout.
 *
 * Implements rigid scale floor (default 11px), data-zv-clipped="true" overflow detection,
 * data-zv-node-id anchors for slide and element patches, and UnsupportedNodeTypeBlock fallback.
 * Strictly typed (Zero any), English-First, and Linear-grade resilience.
 */

import type {
  ArtifactTree,
  ArtifactNode,
  ArtifactAesthetic,
} from '../contracts/artifact/ArtifactTreeContract.js';
import type { RenderedArtifactOutput } from './DocArtifactRenderer.js';

function escapeHtml(text: string): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Fallback block for unsupported slide node types.
 */
function renderUnsupportedSlideBlock(node: ArtifactNode): string {
  const safeDump = escapeHtml(JSON.stringify(node, null, 2));
  return `<div data-zv-node-id="${escapeHtml(node.nodeId)}" class="zv-unsupported-block" data-zv-unsupported="true">
    <div class="zv-unsupported-header">Unsupported Slide Element: <code>${escapeHtml(node.type)}</code></div>
    <pre class="zv-unsupported-dump">${safeDump}</pre>
  </div>`;
}

/**
 * Calculates adaptive font scale for slide text, bounded by the scale floor.
 * Max capacity for 16:9 slide without truncation: ~1,200 chars.
 * If text length exceeds capacity at 11px floor, triggers clipping.
 */
function evaluateSlideScaleAndClipping(
  textContentLength: number,
  scaleFloorPx: number,
): { fontSizePx: number; isClipped: boolean } {
  // Baseline slide font size: 28px for short titles/bullets
  let calculated = Math.round(28 * Math.pow(0.96, Math.max(0, textContentLength - 100) / 40));

  if (calculated < scaleFloorPx) {
    return {
      fontSizePx: scaleFloorPx,
      isClipped: true,
    };
  }

  // Also clip if text length is extreme (> 1200 characters in a single 16:9 card)
  if (textContentLength > 1200) {
    return {
      fontSizePx: scaleFloorPx,
      isClipped: true,
    };
  }

  return {
    fontSizePx: calculated,
    isClipped: false,
  };
}

/**
 * Renders an individual slide node.
 */
function renderSlideNode(
  slide: ArtifactNode,
  slideIndex: number,
  aesthetic: ArtifactAesthetic,
): string {
  const scaleFloor = aesthetic.typography.scaleFloorPx || 11;

  // Aggregate slide text length
  let totalTextLength = (slide.content || '').length;
  function countText(nodes?: readonly ArtifactNode[]): void {
    if (!nodes) return;
    for (const child of nodes) {
      totalTextLength += (child.content || '').length;
      if (child.children) countText(child.children);
    }
  }
  countText(slide.children);

  const { fontSizePx, isClipped } = evaluateSlideScaleAndClipping(totalTextLength, scaleFloor);

  const clippedAttr = isClipped ? 'data-zv-clipped="true"' : '';
  const clippedBadge = isClipped
    ? `<div class="zv-clipped-indicator" data-zv-clipped-badge="true">Content truncated (${scaleFloor}px scale floor reached)</div>`
    : '';

  const childrenHtml = (slide.children || []).map((child) => renderSlideElement(child)).join('\n');
  const slideContent = slide.content ? `<p class="zv-slide-lead">${escapeHtml(slide.content)}</p>` : '';

  return `<div class="zv-slide" data-zv-node-id="${escapeHtml(slide.nodeId)}" data-zv-slide-index="${slideIndex}" ${clippedAttr} style="--zv-slide-font-size: ${fontSizePx}px;">
    <div class="zv-slide-inner">
      ${slideContent}
      ${childrenHtml}
    </div>
    ${clippedBadge}
    <div class="zv-slide-footer">
      <span class="zv-slide-page-number">${slideIndex + 1}</span>
    </div>
  </div>`;
}

/**
 * Renders an internal element inside a slide.
 */
function renderSlideElement(node: ArtifactNode): string {
  const nodeIdAttr = `data-zv-node-id="${escapeHtml(node.nodeId)}"`;

  switch (node.type) {
    case 'heading': {
      const level = Math.max(1, Math.min(6, Number(node.props.level) || 1));
      return `<h${level} ${nodeIdAttr} class="zv-slide-heading zv-slide-heading-${level}">${escapeHtml(node.content || '')}</h${level}>`;
    }

    case 'paragraph':
      return `<p ${nodeIdAttr} class="zv-slide-paragraph">${escapeHtml(node.content || '')}</p>`;

    case 'list': {
      const items = (node.children || [])
        .map((child) => `<li data-zv-node-id="${escapeHtml(child.nodeId)}">${escapeHtml(child.content || '')}</li>`)
        .join('\n');
      return `<ul ${nodeIdAttr} class="zv-slide-list">\n${items}\n</ul>`;
    }

    case 'chart': {
      const chartTitle = escapeHtml(String(node.props.title || node.content || 'Chart'));
      return `<div ${nodeIdAttr} class="zv-slide-chart"><div class="zv-chart-placeholder">${chartTitle}</div></div>`;
    }

    case 'image': {
      const src = escapeHtml(String(node.props.src || ''));
      const alt = escapeHtml(String(node.props.alt || node.content || ''));
      return `<div ${nodeIdAttr} class="zv-slide-image-wrapper"><img src="${src}" alt="${alt}" class="zv-slide-image" /></div>`;
    }

    case 'code': {
      const lang = escapeHtml(String(node.props.language || 'text'));
      return `<pre ${nodeIdAttr} class="zv-slide-code"><code>${escapeHtml(node.content || '')}</code></pre>`;
    }

    default:
      return renderUnsupportedSlideBlock(node);
  }
}

/**
 * Base CSS for 16:9 slide decks.
 */
const BASE_DECK_CSS = `
.zv-deck-container {
  display: flex;
  flex-direction: column;
  gap: 32px;
  max-width: 1024px;
  margin: 0 auto;
  padding: 32px 16px;
  box-sizing: border-box;
}

.zv-slide {
  position: relative;
  aspect-ratio: 16 / 9;
  width: 100%;
  background: var(--zv-color-background, #ffffff);
  color: var(--zv-color-primary, #0f172a);
  border: 1px solid rgba(0, 0, 0, 0.08);
  border-radius: var(--zv-radius-sm, 12px);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.06);
  box-sizing: border-box;
  padding: 4.5%;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  overflow: hidden;
  font-size: var(--zv-slide-font-size, 20px);
}

.zv-slide[data-zv-clipped="true"] {
  outline: 2px dashed #f59e0b;
}

.zv-clipped-indicator {
  position: absolute;
  top: 12px;
  right: 12px;
  background: rgba(245, 158, 11, 0.95);
  color: #ffffff;
  font-size: 11px;
  font-weight: 600;
  padding: 3px 8px;
  border-radius: 4px;
  pointer-events: none;
  z-index: 10;
}

.zv-slide-inner {
  flex: 1;
  overflow: hidden;
}

.zv-slide-heading-1 {
  font-size: calc(var(--zv-slide-font-size, 20px) * 1.8);
  margin: 0 0 0.4em;
  font-weight: 800;
  line-height: 1.15;
}

.zv-slide-heading-2 {
  font-size: calc(var(--zv-slide-font-size, 20px) * 1.4);
  margin: 0 0 0.3em;
  font-weight: 700;
  line-height: 1.25;
}

.zv-slide-paragraph {
  margin: 0 0 0.8em;
  line-height: 1.4;
}

.zv-slide-footer {
  display: flex;
  justify-content: flex-end;
  font-size: 12px;
  color: rgba(0, 0, 0, 0.4);
}
`;

/**
 * Pure deterministic deck renderer.
 */
export function renderDeckArtifact(tree: ArtifactTree): RenderedArtifactOutput {
  const { tokens } = tree.aesthetic.palette;
  const tokensCss: string[] = [':root {'];

  for (const [k, v] of Object.entries(tokens.color || {})) {
    tokensCss.push(`  --zv-color-${k}: ${v};`);
  }
  for (const [k, v] of Object.entries(tokens.radius || {})) {
    tokensCss.push(`  --zv-radius-${k}: ${v};`);
  }
  tokensCss.push('}');

  const fullCss = `${tokensCss.join('\n')}\n${BASE_DECK_CSS}`;

  // If root nodes are already slides, render them directly; otherwise wrap in slides
  const slides = tree.nodes.filter((n) => n.type === 'slide');
  const slideNodes = slides.length > 0 ? slides : tree.nodes;

  const slidesHtml = slideNodes.map((slide, idx) => renderSlideNode(slide, idx, tree.aesthetic)).join('\n');
  const html = `<div class="zv-deck-container" data-zv-artifact-id="${escapeHtml(tree.artifactId)}" data-zv-aspect="16:9">\n${slidesHtml}\n</div>`;

  return { html, css: fullCss };
}
