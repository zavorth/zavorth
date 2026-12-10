import crypto from 'node:crypto';
import path from 'node:path';
import JSZip from 'jszip';
import type {
  DocumentExtractionArtifact,
  DocumentExtractionReceipt,
} from '../../../../contracts/core/SourceMemoryDocumentTerminalPackContract.js';
import type {
  IUniversalDocumentExtractorPort,
  UniversalExtractionFormat,
  UniversalExtractionImage,
  UniversalExtractionMetadata,
  UniversalExtractionOutlineItem,
  UniversalExtractionRequest,
  UniversalExtractionResult,
} from '../../../surface/contracts/UniversalDocumentExtractorContract.js';
import { SqliteVecMemoryBackend } from '../../../memory/infrastructure/persistence/SqliteVecMemoryBackend.js';
import { logger } from '../../../../logger.js';

type Runtime = {
  now?: () => Date;
  memoryBackend?: SqliteVecMemoryBackend;
};

type ReadabilityShape = new (document: unknown) => {
  parse(): null | {
    title?: string | null;
    textContent?: string | null;
    content?: string | null;
    excerpt?: string | null;
    byline?: string | null;
    siteName?: string | null;
  };
};

type JSDOMShape = new (html: string, options?: Record<string, unknown>) => {
  window: {
    document: unknown;
  };
};

const DEFAULT_CHUNK_SIZE = 1000;
const DEFAULT_CHUNK_OVERLAP = 150;
const LARGE_DOCUMENT_CHAR_THRESHOLD = 15000;

export class UniversalDocumentExtractionAdapter implements IUniversalDocumentExtractorPort {
  private readonly now: () => Date;
  private readonly memoryBackend: SqliteVecMemoryBackend;

  constructor(runtime: Runtime = {}) {
    this.now = runtime.now || (() => new Date());
    this.memoryBackend = runtime.memoryBackend || new SqliteVecMemoryBackend({ now: this.now });
  }

