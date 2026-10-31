/**
 * Universal Document Plane Contracts
 *
 * Defines canonical data contracts, format types, and interfaces
 * for multi-format document generation and parsing across the Zavorth Sovereign Fabric.
 *
 * Supported formats: Markdown, PDF, DOCX, XLSX, PPTX, CSV, TSV, HTML, JSON.
 */

export type DocumentFormat =
  | 'markdown'
  | 'md'
  | 'pdf'
  | 'docx'
  | 'xlsx'
  | 'pptx'
  | 'csv'
  | 'tsv'
  | 'html'
  | 'json';

export interface CanonicalDocumentTable {
  readonly headers: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

export interface CanonicalDocumentCodeBlock {
  readonly language?: string;
  readonly code: string;
}

export interface CanonicalDocumentSection {
  readonly heading?: string;
  readonly level?: number;
  readonly paragraphs?: readonly string[];
  readonly bulletPoints?: readonly string[];
  readonly codeBlocks?: readonly CanonicalDocumentCodeBlock[];
  readonly tables?: readonly CanonicalDocumentTable[];
}

export interface CanonicalSlide {
  readonly title: string;
  readonly subtitle?: string;
  readonly bulletPoints?: readonly string[];
  readonly notes?: string;
  readonly table?: CanonicalDocumentTable;
}

export interface CanonicalSheet {
  readonly name: string;
  readonly headers?: readonly string[];
  readonly rows: readonly (readonly (string | number | boolean | null))[];
}

export interface CanonicalDocumentDefinition {
  readonly title: string;
  readonly description?: string;
  readonly author?: string;
  readonly createdAt?: string;
  readonly sections?: readonly CanonicalDocumentSection[];
  readonly slides?: readonly CanonicalSlide[];
  readonly sheets?: readonly CanonicalSheet[];
  readonly metadata?: Readonly<Record<string, string | number | boolean>>;
  readonly rawMarkdown?: string;
}

export interface GeneratedDocumentResult {
  readonly format: DocumentFormat;
  readonly fileName: string;
  readonly mimeType: string;
  readonly buffer: Buffer;
  readonly byteLength: number;
  readonly metadata: {
    readonly pageCount?: number;
    readonly slideCount?: number;
    readonly sheetCount?: number;
    readonly sectionCount?: number;
    readonly generatedAt: string;
  };
}

export interface ParsedDocumentResult {
  readonly format: DocumentFormat;
  readonly fileName: string;
  readonly title?: string;
  readonly text: string;
  readonly sections: readonly CanonicalDocumentSection[];
  readonly tables: readonly CanonicalDocumentTable[];
  readonly metadata: Readonly<Record<string, unknown>>;
}

export interface DocumentGeneratorOptions {
  readonly outputPath?: string;
  readonly defaultFont?: string;
  readonly paperSize?: 'A4' | 'Letter';
  readonly orientation?: 'portrait' | 'landscape';
}

export interface IDocumentFormatGenerator {
  readonly supportedFormats: readonly DocumentFormat[];
  generate(
    document: CanonicalDocumentDefinition,
    format: DocumentFormat,
    options?: DocumentGeneratorOptions,
  ): Promise<GeneratedDocumentResult>;
}
