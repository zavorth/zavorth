import fs from 'fs';
import path from 'path';
import { BaseTool } from './BaseTool.js';
import { buildToolExecutionFailure, serializeToolFailure } from './ToolExecutionFailure.js';
import type { ToolDefinition } from '@zavorth/domain/providers/domain/ports/ILanguageModelProvider.ts';
import type {
  CanonicalDocumentTable,
  CanonicalSheet,
  CanonicalSlide,
  DocumentFormat,
} from '../../documents/contracts/UniversalDocumentContracts.js';
import { UniversalDocumentGeneratorService } from '../../documents/application/UniversalDocumentGeneratorService.js';
import { logger } from '../../../logger.js';

export class DocumentGenerateTool extends BaseTool {
  public readonly name = 'document_generate';

  public readonly description =
    'Generates professional documents natively across all formats: DOCX (Word), XLSX (Excel), PPTX (PowerPoint), PDF, Markdown, CSV, TSV, HTML, or JSON. Supports converting raw markdown or structured tables/sheets directly into binary Office or PDF documents without external dependencies.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      title: {
        type: 'string',
        description: 'Document title.',
      },
      format: {
        type: 'string',
        description: "Target format: 'docx', 'xlsx', 'pptx', 'pdf', 'markdown', 'md', 'csv', 'tsv', 'html', or 'json'.",
      },
      content: {
        type: 'string',
        description: 'Markdown content or body text to render. Headings, bullet points, and tables in markdown will be automatically parsed into native document elements.',
      },
      description: {
        type: 'string',
        description: 'Optional document subtitle, description, or executive summary.',
      },
      author: {
        type: 'string',
        description: 'Author or organization name.',
      },
      file_name: {
        type: 'string',
        description: 'Custom output file name (e.g., quarterly_report.docx).',
      },
      output_dir: {
        type: 'string',
        description: 'Output directory path where the file will be saved. Defaults to workspace or runtime artifacts directory.',
      },
      tables: {
        type: 'array',
        description: 'Optional structured tables to include, each with headers: string[] and rows: string[][].',
        items: {
          type: 'object',
          properties: {
            headers: { type: 'array', items: { type: 'string' } },
            rows: { type: 'array', items: { type: 'array', items: { type: 'string' } } },
          },
          required: ['headers', 'rows'],
        },
      },
      sheets: {
        type: 'array',
        description: 'For XLSX spreadsheets: array of sheets with name, headers, and rows.',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            headers: { type: 'array', items: { type: 'string' } },
            rows: { type: 'array', items: { type: 'array' } },
          },
          required: ['name', 'rows'],
        },
      },
      slides: {
        type: 'array',
        description: 'For PPTX presentations: array of slides with title, subtitle, and bulletPoints.',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            subtitle: { type: 'string' },
            bulletPoints: { type: 'array', items: { type: 'string' } },
          },
          required: ['title'],
        },
      },
    },
    required: ['title', 'format'],
  };

  public async execute(args: Record<string, unknown>): Promise<string> {
    const title = typeof args.title === 'string' ? args.title.trim() : 'Untitled Document';
    const rawFormat = typeof args.format === 'string' ? args.format.trim() : 'markdown';
    const content = typeof args.content === 'string' ? args.content : undefined;
    const description = typeof args.description === 'string' ? args.description : undefined;
    const author = typeof args.author === 'string' ? args.author : undefined;
    const customFileName = typeof args.file_name === 'string' ? args.file_name.trim() : undefined;
    const outputDir =
      typeof args.output_dir === 'string'
        ? args.output_dir.trim()
        : path.join(process.cwd(), 'data', 'runtime', 'artifacts');

    try {
      const parsedTables = parseCanonicalTables(args.tables);
      const generatorService = UniversalDocumentGeneratorService.getInstance();
      const generated = await generatorService.generate(
        {
          title,
          description,
          author,
          rawMarkdown: content,
          ...(parsedTables ? { sections: [{ heading: title, tables: parsedTables }] } : {}),
          sheets: parseCanonicalSheets(args.sheets),
          slides: parseCanonicalSlides(args.slides),
        },
        rawFormat as DocumentFormat,
      );

      // Ensure directory exists
      if (!fs.existsSync(outputDir)) {
        fs.mkdirSync(outputDir, { recursive: true });
      }

      const finalFileName = customFileName || generated.fileName;
      const fullPath = path.join(outputDir, finalFileName);

      fs.writeFileSync(fullPath, generated.buffer);

      return JSON.stringify(
        {
          status: 'success',
          file_name: finalFileName,
          file_path: fullPath,
          format: generated.format,
          byte_length: generated.byteLength,
          mime_type: generated.mimeType,
          metadata: generated.metadata,
        },
        null,
        2,
      );
    } catch (error: unknown) {
      logger.error('[DocumentGenerateTool] Generation failed', error);
      return serializeToolFailure(
        buildToolExecutionFailure({
          error,
          code: 'VALIDATION_ERROR',
          operation: 'document generation',
        }),
      );
    }
  }
}

function parseCanonicalTables(input: unknown): CanonicalDocumentTable[] | undefined {
  if (!Array.isArray(input)) return undefined;
  const result: CanonicalDocumentTable[] = [];
  for (const item of input) {
    if (typeof item === 'object' && item !== null && 'headers' in item && 'rows' in item) {
      const tbl = item as { headers?: unknown[]; rows?: unknown[][] };
      result.push({
        headers: Array.isArray(tbl.headers) ? tbl.headers.map(String) : [],
        rows: Array.isArray(tbl.rows)
          ? tbl.rows.map((r) => (Array.isArray(r) ? r.map(String) : []))
          : [],
      });
    }
  }
  return result.length > 0 ? result : undefined;
}

function parseCanonicalSheets(input: unknown): CanonicalSheet[] | undefined {
  if (!Array.isArray(input)) return undefined;
  const result: CanonicalSheet[] = [];
  for (const item of input) {
    if (typeof item === 'object' && item !== null && 'name' in item && 'rows' in item) {
      const sheet = item as { name: string; headers?: unknown[]; rows: unknown[][] };
      result.push({
        name: String(sheet.name),
        headers: Array.isArray(sheet.headers) ? sheet.headers.map(String) : undefined,
        rows: Array.isArray(sheet.rows)
          ? sheet.rows.map((r) =>
              Array.isArray(r)
                ? r.map((c): string | number | boolean | null =>
                    typeof c === 'number' || typeof c === 'boolean'
                      ? c
                      : c === null
                        ? null
                        : String(c),
                  )
                : [],
            )
          : [],
      });
    }
  }
  return result.length > 0 ? result : undefined;
}

function parseCanonicalSlides(input: unknown): CanonicalSlide[] | undefined {
  if (!Array.isArray(input)) return undefined;
  const result: CanonicalSlide[] = [];
  for (const item of input) {
    if (typeof item === 'object' && item !== null && 'title' in item) {
      const slide = item as { title: string; subtitle?: string; bulletPoints?: unknown[] };
      result.push({
        title: String(slide.title),
        subtitle: typeof slide.subtitle === 'string' ? slide.subtitle : undefined,
        bulletPoints: Array.isArray(slide.bulletPoints) ? slide.bulletPoints.map(String) : undefined,
      });
    }
  }
  return result.length > 0 ? result : undefined;
}