  public async extract(request: UniversalExtractionRequest): Promise<UniversalExtractionResult> {
    const rawBytes = request.bytes || Buffer.alloc(0);
    const fileName = sanitizeFileName(request.fileName);
    const format = detectFormat(fileName, request.mimeType, rawBytes);

    if (rawBytes.length === 0) {
      return {
        artifactId: `universal.document.${format}.${hashId(`${fileName}:empty`)}`,
        sourceName: fileName,
        format,
        title: null,
        text: '',
        structuredOutline: undefined,
        images: undefined,
        metadata: {
          pageCount: 0,
          slideCount: 0,
          sheetCount: 0,
          tableCount: 0,
          wordCount: 0,
          parserEngine: 'empty-payload-handler',
          hasImages: false,
          byteLength: 0,
          vectorIndexed: false,
        },
        extractedAt: this.now().toISOString(),
      };
    }

    let title: string | null = null;
    let text = '';
    let structuredOutline: UniversalExtractionOutlineItem[] | undefined;
    let images: UniversalExtractionImage[] | undefined;
    let pageCount: number | undefined;
    let slideCount: number | undefined;
    let sheetCount: number | undefined;
    let tableCount: number | undefined;
    let parserEngine = 'universal-fallback';

    switch (format) {
      case 'pdf': {
        const parsed = await extractPdf(rawBytes);
        title = parsed.title;
        text = parsed.text;
        structuredOutline = parsed.outline;
        pageCount = parsed.pageCount;
        parserEngine = parsed.parserEngine;
        break;
      }
      case 'docx': {
        const parsed = await extractDocx(rawBytes);
        title = parsed.title;
        text = parsed.text;
        structuredOutline = parsed.outline;
        images = parsed.images;
        tableCount = parsed.tableCount;
        pageCount = Math.max(1, Math.ceil(parsed.wordCount / 350));
        parserEngine = 'openxml-docx-parser';
        break;
      }
      case 'pptx': {
        const parsed = await extractPptx(rawBytes);
        title = parsed.title;
        text = parsed.text;
        structuredOutline = parsed.outline;
        slideCount = parsed.slideCount;
        images = parsed.images;
        parserEngine = 'openxml-pptx-parser';
        break;
      }
      case 'sheet': {
        const isXlsx = isZipArchive(rawBytes);
        const parsed = isXlsx
          ? await extractXlsx(rawBytes)
          : extractCsv(rawBytes.toString('utf8'), fileName);
        title = parsed.title;
        text = parsed.text;
        structuredOutline = parsed.outline;
        sheetCount = parsed.sheetCount;
        tableCount = parsed.tableCount;
        parserEngine = isXlsx ? 'openxml-xlsx-parser' : 'structured-csv-parser';
        break;
      }
      case 'html': {
        const rawHtml = rawBytes.toString('utf8');
        const parsed = extractReadableHtml(rawHtml, null);
        title = parsed.title;
        text = parsed.text;
        structuredOutline = deriveMacroOutline(parsed.text);
        parserEngine = parsed.parser;
        break;
      }
      case 'image': {
        const mimeType = request.mimeType || resolveImageMimeType(fileName, rawBytes);
        const base64 = rawBytes.toString('base64');
        images = [{ name: fileName, base64, mimeType }];
        title = fileName;
        text = `[Image Document: ${fileName} | MIME: ${mimeType} | Size: ${rawBytes.length} bytes. Base64 payload prepared for multimodal reasoning.]`;
        parserEngine = 'image-multimodal-extractor';
        break;
      }
      case 'markdown':
      case 'text':
      default: {
        const raw = rawBytes.toString('utf8');
        const parsed = extractTextOrMarkdown(raw, format);
        title = parsed.title;
        text = parsed.text;
        structuredOutline = parsed.outline;
        parserEngine = format === 'markdown' ? 'markdown-ast-extractor' : 'plain-text-extractor';
        break;
      }
    }

    if (!structuredOutline || structuredOutline.length === 0) {
      const derived = deriveMacroOutline(text);
      if (derived.length > 0) {
        structuredOutline = derived;
      }
    }

    if (structuredOutline && structuredOutline.length > 0 && text.length > 500 && !text.includes('Macro Outline') && !text.includes('Table of Contents')) {
      const outlineSummary = structuredOutline
        .slice(0, 30)
        .map((item) => `${'  '.repeat(Math.max(0, item.level - 1))}- ${item.title}`)
        .join('\n');
      text = `[Document Macro Outline]\n${outlineSummary}\n\n${text}`;
    }

    if (request.maxTextLength && text.length > request.maxTextLength) {
      text = text.slice(0, request.maxTextLength);
    }

    const wordCount = countWords(text);
    const artifactId = `universal.document.${format}.${hashId(`${fileName}:${text}`)}`;
    const extractedAt = this.now().toISOString();

    let vectorIndexed = false;
    let vectorRecordIds: string[] | undefined;
    let vectorNamespace: string | undefined;

    const shouldIndex = request.indexLargeDocument === true || text.length > LARGE_DOCUMENT_CHAR_THRESHOLD;
    if (shouldIndex && text.trim().length > 0) {
      const chunkSize = request.chunkSize || DEFAULT_CHUNK_SIZE;
      const chunkOverlap = request.chunkOverlap || DEFAULT_CHUNK_OVERLAP;
      const namespace = request.namespace || `doc-vault:${artifactId}`;

      const chunkResults = this.indexDocumentChunks({
        artifactId,
        fileName,
        namespace,
        text,
        chunkSize,
        chunkOverlap,
      });

      vectorIndexed = true;
      vectorRecordIds = chunkResults;
      vectorNamespace = namespace;
    }

    const metadata: UniversalExtractionMetadata = {
      pageCount,
      slideCount,
      sheetCount,
      tableCount,
      wordCount,
      parserEngine,
      hasImages: Boolean(images && images.length > 0),
      byteLength: rawBytes.length,
      vectorIndexed,
      vectorRecordIds,
      vectorNamespace,
    };

    return {
      artifactId,
      sourceName: fileName,
      format,
      title,
      text,
      structuredOutline,
      images,
      metadata,
      extractedAt,
    };
  }

  private indexDocumentChunks(params: {
    artifactId: string;
    fileName: string;
    namespace: string;
    text: string;
    chunkSize: number;
    chunkOverlap: number;
    batchSize?: number;
  }): string[] {
    const { artifactId, fileName, namespace, text, chunkSize, chunkOverlap, batchSize = 50 } = params;
    const recordIds: string[] = [];
    const chunkIterator = streamChunks(text, chunkSize, chunkOverlap);
    let batch: Array<{
      id: string;
      namespace: string;
      text: string;
      metadata: Record<string, unknown>;
    }> = [];
    let chunkIndex = 0;

    for (const chunkText of chunkIterator) {
      const chunkId = `${artifactId}.chunk.${chunkIndex}`;
      batch.push({
        id: chunkId,
        namespace,
        text: chunkText,
        metadata: {
          artifactId,
          fileName,
          chunkIndex,
        },
      });
      recordIds.push(chunkId);
      chunkIndex += 1;

      if (batch.length >= batchSize) {
        this.memoryBackend.writeBatch(batch);
        batch = [];
      }
    }

    if (batch.length > 0) {
      this.memoryBackend.writeBatch(batch);
      batch = [];
    }

    return recordIds;
  }

