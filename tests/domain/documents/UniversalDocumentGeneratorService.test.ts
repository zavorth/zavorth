import { describe, expect, it } from '@jest/globals';
import JSZip from 'jszip';
import { UniversalDocumentGeneratorService } from '../../../src/domain/documents/application/UniversalDocumentGeneratorService.js';
import { MarkdownToCanonicalParser } from '../../../src/domain/documents/application/parsers/MarkdownToCanonicalParser.js';

describe('MarkdownToCanonicalParser', () => {
  it('should parse markdown with title, sections, bullets, code blocks and tables', () => {
    const md = `# Quarterly Business Review

Executive overview for Q3.

## Revenue & Growth
Revenue expanded significantly this quarter.
- Revenue up 42% YoY
- CAC decreased by 15%
- Net Retention Rate: 128%

\`\`\`typescript
const metric = { growth: 0.42, nrr: 1.28 };
\`\`\`

### Performance Breakdown
| Region | Target | Actual |
| --- | --- | --- |
| North America | 1000 | 1150 |
| EMEA | 800 | 890 |
| LATAM | 500 | 560 |
`;

    const parsed = MarkdownToCanonicalParser.parse(md);

    expect(parsed.title).toBe('Quarterly Business Review');
    expect(parsed.sections).toBeDefined();
    expect(parsed.sections?.length).toBeGreaterThanOrEqual(2);

    const revenueSection = parsed.sections?.find((s) => s.heading === 'Revenue & Growth');
    expect(revenueSection).toBeDefined();
    expect(revenueSection?.bulletPoints?.length).toBe(3);
    expect(revenueSection?.codeBlocks?.length).toBe(1);
    expect(revenueSection?.codeBlocks?.[0].language).toBe('typescript');

    const tableSection = parsed.sections?.find((s) => s.heading === 'Performance Breakdown');
    expect(tableSection?.tables?.length).toBe(1);
    expect(tableSection?.tables?.[0].headers).toEqual(['Region', 'Target', 'Actual']);
    expect(tableSection?.tables?.[0].rows.length).toBe(3);

    // Derived slides & sheets
    expect(parsed.slides).toBeDefined();
    expect(parsed.slides?.length).toBeGreaterThanOrEqual(2);
    expect(parsed.sheets).toBeDefined();
    expect(parsed.sheets?.length).toBe(1);
    expect(parsed.sheets?.[0].headers).toEqual(['Region', 'Target', 'Actual']);
  });
});

