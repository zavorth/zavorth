import JSZip from 'jszip';
import type {
  CanonicalDocumentDefinition,
  DocumentFormat,
  DocumentGeneratorOptions,
  GeneratedDocumentResult,
  IDocumentFormatGenerator,
  ParsedDocumentResult,
} from '../contracts/UniversalDocumentContracts.js';
import { MarkdownToCanonicalParser } from './parsers/MarkdownToCanonicalParser.js';
import { MarkdownDocumentGenerator } from './generators/MarkdownDocumentGenerator.js';
import { CsvDocumentGenerator } from './generators/CsvDocumentGenerator.js';
import { PdfDocumentGenerator } from './generators/PdfDocumentGenerator.js';
import { DocxDocumentGenerator } from './generators/DocxDocumentGenerator.js';
import { XlsxDocumentGenerator } from './generators/XlsxDocumentGenerator.js';
import { PptxDocumentGenerator } from './generators/PptxDocumentGenerator.js';

export class UniversalDocumentGeneratorService {
  private static instance: UniversalDocumentGeneratorService | null = null;
  private readonly generators: Map<DocumentFormat, IDocumentFormatGenerator> = new Map();

  private constructor() {
    this.registerGenerator(new MarkdownDocumentGenerator());
    this.registerGenerator(new CsvDocumentGenerator());
    this.registerGenerator(new PdfDocumentGenerator());
    this.registerGenerator(new DocxDocumentGenerator());
    this.registerGenerator(new XlsxDocumentGenerator());
    this.registerGenerator(new PptxDocumentGenerator());
  }

  public static getInstance(): UniversalDocumentGeneratorService {
    if (!UniversalDocumentGeneratorService.instance) {
      UniversalDocumentGeneratorService.instance = new UniversalDocumentGeneratorService();
    }
    return UniversalDocumentGeneratorService.instance;
  }

  public registerGenerator(generator: IDocumentFormatGenerator): void {
    for (const fmt of generator.supportedFormats) {
      this.generators.set(fmt, generator);
    }
  }

  public getSupportedFormats(): readonly DocumentFormat[] {
    return Array.from(this.generators.keys());
  }

  public async generate(
    input: CanonicalDocumentDefinition | string,
    targetFormat: DocumentFormat,
    options?: DocumentGeneratorOptions,
  ): Promise<GeneratedDocumentResult> {
    const normalizedFormat = this.normalizeFormat(targetFormat);
    const generator = this.generators.get(normalizedFormat);

    if (!generator) {
      throw new Error(`Unsupported document target format: "${targetFormat}". Supported: ${this.getSupportedFormats().join(', ')}`);
    }

    const definition: CanonicalDocumentDefinition =
      typeof input === 'string'
        ? MarkdownToCanonicalParser.parse(input)
        : input.rawMarkdown && (!input.sections || input.sections.length === 0)
        ? MarkdownToCanonicalParser.parse(input.rawMarkdown, input.title)
        : input;

    return generator.generate(definition, normalizedFormat, options);
  }

  public async parseDocument(
    buffer: Buffer,
    format: DocumentFormat,
    fileName: string,
  ): Promise<ParsedDocumentResult> {
    const normalizedFormat = this.normalizeFormat(format);

    switch (normalizedFormat) {
      case 'docx':
        return this.parseDocx(buffer, fileName);
      case 'xlsx':
        return this.parseXlsx(buffer, fileName);
      case 'pptx':
        return this.parsePptx(buffer, fileName);
      case 'markdown':
      case 'md':
      case 'csv':
      case 'tsv':
      case 'html':
      case 'json':
        return this.parsePlainText(buffer, normalizedFormat, fileName);
      case 'pdf':
        return this.parsePdf(buffer, fileName);
      default:
        return this.parsePlainText(buffer, normalizedFormat, fileName);
    }
  }

  private normalizeFormat(format: string): DocumentFormat {
    const clean = format.toLowerCase().trim().replace(/^\./, '');
    switch (clean) {
      case 'md':
      case 'markdown':
        return 'markdown';
      case 'doc':
      case 'docx':
        return 'docx';
      case 'xls':
      case 'xlsx':
        return 'xlsx';
      case 'ppt':
      case 'pptx':
        return 'pptx';
      case 'pdf':
        return 'pdf';
      case 'csv':
        return 'csv';
      case 'tsv':
        return 'tsv';
      case 'html':
      case 'htm':
        return 'html';
      case 'json':
        return 'json';
      default:
        throw new Error(`Unsupported document target format: "${format}". Supported: markdown, docx, xlsx, pptx, pdf, csv, tsv, html, json.`);
    }
  }