  public extractPdf(input: {
    bytes: Buffer;
    sourceName?: string;
    mimeType?: string;
  }): { artifact: DocumentExtractionArtifact; receipt: DocumentExtractionReceipt } {
    const sourceName = input.sourceName || 'document.pdf';
    const mimeType = input.mimeType || 'application/pdf';
    const extracted = extractPdfFallback(input.bytes);
    const artifactId = `credential-vault.document.pdf.${hashId(`${sourceName}:${extracted.text}`)}`;
    const receiptId = `${artifactId}.receipt`;
    const producedAt = this.now().toISOString();

    const artifact: DocumentExtractionArtifact = {
      id: artifactId,
      kind: 'pdf',
      sourceName,
      mimeType,
      title: extracted.title,
      text: extracted.text,
      excerpt: extracted.text.slice(0, 500),
      metadata: {
        parser: extracted.parser,
        pdfHeaderDetected: extracted.pdfHeaderDetected,
        stringObjects: extracted.stringObjects,
        bytes: input.bytes.length,
      },
      producedAt,
      receiptId,
      secretValuesSerialized: false,
    };

    const receipt: DocumentExtractionReceipt = {
      id: receiptId,
      status: artifact.text.trim() ? 'artifact-created' : 'failed',
      kind: 'pdf',
      artifactId: artifact.text.trim() ? artifact.id : null,
      parser: extracted.parser,
      bytes: input.bytes.length,
      artifactFirst: true,
      replayable: true,
      liveIoPerformed: false,
      secretValuesSerialized: false,
      reason: artifact.text.trim()
        ? 'PDF text extracted into an artifact-first receipt.'
        : 'PDF parser could not extract readable text from the provided bytes.',
    };

    return { artifact, receipt };
  }

  public extractHtml(input: {
    html: string;
    sourceName?: string;
    mimeType?: string;
    url?: string | null;
  }): { artifact: DocumentExtractionArtifact; receipt: DocumentExtractionReceipt } {
    const sourceName = input.sourceName || input.url || 'article.html';
    const mimeType = input.mimeType || 'text/html';
    const extracted = extractReadableHtml(input.html, input.url || null);
    const artifactId = `credential-vault.document.html.${hashId(`${sourceName}:${extracted.text}`)}`;
    const receiptId = `${artifactId}.receipt`;
    const producedAt = this.now().toISOString();

    const artifact: DocumentExtractionArtifact = {
      id: artifactId,
      kind: 'html',
      sourceName,
      mimeType,
      title: extracted.title,
      text: extracted.text,
      excerpt: extracted.excerpt || extracted.text.slice(0, 500),
      metadata: {
        parser: extracted.parser,
        readabilityAvailable: extracted.readabilityAvailable,
        url: input.url || null,
        byline: extracted.byline,
        siteName: extracted.siteName,
        bytes: Buffer.byteLength(input.html, 'utf8'),
      },
      producedAt,
      receiptId,
      secretValuesSerialized: false,
    };

    const receipt: DocumentExtractionReceipt = {
      id: receiptId,
      status: artifact.text.trim() ? 'artifact-created' : 'failed',
      kind: 'html',
      artifactId: artifact.text.trim() ? artifact.id : null,
      parser: extracted.parser,
      bytes: Buffer.byteLength(input.html, 'utf8'),
      artifactFirst: true,
      replayable: true,
      liveIoPerformed: false,
      secretValuesSerialized: false,
      reason: artifact.text.trim()
        ? 'HTML article text extracted into an artifact-first receipt.'
        : 'HTML extraction did not produce readable article text.',
    };

    return { artifact, receipt };
  }

  public runSmoke(): {
    artifacts: DocumentExtractionArtifact[];
    receipts: DocumentExtractionReceipt[];
  } {
    const pdf = this.extractPdf({
      sourceName: 'credential-vault-source-memory-document-terminal.pdf',
      bytes: Buffer.from([
        '%PDF-1.7',
        '1 0 obj',
        '<< /Type /Page >>',
        'stream',
        'BT (Credential vault PDF extraction smoke artifact) Tj ET',
        'endstream',
        'endobj',
        '%%EOF',
      ].join('\n'), 'latin1'),
    });

    const html = this.extractHtml({
      sourceName: 'credential-vault-source-memory-document-terminal.html',
      url: 'https://example.invalid/credential-vault',
      html: [
        '<!doctype html>',
        '<html>',
        '<head><title>Credential vault HTML extraction smoke</title></head>',
        '<body>',
        '<nav>Skip navigation</nav>',
        '<article><h1>Credential vault HTML extraction smoke</h1>',
        '<p>Readability extraction creates an artifact-first receipt for Zavorth.</p></article>',
        '</body>',
        '</html>',
      ].join(''),
    });

    return {
      artifacts: [pdf.artifact, html.artifact],
      receipts: [pdf.receipt, html.receipt],
    };
  }
}