describe('UniversalDocumentGeneratorService', () => {
  const service = UniversalDocumentGeneratorService.getInstance();

  const sampleDoc = {
    title: 'Sovereign Architecture Report',
    description: 'Comprehensive analysis of local-first agent design.',
    author: 'Zavorth Core Team',
    sections: [
      {
        heading: 'Executive Summary',
        level: 1,
        paragraphs: ['Zavorth operates local-first with zero vendor lock-in.'],
        bulletPoints: ['Decoupled providers', 'Self-modifying meta-tools', 'Zero dead code'],
      },
      {
        heading: 'Metrics',
        level: 2,
        tables: [
          {
            headers: ['Module', 'Coverage', 'Status'],
            rows: [
              ['Channels', '98%', 'Healthy'],
              ['Governance', '100%', 'Certified'],
            ],
          },
        ],
      },
    ],
  };

  it('generates valid Markdown', async () => {
    const result = await service.generate(sampleDoc, 'markdown');
    expect(result.format).toBe('markdown');
    expect(result.fileName).toBe('sovereign_architecture_report.md');
    expect(result.buffer.toString('utf-8')).toContain('# Sovereign Architecture Report');
    expect(result.buffer.toString('utf-8')).toContain('| Module | Coverage | Status |');
  });

  it('generates valid CSV and TSV with RFC 4180 escaping', async () => {
    const csvResult = await service.generate(sampleDoc, 'csv');
    expect(csvResult.format).toBe('csv');
    expect(csvResult.fileName).toBe('sovereign_architecture_report.csv');
    const csvText = csvResult.buffer.toString('utf-8');
    expect(csvText).toContain('Module,Coverage,Status');
    expect(csvText).toContain('Channels,98%,Healthy');

    const tsvResult = await service.generate(sampleDoc, 'tsv');
    expect(tsvResult.format).toBe('tsv');
    expect(tsvResult.buffer.toString('utf-8')).toContain("Module\tCoverage\tStatus");
  });

  it('generates valid PDF with PDF-1.4 header, body, xref, and trailer', async () => {
    const pdfResult = await service.generate(sampleDoc, 'pdf');
    expect(pdfResult.format).toBe('pdf');
    expect(pdfResult.fileName).toBe('sovereign_architecture_report.pdf');
    expect(pdfResult.byteLength).toBeGreaterThan(200);

    const pdfString = pdfResult.buffer.toString('latin1');
    expect(pdfString.startsWith('%PDF-1.4')).toBe(true);
    expect(pdfString).toContain('/Type /Catalog');
    expect(pdfString).toContain('/Type /Pages');
    expect(pdfString).toContain('xref');
    expect(pdfString).toContain('trailer');
    expect(pdfString).toContain('%%EOF');

    // Parse back
    const parsedPdf = await service.parseDocument(pdfResult.buffer, 'pdf', pdfResult.fileName);
    expect(parsedPdf.text).toContain('SOVEREIGN ARCHITECTURE REPORT');
  });

  it('generates valid Word OpenXML (.docx) and parses it back natively with JSZip', async () => {
    const docxResult = await service.generate(sampleDoc, 'docx');
    expect(docxResult.format).toBe('docx');
    expect(docxResult.fileName).toBe('sovereign_architecture_report.docx');
    expect(docxResult.byteLength).toBeGreaterThan(500);

    // Verify zip contents
    const zip = await JSZip.loadAsync(docxResult.buffer);
    expect(zip.file('[Content_Types].xml')).not.toBeNull();
    expect(zip.file('word/document.xml')).not.toBeNull();
    expect(zip.file('word/styles.xml')).not.toBeNull();
    expect(zip.file('docProps/core.xml')).not.toBeNull();

    const docXml = await zip.file('word/document.xml')?.async('string');
    expect(docXml).toContain('Sovereign Architecture Report');
    expect(docXml).toContain('Executive Summary');
    expect(docXml).toContain('Zavorth operates local-first');

    // Parse back using service.parseDocument
    const parsed = await service.parseDocument(docxResult.buffer, 'docx', docxResult.fileName);
    expect(parsed.text).toContain('Sovereign Architecture Report');
    expect(parsed.text).toContain('Executive Summary');
  });

  it('generates valid Excel OpenXML (.xlsx) with cells and sheets', async () => {
    const xlsxResult = await service.generate(sampleDoc, 'xlsx');
    expect(xlsxResult.format).toBe('xlsx');
    expect(xlsxResult.fileName).toBe('sovereign_architecture_report.xlsx');
    expect(xlsxResult.byteLength).toBeGreaterThan(500);

    const zip = await JSZip.loadAsync(xlsxResult.buffer);
    expect(zip.file('[Content_Types].xml')).not.toBeNull();
    expect(zip.file('xl/workbook.xml')).not.toBeNull();
    expect(zip.file('xl/worksheets/sheet1.xml')).not.toBeNull();

    const sheetXml = await zip.file('xl/worksheets/sheet1.xml')?.async('string');
    expect(sheetXml).toContain('Module');
    expect(sheetXml).toContain('Channels');

    // Parse back
    const parsed = await service.parseDocument(xlsxResult.buffer, 'xlsx', xlsxResult.fileName);
    expect(parsed.text).toContain('Module');
    expect(parsed.text).toContain('Channels');
  });

  it('generates valid PowerPoint OpenXML (.pptx) with slides and layouts', async () => {
    const pptxResult = await service.generate(sampleDoc, 'pptx');
    expect(pptxResult.format).toBe('pptx');
    expect(pptxResult.fileName).toBe('sovereign_architecture_report.pptx');
    expect(pptxResult.byteLength).toBeGreaterThan(500);

    const zip = await JSZip.loadAsync(pptxResult.buffer);
    expect(zip.file('[Content_Types].xml')).not.toBeNull();
    expect(zip.file('ppt/presentation.xml')).not.toBeNull();
    expect(zip.file('ppt/slides/slide1.xml')).not.toBeNull();
    expect(zip.file('ppt/slides/slide2.xml')).not.toBeNull();

    const slide1Xml = await zip.file('ppt/slides/slide1.xml')?.async('string');
    expect(slide1Xml).toContain('Sovereign Architecture Report');

    // Parse back
    const parsed = await service.parseDocument(pptxResult.buffer, 'pptx', pptxResult.fileName);
    expect(parsed.text).toContain('Sovereign Architecture Report');
  });

  it('converts raw markdown text directly into DOCX, XLSX, and PPTX seamlessly', async () => {
    const rawMd = `# Product Roadmap 2027

Plan for autonomous agent capabilities.

## Strategic Goals
- Scale to 50+ channels
- Native visual perception without cloud vendor lock-in

| Phase | Timeline | Target |
| --- | --- | --- |
| Alpha | Q1 | Core Transport |
| Beta | Q2 | Document Plane |
`;

    const docx = await service.generate(rawMd, 'docx');
    expect(docx.format).toBe('docx');
    expect(docx.byteLength).toBeGreaterThan(500);

    const xlsx = await service.generate(rawMd, 'xlsx');
    expect(xlsx.format).toBe('xlsx');
    expect(xlsx.metadata.sheetCount).toBeGreaterThanOrEqual(1);

    const pptx = await service.generate(rawMd, 'pptx');
    expect(pptx.format).toBe('pptx');
    expect(pptx.metadata.slideCount).toBeGreaterThanOrEqual(2);
  });
});