  private async parseDocx(buffer: Buffer, fileName: string): Promise<ParsedDocumentResult> {
    const zip = await JSZip.loadAsync(buffer);
    const docXmlFile = zip.file('word/document.xml');
    if (!docXmlFile) {
      throw new Error(`Invalid DOCX package: missing word/document.xml in ${fileName}`);
    }

    const xml = await docXmlFile.async('string');
    const textMatches = xml.match(/<w:t[^>]*>([^<]+)<\/w:t>/g) || [];
    const textParts = textMatches.map((m) => m.replace(/<[^>]+>/g, ''));
    const fullText = textParts.join(' ').replace(/\s+/g, ' ').trim();

    const canonical = MarkdownToCanonicalParser.parse(fullText, fileName);

    return {
      format: 'docx',
      fileName,
      title: canonical.title,
      text: fullText,
      sections: canonical.sections || [],
      tables: canonical.sections?.flatMap((s) => s.tables || []) || [],
      metadata: { source: 'native-docx-unzip' },
    };
  }

  private async parseXlsx(buffer: Buffer, fileName: string): Promise<ParsedDocumentResult> {
    const zip = await JSZip.loadAsync(buffer);
    const sheet1File = zip.file('xl/worksheets/sheet1.xml');
    if (!sheet1File) {
      throw new Error(`Invalid XLSX package: missing xl/worksheets/sheet1.xml in ${fileName}`);
    }

    const xml = await sheet1File.async('string');
    const cellMatches = xml.match(/<t[^>]*>([^<]+)<\/t>|<v>([^<]+)<\/v>/g) || [];
    const textParts = cellMatches.map((m) => m.replace(/<[^>]+>/g, ''));
    const fullText = textParts.join('\t');

    return {
      format: 'xlsx',
      fileName,
      title: fileName,
      text: fullText,
      sections: [],
      tables: [],
      metadata: { source: 'native-xlsx-unzip' },
    };
  }

  private async parsePptx(buffer: Buffer, fileName: string): Promise<ParsedDocumentResult> {
    const zip = await JSZip.loadAsync(buffer);
    const slideFiles = Object.keys(zip.files).filter((n) => n.startsWith('ppt/slides/slide') && n.endsWith('.xml'));
    const allText: string[] = [];

    for (const slidePath of slideFiles.sort()) {
      const slideFile = zip.file(slidePath);
      if (slideFile) {
        const xml = await slideFile.async('string');
        const matches = xml.match(/<a:t[^>]*>([^<]+)<\/a:t>/g) || [];
        const slideText = matches.map((m) => m.replace(/<[^>]+>/g, '')).join(' ');
        if (slideText.trim()) {
          allText.push(slideText.trim());
        }
      }
    }

    const fullText = allText.join('\n\n');
    return {
      format: 'pptx',
      fileName,
      title: fileName,
      text: fullText,
      sections: [],
      tables: [],
      metadata: { slideCount: slideFiles.length, source: 'native-pptx-unzip' },
    };
  }

  private async parsePdf(buffer: Buffer, fileName: string): Promise<ParsedDocumentResult> {
    const raw = buffer.toString('latin1');
    const textChunks: string[] = [];
    const textRegex = /\(([^)]+)\)\s*['Tj]/g;
    let match: RegExpExecArray | null;

    while ((match = textRegex.exec(raw)) !== null) {
      const decoded = match[1].replace(/\\([()\\])/g, '$1');
      if (decoded.trim()) {
        textChunks.push(decoded);
      }
    }

    const fullText = textChunks.join(' ');
    const canonical = MarkdownToCanonicalParser.parse(fullText, fileName);

    return {
      format: 'pdf',
      fileName,
      title: canonical.title,
      text: fullText,
      sections: canonical.sections || [],
      tables: canonical.sections?.flatMap((s) => s.tables || []) || [],
      metadata: { source: 'native-pdf-parser' },
    };
  }

  private parsePlainText(buffer: Buffer, format: DocumentFormat, fileName: string): ParsedDocumentResult {
    const text = buffer.toString('utf-8');
    const canonical = MarkdownToCanonicalParser.parse(text, fileName);
    return {
      format,
      fileName,
      title: canonical.title,
      text,
      sections: canonical.sections || [],
      tables: canonical.sections?.flatMap((s) => s.tables || []) || [],
      metadata: { source: 'plain-text-parser' },
    };
  }
}