function sanitizeFileName(rawName?: string): string {
  if (!rawName) return 'unknown_document';
  const cleaned = String(rawName).replace(/\0/g, '').trim();
  // The name may arrive from another host's path style; both separators are
  // separators for sanitization purposes so traversal cannot survive.
  const portable = cleaned.replace(/\\/g, '/');
  const base = path.posix.basename(portable).replace(/^\.+$/, '');
  return base || 'sanitized_document';
}

function sanitizeXmlPayload(rawXml: string): string {
  return rawXml
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
    .replace(/<!ENTITY[\s\S]*?>/gi, '');
}

function extractPrintableStringsFallback(bytes: Buffer): string {
  const raw = bytes.toString('latin1');
  const matches = raw.match(/[\x20-\x7E\t\r\n]{4,}/g) || [];
  return cleanText(matches.join('\n'));
}

function detectFormat(fileName: string, mimeType?: string, bytes?: Buffer): UniversalExtractionFormat {
  const ext = path.extname(fileName).toLowerCase();
  const mime = (mimeType || '').toLowerCase();

  if (ext === '.pdf' || mime.includes('pdf') || (bytes && bytes.subarray(0, 4).toString('latin1') === '%PDF')) {
    return 'pdf';
  }
  if (ext === '.docx' || mime.includes('wordprocessingml')) {
    return 'docx';
  }
  if (ext === '.pptx' || mime.includes('presentationml')) {
    return 'pptx';
  }
  if (ext === '.xlsx' || ext === '.xls' || ext === '.csv' || mime.includes('spreadsheet') || mime.includes('csv')) {
    return 'sheet';
  }
  if (ext === '.html' || ext === '.htm' || mime.includes('html')) {
    return 'html';
  }
  if (['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.svg'].includes(ext) || mime.startsWith('image/')) {
    return 'image';
  }
  if (['.md', '.markdown'].includes(ext)) {
    return 'markdown';
  }
  return 'text';
}

function isZipArchive(bytes: Buffer): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

function resolveImageMimeType(fileName: string, bytes: Buffer): string {
  const ext = path.extname(fileName).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  if (ext === '.svg') return 'image/svg+xml';
  if (bytes.length > 3 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e) return 'image/png';
  if (bytes.length > 2 && bytes[0] === 0xff && bytes[1] === 0xd8) return 'image/jpeg';
  return 'image/octet-stream';
}

async function extractPdf(bytes: Buffer): Promise<{
  title: string | null;
  text: string;
  outline?: UniversalExtractionOutlineItem[];
  pageCount?: number;
  parserEngine: string;
}> {
  try {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs').catch(() => null);
    if (pdfjs && typeof pdfjs.getDocument === 'function') {
      const loadingTask = pdfjs.getDocument({
        data: new Uint8Array(bytes),
        useSystemFonts: true,
      });
      const doc = await loadingTask.promise;
      const pageTexts: string[] = [];

      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        const content = await page.getTextContent();
        const strings: string[] = [];
        for (const item of content.items) {
          if (typeof item === 'object' && item !== null && 'str' in item) {
            const maybeStr = (item as { str: unknown }).str;
            if (typeof maybeStr === 'string') {
              strings.push(maybeStr);
            }
          }
        }
        pageTexts.push(strings.join(' '));
      }

      const combinedText = cleanText(pageTexts.join('\n\n'));
      const firstLine = combinedText.split('\n')[0] || '';
      const title = firstLine.length > 3 && firstLine.length < 120 ? firstLine : null;
      const outline = deriveMacroOutline(combinedText);

      return {
        title,
        text: combinedText,
        outline: outline.length > 0 ? outline : undefined,
        pageCount: doc.numPages,
        parserEngine: 'pdfjs-dist',
      };
    }
  } catch (error) { logger.debug('Fall back to clean deterministic text scan', error); }

  const fallback = extractPdfFallback(bytes);
  const fallbackOutline = deriveMacroOutline(fallback.text);
  return {
    title: fallback.title,
    text: fallback.text,
    outline: fallbackOutline.length > 0 ? fallbackOutline : undefined,
    pageCount: undefined,
    parserEngine: fallback.parser,
  };
}

