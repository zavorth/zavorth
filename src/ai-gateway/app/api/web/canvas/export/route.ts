import { NextResponse } from 'next/server';
import {
  designExportFormatIdSchema,
  designExportSnapshotDataUrlSchema,
  type DesignExportRequest,
} from '../../../../../../domain/ecosystem/application/contracts/DesignExportContract.js';
import type { CanvasDocument, CanvasNode } from '../../../../../../domain/surface/canvas/domain/CanvasNodeSchemas.js';
import { createDefaultDesignExportRendererRegistry } from '../../../../../../domain/ecosystem/application/services/design-export/DefaultDesignExportRendererRegistry.js';

export const runtime = 'nodejs';

/**
 * The design export chain behind the studio: the registry assembles once,
 * GET answers which formats exist, POST renders one. Every failure is
 * explained by name - the studio never presents an export failure as a
 * success.
 */
const registry = createDefaultDesignExportRendererRegistry();

export async function GET() {
  const formats = registry.list().map((renderer) => ({
    format: renderer.format,
    label: renderer.label,
    description: renderer.description,
  }));
  return NextResponse.json({ formats });
}

interface ParsedExportBody {
  format: string;
  title: string;
  author?: string;
  document?: CanvasDocument;
  nodes?: readonly CanvasNode[];
  markdownText?: string;
  snapshotDataUrl?: string;
}

function parseExportBody(value: unknown): { ok: true; body: ParsedExportBody } | { ok: false; issues: string[] } {
  if (typeof value !== 'object' || value === null) {
    return { ok: false, issues: ['The export body must be a JSON object.'] };
  }
  const candidate = value as Record<string, unknown>;
  const issues: string[] = [];

  if (typeof candidate.format !== 'string' || candidate.format.length === 0) {
    issues.push('The export body needs a "format" string.');
  } else if (!designExportFormatIdSchema.safeParse(candidate.format).success) {
    issues.push(`The export format "${candidate.format}" is not a lowercase slug.`);
  }
  if (typeof candidate.title !== 'string' || candidate.title.length === 0) {
    issues.push('The export body needs a non-empty "title" string.');
  }
  if (candidate.author !== undefined && typeof candidate.author !== 'string') {
    issues.push('The export "author", when present, must be a string.');
  }
  if (candidate.markdownText !== undefined && typeof candidate.markdownText !== 'string') {
    issues.push('The export "markdownText", when present, must be a string.');
  }
  if (candidate.snapshotDataUrl !== undefined) {
    if (typeof candidate.snapshotDataUrl !== 'string') {
      issues.push('The export "snapshotDataUrl", when present, must be a string.');
    } else if (!designExportSnapshotDataUrlSchema.safeParse(candidate.snapshotDataUrl).success) {
      issues.push('The export "snapshotDataUrl" is not a valid PNG data URL.');
    }
  }
  if (candidate.document !== undefined && (typeof candidate.document !== 'object' || candidate.document === null)) {
    issues.push('The export "document", when present, must be an object.');
  }
  if (candidate.nodes !== undefined && !Array.isArray(candidate.nodes)) {
    issues.push('The export "nodes", when present, must be an array.');
  }
  if (issues.length > 0) {
    return { ok: false, issues };
  }

  return {
    ok: true,
    body: {
      format: candidate.format as string,
      title: candidate.title as string,
      author: candidate.author as string | undefined,
      document: candidate.document as CanvasDocument | undefined,
      nodes: candidate.nodes as readonly CanvasNode[] | undefined,
      markdownText: candidate.markdownText as string | undefined,
      snapshotDataUrl: candidate.snapshotDataUrl as string | undefined,
    },
  };
}

export async function POST(request: Request) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: 'The export request body must be valid JSON.' }, { status: 400 });
  }

  const parsed = parseExportBody(rawBody);
  if (!parsed.ok) {
    return NextResponse.json({ error: (parsed as { ok: false; issues: string[] }).issues.join(' ') }, { status: 400 });
  }

  const resolution = registry.resolve(parsed.body.format);
  if (!resolution.ok) {
    return NextResponse.json({ error: (resolution as { ok: false; issues: string[] }).issues.join(' ') }, { status: 400 });
  }

  const exportRequest: DesignExportRequest = {
    format: parsed.body.format,
    title: parsed.body.title,
    author: parsed.body.author,
    document: parsed.body.document,
    nodes: parsed.body.nodes,
    markdownText: parsed.body.markdownText,
    snapshotDataUrl: parsed.body.snapshotDataUrl,
  };

  try {
    const artifact = await resolution.renderer.render(exportRequest);
    const body = new Uint8Array(artifact.bytes);
    return new NextResponse(body, {
      status: 200,
      headers: {
        'Content-Type': artifact.mimeType,
        'Content-Disposition': `attachment; filename="${artifact.fileName}"`,
        'Content-Length': String(artifact.byteLength),
        'X-Design-Export-Format': artifact.format,
        'X-Design-Export-File-Name': artifact.fileName,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'The export renderer failed.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
