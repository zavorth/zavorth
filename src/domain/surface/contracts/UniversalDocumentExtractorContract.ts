/**
 * Universal Document Extraction Contract
 *
 * Defines the canonical types, interfaces, and bounded context contracts
 * for unified, multi-format document ingestion across the Zavorth Sovereign Fabric.
 *
 * Supported formats: PDF, DOCX, PPTX, XLSX/CSV, Markdown, Plain Text, Code, Images/Scans, HTML.
 */

export type UniversalExtractionFormat =
  | 'pdf'
  | 'docx'
  | 'pptx'
  | 'sheet'
  | 'markdown'
  | 'text'
  | 'image'
  | 'html';

export interface UniversalExtractionRequest {
  readonly bytes: Buffer;
  readonly fileName: string;
  readonly mimeType?: string;
  readonly maxTextLength?: number;
  readonly indexLargeDocument?: boolean;
  readonly chunkSize?: number;
  readonly chunkOverlap?: number;
  readonly namespace?: string;
}

export interface UniversalExtractionOutlineItem {
  readonly title: string;
  readonly level: number;
}

export interface UniversalExtractionImage {
  readonly name: string;
  readonly base64: string;
  readonly mimeType: string;
}

export interface UniversalExtractionMetadata {
  readonly pageCount?: number;
  readonly slideCount?: number;
  readonly sheetCount?: number;
  readonly wordCount: number;
  readonly tableCount?: number;
  readonly parserEngine: string;
  readonly hasImages: boolean;
  readonly byteLength: number;
  readonly vectorIndexed?: boolean;
  readonly vectorRecordIds?: string[];
  readonly vectorNamespace?: string;
}

export interface UniversalExtractionResult {
  readonly artifactId: string;
  readonly sourceName: string;
  readonly format: UniversalExtractionFormat;
  readonly title: string | null;
  readonly text: string;
  readonly structuredOutline?: UniversalExtractionOutlineItem[];
  readonly images?: UniversalExtractionImage[];
  readonly metadata: UniversalExtractionMetadata;
  readonly extractedAt: string;
}

export interface IUniversalDocumentExtractorPort {
  extract(request: UniversalExtractionRequest): Promise<UniversalExtractionResult>;
}