function extractPdfFallback(bytes: Buffer): {
  text: string;
  title: string | null;
  parser: string;
  pdfHeaderDetected: boolean;
  stringObjects: number;
} {
  const raw = bytes.toString('latin1');
  const pdfHeaderDetected = raw.startsWith('%PDF');
  const objectStrings = [...raw.matchAll(/\((?:\\.|[^\\)]){1,500}\)/g)]
    .map((match) => decodePdfString(match[0].slice(1, -1)))
    .map(cleanText)
    .filter((value) => /[a-z0-9]/i.test(value));
  const fallbackStrings = objectStrings.length > 0
    ? []
    : (raw.match(/[A-Za-z0-9][A-Za-z0-9 ,.;:'"!...()/_-]{4,}/g) || [])
      .map(cleanText)
      .filter((value) => value.length > 3 && !value.startsWith('obj') && !value.startsWith('endobj'));
  const chunks = (objectStrings.length > 0 ? objectStrings : fallbackStrings)
    .filter((value, index, array) => array.indexOf(value) === index);
  const text = cleanText(chunks.join('\n'));

  return {
    text,
    title: chunks[0]?.slice(0, 120) || null,
    parser: 'fallback-pdf-text-scan',
    pdfHeaderDetected,
    stringObjects: objectStrings.length,
  };
}

function decodePdfString(value: string): string {
  return value
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\');
}

async function extractDocx(bytes: Buffer): Promise<{
  title: string | null;
  text: string;
  outline: UniversalExtractionOutlineItem[];
  images?: UniversalExtractionImage[];
  tableCount: number;
  wordCount: number;
}> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    const fallbackText = extractPrintableStringsFallback(bytes);
    return {
      title: fallbackText ? fallbackText.slice(0, 100) : null,
      text: fallbackText,
      outline: [],
      tableCount: 0,
      wordCount: countWords(fallbackText),
    };
  }

  const docFile = zip.file('word/document.xml');
  if (!docFile) {
    const fallbackText = extractPrintableStringsFallback(bytes);
    return {
      title: fallbackText ? fallbackText.slice(0, 100) : null,
      text: fallbackText,
      outline: [],
      tableCount: 0,
      wordCount: countWords(fallbackText),
    };
  }

  const rawXml = await docFile.async('text');
  const xml = sanitizeXmlPayload(rawXml);
  const outline: UniversalExtractionOutlineItem[] = [];
  const bodyLines: string[] = [];
  let title: string | null = null;
  let tableCount = 0;

  // Extract embedded images
  const images: UniversalExtractionImage[] = [];
  const mediaFiles = zip.file(/^word\/media\//);
  for (const media of mediaFiles) {
    const ext = path.extname(media.name).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/octet-stream';
    const base64 = await media.async('base64');
    images.push({ name: path.basename(media.name), base64, mimeType: mime });
  }

  // Parse paragraphs and tables
  const paragraphMatches = [...xml.matchAll(/<w:p\b[\s\S]*?<\/w:p>/g)];
  for (const match of paragraphMatches) {
    const pXml = match[0];
    const isHeading = /<w:pStyle\b[^>]*w:val="Heading(\d+)"/i.exec(pXml);
    const textRuns = [...pXml.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)].map((m) => m[1]);
    const pText = cleanXmlText(textRuns.join(''));

    if (!pText) continue;

    if (isHeading) {
      const level = Math.min(6, Math.max(1, parseInt(isHeading[1], 10)));
      outline.push({ title: pText, level });
      bodyLines.push(`${'#'.repeat(level)} ${pText}`);
      if (!title) title = pText;
    } else {
      if (!title && pText.length > 3 && pText.length < 100) {
        title = pText;
      }
      bodyLines.push(pText);
    }
  }

  // Parse tables
  const tableMatches = [...xml.matchAll(/<w:tbl\b[\s\S]*?<\/w:tbl>/g)];
  tableCount = tableMatches.length;
  for (const tMatch of tableMatches) {
    const tXml = tMatch[0];
    const rows = [...tXml.matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/g)];
    const markdownTableRows: string[] = [];

    rows.forEach((rMatch, rIndex) => {
      const rXml = rMatch[0];
      const cells = [...rXml.matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)].map((cMatch) => {
        const cXml = cMatch[0];
        const cellRuns = [...cXml.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)].map((m) => m[1]);
        return cleanXmlText(cellRuns.join(' '));
      });

      markdownTableRows.push(`| ${cells.join(' | ')} |`);
      if (rIndex === 0) {
        markdownTableRows.push(`| ${cells.map(() => '---').join(' | ')} |`);
      }
    });

    if (markdownTableRows.length > 0) {
      bodyLines.push('\n' + markdownTableRows.join('\n') + '\n');
    }
  }

  const text = cleanText(bodyLines.join('\n\n'));
  return {
    title,
    text,
    outline,
    images: images.length > 0 ? images : undefined,
    tableCount,
    wordCount: countWords(text),
  };
}

