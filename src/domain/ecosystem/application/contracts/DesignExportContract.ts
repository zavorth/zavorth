/**
 * Design export — one item, many renderers.
 *
 * The export chain is the fourth layer of the design foundation: the studio
 * item, once composed, leaves the studio in whatever format the operator
 * needs. A renderer is a pluggable unit that knows one format; the registry
 * knows them all. The contract deliberately does not enumerate formats —
 * well-known ids are constants, not a closed set, so a new format arrives as
 * a new renderer and nothing else changes.
 *
 * Every renderer fails closed with the offending cause named: a request with
 * no content is refused, not rendered as an empty success — the studio
 * explains an export failure, never presents one as a success.
 *
 * This module is dependency-free and deterministic, the same discipline as
 * the token, tweak and design-system layers. The renderers themselves live
 * with the services and carry the real format libraries behind this seam.
 */

import { CONTRACTS } from '../../../../contracts/registry.js';
import { z } from 'zod';
import type {
  CanvasDocument,
  CanvasNode,
} from '../../../surface/canvas/domain/CanvasNodeSchemas.js';

export const ZAVORTH_DESIGN_EXPORT_CONTRACT_VERSION = CONTRACTS.ZAVORTH_DESIGN_EXPORT;

/** Well-known format ids. An open set — every renderer may register any slug. */
export const DESIGN_EXPORT_FORMAT_PDF = 'pdf' as const;
export const DESIGN_EXPORT_FORMAT_PPTX = 'pptx' as const;
export const DESIGN_EXPORT_FORMAT_GOOGLE_SLIDES = 'google-slides' as const;
export const DESIGN_EXPORT_FORMAT_CANVA = 'canva' as const;
export const DESIGN_EXPORT_FORMAT_ZIP = 'zip' as const;

/** A format id is a lowercase slug, so it can name files, menus and errors. */
export const designExportFormatIdSchema = z
  .string()
  .regex(/^[a-z][a-z0-9-]*$/, 'A format id is a lowercase slug (letters, digits, dashes).');

/**
 * A snapshot must be a PNG data URL. The prefix is checked at the boundary
 * so a malformed capture is refused by name, not rendered into an artifact.
 */
export const designExportSnapshotDataUrlSchema = z
  .string()
  .regex(/^data:image\/png;base64,/, 'A snapshot must be a PNG data URL (data:image/png;base64,…).');

/**
 * What gets exported: the studio item's content in the same shape the PDF
 * port already consumes — the chain composes that request, it does not
 * invent a parallel document model.
 */
export interface DesignExportRequest {
  readonly format: string;
  readonly title: string;
  readonly author?: string;
  readonly document?: CanvasDocument;
  readonly nodes?: readonly CanvasNode[];
  readonly markdownText?: string;
  /**
   * A visual capture of the canvas surface the operator is looking at, as a
   * PNG data URL. Optional and format-agnostic: renderers that can embed an
   * image do (the deck gains a full-bleed snapshot slide, the bundle gains
   * snapshot.png); renderers that cannot simply ignore it, and an export
   * without it stays content-based. The surface captures it client-side
   * only while a preview is visible.
   */
  readonly snapshotDataUrl?: string;
}

/** One rendered artifact, ready to hand to the operator's filesystem. */
export interface DesignExportArtifact {
  readonly format: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly bytes: Buffer;
  readonly byteLength: number;
  readonly exportedAt: string;
}

/** A renderer self-describes: the format it owns and what it honestly produces. */
export interface DesignExportRenderer {
  readonly format: string;
  readonly label: string;
  readonly description: string;
  render(request: DesignExportRequest): Promise<DesignExportArtifact>;
}

export type DesignExportRendererResolution =
  | { ok: true; renderer: DesignExportRenderer; issues?: undefined }
  | { ok: false; issues: string[] };

export type DesignExportLineExtraction =
  | { ok: true; lines: string[]; issues?: undefined }
  | { ok: false; issues: string[] };

/** The same page size the PDF service has always paginated by. */
export const DESIGN_EXPORT_LINES_PER_PAGE = 38;

/**
 * The request's content as display lines, mirroring the walk the PDF
 * service has frozen: cards, metrics, flows, tickers and containers in
 * order, then the markdown text. A request with no content is refused —
 * an empty export is a failure, not an artifact.
 */