async function extractPptx(bytes: Buffer): Promise<{
  title: string | null;
  text: string;
  outline?: UniversalExtractionOutlineItem[];
  slideCount: number;
  images?: UniversalExtractionImage[];
}> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    const fallbackText = extractPrintableStringsFallback(bytes);
    return {
      title: fallbackText ? fallbackText.slice(0, 100) : null,
      text: fallbackText,
      slideCount: 0,
    };
  }
  const slideFiles = zip.file(/^ppt\/slides\/slide\d+\.xml$/);

  slideFiles.sort((a, b) => {
    const numA = parseInt(a.name.match(/\d+/)?.[0] || '0', 10);
    const numB = parseInt(b.name.match(/\d+/)?.[0] || '0', 10);
    return numA - numB;
  });

  const images: UniversalExtractionImage[] = [];
  const mediaFiles = zip.file(/^ppt\/media\//);
  for (const media of mediaFiles) {
    try {
      const ext = path.extname(media.name).toLowerCase();
      const mime = ext === '.png' ? 'image/png' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/octet-stream';
      const base64 = await media.async('base64');
      images.push({ name: path.basename(media.name), base64, mimeType: mime });
    } catch (error) { logger.debug('Ignore corrupted media item', error); }
  }

  const slideSections: string[] = [];
  const outline: UniversalExtractionOutlineItem[] = [];
  let mainTitle: string | null = null;

  for (let idx = 0; idx < slideFiles.length; idx++) {
    const file = slideFiles[idx];
    try {
      const rawXml = await file.async('text');
      const xml = sanitizeXmlPayload(rawXml);
      const textRuns = [...xml.matchAll(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/g)].map((m) => cleanXmlText(m[1])).filter(Boolean);

      const slideNum = idx + 1;
      const slideTitle = textRuns[0] || `Slide ${slideNum}`;
      if (!mainTitle && textRuns[0]) {
        mainTitle = textRuns[0];
      }

      outline.push({ title: `Slide ${slideNum}: ${slideTitle}`, level: 2 });
      const slideBody = textRuns.slice(1).join('\n- ');
      const formatted = `### Slide ${slideNum}: ${slideTitle}\n${slideBody ? `- ${slideBody}` : ''}`;
      slideSections.push(formatted);
    } catch (error) { logger.debug('Ignore corrupted slide', error); }
  }

  const text = cleanText(slideSections.join('\n\n'));
  return {
    title: mainTitle,
    text,
    outline: outline.length > 0 ? outline : undefined,
    slideCount: slideFiles.length,
    images: images.length > 0 ? images : undefined,
  };
}

async function extractXlsx(bytes: Buffer): Promise<{
  title: string | null;
  text: string;
  outline?: UniversalExtractionOutlineItem[];
  sheetCount: number;
  tableCount: number;
}> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    const fallbackText = extractPrintableStringsFallback(bytes);
    return {
      title: fallbackText ? fallbackText.slice(0, 100) : null,
      text: fallbackText,
      sheetCount: 0,
      tableCount: 0,
    };
  }

  const sharedStringsFile = zip.file('xl/sharedStrings.xml');
  const sharedStrings: string[] = [];

  if (sharedStringsFile) {
    try {
      const rawSsXml = await sharedStringsFile.async('text');
      const ssXml = sanitizeXmlPayload(rawSsXml);
      const siMatches = [...ssXml.matchAll(/<si\b[\s\S]*?<\/si>/g)];
      for (const si of siMatches) {
        const runs = [...si[0].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) => cleanXmlText(m[1]));
        sharedStrings.push(runs.join(''));
      }
    } catch (error) { logger.debug('Shared strings corrupted, continue parsing raw cell values', error); }
  }

  const sheetFiles = zip.file(/^xl\/worksheets\/sheet\d+\.xml$/);
  const sheetTables: string[] = [];
  const outline: UniversalExtractionOutlineItem[] = [];

  for (let i = 0; i < sheetFiles.length; i++) {
    const sFile = sheetFiles[i];
    try {
      const rawSheetXml = await sFile.async('text');
      const xml = sanitizeXmlPayload(rawSheetXml);
      const rows = [...xml.matchAll(/<row\b[\s\S]*?<\/row>/g)];
      const markdownRows: string[] = [];

      rows.forEach((rMatch, rIndex) => {
        const rXml = rMatch[0];
        const cells = [...rXml.matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)].map((cMatch) => {
          const attrs = cMatch[1];
          const inner = cMatch[2];
          const isShared = /t="s"/i.test(attrs);
          const vMatch = /<v\b[^>]*>([\s\S]*?)<\/v>/i.exec(inner);
          if (!vMatch) return '';
          const rawVal = vMatch[1];
          if (isShared) {
            const idx = parseInt(rawVal, 10);
            return sharedStrings[idx] || '';
          }
          return rawVal;
        });

        if (cells.some((c) => c.trim().length > 0)) {
          markdownRows.push(`| ${cells.join(' | ')} |`);
          if (rIndex === 0) {
            markdownRows.push(`| ${cells.map(() => '---').join(' | ')} |`);
          }
        }
      });

      if (markdownRows.length > 0) {
        sheetTables.push(`### Sheet ${i + 1}\n\n${markdownRows.join('\n')}`);
        outline.push({ title: `Sheet ${i + 1} (${markdownRows.length} rows)`, level: 2 });
      }
    } catch (error) { logger.debug('Ignore corrupted sheet', error); }
  }

  const text = cleanText(sheetTables.join('\n\n'));
  return {
    title: `Spreadsheet (${sheetFiles.length} sheets)`,
    text,
    outline: outline.length > 0 ? outline : undefined,
    sheetCount: sheetFiles.length,
    tableCount: sheetTables.length,
  };
}