export function extractDesignExportLines(request: DesignExportRequest): DesignExportLineExtraction {
  const lines: string[] = [];
  const title = request.title || request.document?.title || '';
  if (title) {
    lines.push(title.toUpperCase());
    lines.push('');
  }
  if (request.author) {
    lines.push(`Author: ${request.author}`);
    lines.push('');
  }
  const nodes = request.document?.nodes ?? request.nodes;
  if (nodes && nodes.length > 0) {
    appendNodeLines(nodes, lines);
  }
  if (request.markdownText) {
    const markdownLines = request.markdownText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    lines.push(...markdownLines);
  }
  const meaningful = lines.filter((line) => line.trim().length > 0);
  if (meaningful.length === 0) {
    return { ok: false, issues: ['The export request carries no content to render.'] };
  }
  return { ok: true, lines };
}

/** Splits display lines into pages of the size every renderer paginates by. */
export function paginateDesignExportLines(lines: readonly string[]): string[][] {
  const pages: string[][] = [];
  let current: string[] = [];
  for (const line of lines) {
    current.push(line);
    if (current.length >= DESIGN_EXPORT_LINES_PER_PAGE) {
      pages.push(current);
      current = [];
    }
  }
  if (current.length > 0 || pages.length === 0) {
    pages.push(current);
  }
  return pages;
}

/** A filesystem-safe file stem, the same sanitization the PDF port applies. */
export function designExportFileStem(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9_-]+/g, '_') || 'document';
}

/**
 * The registry owns the plug-in seam: registering a renderer makes a format
 * exist, unregistering makes it disappear, and asking for a format nobody
 * registered is a named failure listing what is available.
 */
export class DesignExportRendererRegistry {
  private readonly renderers = new Map<string, DesignExportRenderer>();

  public register(renderer: DesignExportRenderer): void {
    const parsedFormat = designExportFormatIdSchema.safeParse(renderer.format);
    if (!parsedFormat.success) {
      throw new Error(
        `A design export renderer declared an invalid format id "${renderer.format}": ${parsedFormat.error.issues[0]?.message ?? 'not a lowercase slug.'}`,
      );
    }
    const existing = this.renderers.get(renderer.format);
    if (existing) {
      throw new Error(
        `The design export format "${renderer.format}" is already registered by "${existing.label}"; a second renderer ("${renderer.label}") must unregister first.`,
      );
    }
    this.renderers.set(renderer.format, renderer);
  }

  public unregister(format: string): boolean {
    return this.renderers.delete(format);
  }

  public resolve(format: string): DesignExportRendererResolution {
    const renderer = this.renderers.get(format);
    if (!renderer) {
      const available = this.list().map((entry) => entry.format).join(', ');
      return {
        ok: false,
        issues: [
          `No design export renderer is registered for "${format}". Registered formats: ${available || 'none'}.`,
        ],
      };
    }
    return { ok: true, renderer };
  }

  public supports(format: string): boolean {
    return this.renderers.has(format);
  }

  public list(): readonly DesignExportRenderer[] {
    return [...this.renderers.values()];
  }
}

function appendNodeLines(nodes: readonly CanvasNode[], output: string[]): void {
  for (const node of nodes) {
    switch (node.type) {
      case 'card':
        output.push(`[CARD] ${node.title}`);
        output.push(node.body);
        output.push('');
        break;
      case 'metric':
        output.push(
          `[METRIC] ${node.label}: ${node.value} ${node.unit || ''} ${node.delta ? `(${node.delta})` : ''}`,
        );
        output.push('');
        break;
      case 'flow':
        output.push(`[FLOW] ${node.title}`);
        node.steps.forEach((step: { label: string; status?: string }, idx: number) => {
          output.push(`  ${idx + 1}. ${step.label} (${step.status || 'pending'})`);
        });
        output.push('');
        break;
      case 'ticker':
        output.push(
          `[TICKER] ${node.items.map((item: { label: string; value: string }) => `${item.label}: ${item.value}`).join(' | ')}`,
        );
        output.push('');
        break;
      case 'container':
        output.push(`--- Container (${node.layout || 'stack'}) ---`);
        appendNodeLines(node.children, output);
        output.push('-----------------------------');
        output.push('');
        break;
    }
  }
}