function extractCsv(raw: string, fileName: string): {
  title: string | null;
  text: string;
  outline?: UniversalExtractionOutlineItem[];
  sheetCount: number;
  tableCount: number;
} {
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) {
    return { title: fileName, text: '', sheetCount: 1, tableCount: 0 };
  }

  const delimiter = lines[0].includes(';') ? ';' : lines[0].includes('\t') ? '\t' : ',';
  const parsedRows = lines.map((line) => parseCsvLine(line, delimiter));
  const headers = parsedRows[0] || [];
  const dataRows = parsedRows.slice(1);

  const outline: UniversalExtractionOutlineItem[] = [
    {
      title: `${fileName} (Schema: ${headers.slice(0, 5).join(', ')}${headers.length > 5 ? '...' : ''} | ${dataRows.length} rows)`,
      level: 1,
    },
  ];

  const summaryHeader = [
    `### Tabular Schema: ${fileName}`,
    `- Columns (${headers.length}): ${headers.map((h) => `\`${h}\``).join(', ')}`,
    `- Total Records: ${dataRows.length}`,
    '',
  ].join('\n');

  const tableRows: string[] = [];
  tableRows.push(`| ${headers.join(' | ')} |`);
  tableRows.push(`| ${headers.map(() => '---').join(' | ')} |`);

  const MAX_INLINE_ROWS = 200;
  if (dataRows.length <= MAX_INLINE_ROWS) {
    for (const row of dataRows) {
      tableRows.push(`| ${row.join(' | ')} |`);
    }
  } else {
    for (const row of dataRows.slice(0, 100)) {
      tableRows.push(`| ${row.join(' | ')} |`);
    }
    tableRows.push(`| ${headers.map((_, i) => (i === 0 ? `[... ${dataRows.length - 120} rows omitted for compact context ...]` : '...')).join(' | ')} |`);
    for (const row of dataRows.slice(-20)) {
      tableRows.push(`| ${row.join(' | ')} |`);
    }
  }

  const text = `${summaryHeader}\n${tableRows.join('\n')}`;
  return {
    title: fileName,
    text,
    outline,
    sheetCount: 1,
    tableCount: 1,
  };
}

function extractTextOrMarkdown(raw: string, format: 'markdown' | 'text'): {
  title: string | null;
  text: string;
  outline?: UniversalExtractionOutlineItem[];
} {
  const text = cleanText(raw);
  const outline: UniversalExtractionOutlineItem[] = [];
  let title: string | null = null;

  if (format === 'markdown') {
    const lines = text.split('\n');
    for (const line of lines) {
      const match = /^(#{1,6})\s+(.+)$/.exec(line.trim());
      if (match) {
        const level = match[1].length;
        const hText = match[2].trim();
        outline.push({ title: hText, level });
        if (!title && level === 1) {
          title = hText;
        }
      }
    }
  }

  if (!title) {
    const firstLine = text.split('\n')[0]?.trim() || '';
    if (firstLine.length > 3 && firstLine.length < 100) {
      title = firstLine.replace(/^#+\s*/, '');
    }
  }

  return {
    title,
    text,
    outline: outline.length > 0 ? outline : undefined,
  };
}

function extractReadableHtml(html: string, url: string | null): {
  title: string | null;
  text: string;
  excerpt: string | null;
  parser: string;
  readabilityAvailable: boolean;
  byline: string | null;
  siteName: string | null;
} {
  const readability = loadReadability();
  if (readability) {
    try {
      const dom = new readability.JSDOM(html, url ? { url } : undefined);
      const article = new readability.Readability(dom.window.document).parse();
      const text = cleanText(article?.textContent || stripHtml(article?.content || ''));
      if (text) {
        return {
          title: cleanText(article?.title || extractHtmlTitle(html)) || null,
          text,
          excerpt: cleanText(article?.excerpt || text.slice(0, 500)) || null,
          parser: '@mozilla/readability',
          readabilityAvailable: true,
          byline: cleanText(article?.byline || '') || null,
          siteName: cleanText(article?.siteName || '') || null,
        };
      }
    } catch (error) { logger.debug('Fall through to deterministic extractor', error); }
  }

  const title = extractHtmlTitle(html);
  const articleText = extractHtmlArticleText(html);
  return {
    title: title || null,
    text: articleText,
    excerpt: articleText.slice(0, 500),
    parser: 'fallback-html-article-extractor',
    readabilityAvailable: Boolean(readability),
    byline: null,
    siteName: null,
  };
}

function loadReadability(): { Readability: ReadabilityShape; JSDOM: JSDOMShape } | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const readabilityModule = require('@mozilla/readability') as { Readability: ReadabilityShape };
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const jsdomModule = require('jsdom') as { JSDOM: JSDOMShape };
    return {
      Readability: readabilityModule.Readability,
      JSDOM: jsdomModule.JSDOM,
    };
  } catch {
    return null;
  }
}

function extractHtmlTitle(html: string): string {
  const h1 = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1];
  const title = h1 || html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '';
  return cleanText(stripHtml(title));
}

function extractHtmlArticleText(html: string): string {
  const withoutChrome = html
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<nav\b[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<footer\b[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<header\b[\s\S]*?<\/header>/gi, ' ');
  const article = withoutChrome.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1]
    || withoutChrome.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1]
    || withoutChrome.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1]
    || withoutChrome;
  return cleanText(stripHtml(
    article
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|li|h1|h2|h3|section|article|div)>/gi, '\n'),
  ));
}

function stripHtml(value: string): string {
  return String(value || '').replace(/<[^>]+>/g, ' ');
}

function cleanXmlText(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .trim();
}

function cleanText(value: string): string {
  if (!value) return '';
  return String(value)
    .split('\0').join(' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function countWords(text: string): number {
  if (!text) return 0;
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function hashId(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex').slice(0, 16);
}

function* streamChunks(
  text: string,
  chunkSize: number,
  chunkOverlap: number,
): Generator<string> {
  const step = Math.max(1, chunkSize - chunkOverlap);
  let start = 0;
  const len = text.length;
  while (start < len) {
    const end = Math.min(start + chunkSize, len);
    const slice = text.slice(start, end).trim();
    if (slice) {
      yield slice;
    }
    if (end >= len) break;
    start += step;
  }
}

function parseCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

function deriveMacroOutline(text: string): UniversalExtractionOutlineItem[] {
  const outline: UniversalExtractionOutlineItem[] = [];
  const lines = text.split('\n');
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const mdMatch = /^(#{1,6})\s+(.+)$/.exec(line);
    if (mdMatch) {
      outline.push({ title: mdMatch[2].trim(), level: mdMatch[1].length });
      continue;
    }
    const numMatch = /^(\d+(\.\d+)*)\s+([A-Z][A-Za-z0-9\s:_-]{3,60})$/.exec(line);
    if (numMatch) {
      const depth = Math.min(6, numMatch[1].split('.').length);
      outline.push({ title: line, level: depth });
      continue;
    }
    if (line.length >= 4 && line.length <= 60 && line === line.toUpperCase() && /^[A-Z0-9\s:_-]+$/.test(line)) {
      outline.push({ title: line, level: 2 });
    }
  }
  return outline.slice(0, 50);
}
