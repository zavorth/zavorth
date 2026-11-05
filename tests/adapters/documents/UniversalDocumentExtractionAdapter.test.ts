import JSZip from 'jszip';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { UniversalDocumentExtractionAdapter } from '../../../src/domain/ecosystem/infrastructure/adapters/UniversalDocumentExtractionAdapter.js';
import { SqliteVecMemoryBackend } from '../../../src/domain/memory/infrastructure/persistence/SqliteVecMemoryBackend.js';

describe('UniversalDocumentExtractionAdapter', () => {
  const now = () => new Date('2026-06-01T12:00:00.000Z');
  let backend: SqliteVecMemoryBackend;
  let adapter: UniversalDocumentExtractionAdapter;

  beforeEach(() => {
    backend = new SqliteVecMemoryBackend({ now, dbPath: ':memory:' });
    adapter = new UniversalDocumentExtractionAdapter({ now, memoryBackend: backend });
  });

  it('extracts plain text and markdown documents with outline metadata', async () => {
    const markdownContent = [
      '# Architectural Blueprint',
      'The sovereign fabric operates with local-first governance.',
      '## Pillar 1: Universal Ingestion',
      'All office and binary documents are normalized into canonical text envelopes.',
    ].join('\n\n');

    const result = await adapter.extract({
      bytes: Buffer.from(markdownContent, 'utf8'),
      fileName: 'blueprint.md',
    });

    expect(result.format).toBe('markdown');
    expect(result.title).toBe('Architectural Blueprint');
    expect(result.text).toContain('The sovereign fabric operates with local-first governance.');
    expect(result.structuredOutline).toHaveLength(2);
    expect(result.structuredOutline?.[0]).toEqual({ title: 'Architectural Blueprint', level: 1 });
    expect(result.structuredOutline?.[1]).toEqual({ title: 'Pillar 1: Universal Ingestion', level: 2 });
    expect(result.metadata.wordCount).toBeGreaterThan(10);
    expect(result.metadata.parserEngine).toBe('markdown-ast-extractor');
  });

  it('extracts structured tables from CSV documents into clean markdown grids', async () => {
    const csvContent = [
      'Service,Status,LatencyMs',
      'AgentGateway,Active,12',
      'SqliteVec,Active,4',
      'UnifiedWorkbench,Active,8',
    ].join('\n');

    const result = await adapter.extract({
      bytes: Buffer.from(csvContent, 'utf8'),
      fileName: 'telemetry.csv',
    });

    expect(result.format).toBe('sheet');
    expect(result.metadata.sheetCount).toBe(1);
    expect(result.metadata.tableCount).toBe(1);
    expect(result.text).toContain('| Service | Status | LatencyMs |');
    expect(result.text).toContain('| AgentGateway | Active | 12 |');
  });

  it('extracts Word OpenXML (.docx) documents, paragraphs, headings, tables, and images', async () => {
    const zip = new JSZip();
    const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:pPr>
        <w:pStyle w:val="Heading1"/>
      </w:pPr>
      <w:r><w:t>Quarterly Sovereign Roadmap</w:t></w:r>
    </w:p>
    <w:p>
      <w:r><w:t>The core runtime maintains zero vendor lock-in across all modules.</w:t></w:r>
    </w:p>
    <w:tbl>
      <w:tr>
        <w:tc><w:p><w:r><w:t>Milestone</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Status</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:tc><w:p><w:r><w:t>Phase 1 Universal Extraction</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Completed</w:t></w:r></w:p></w:tc>
      </w:tr>
    </w:tbl>
  </w:body>
</w:document>`;

    zip.file('word/document.xml', documentXml);
    zip.file('word/media/figure1.png', Buffer.from([0x89, 0x50, 0x4e, 0x47]));

    const docxBuffer = await zip.generateAsync({ type: 'nodebuffer' });
    const result = await adapter.extract({
      bytes: docxBuffer,
      fileName: 'roadmap.docx',
    });

    expect(result.format).toBe('docx');
    expect(result.title).toBe('Quarterly Sovereign Roadmap');
    expect(result.text).toContain('# Quarterly Sovereign Roadmap');
    expect(result.text).toContain('The core runtime maintains zero vendor lock-in');
    expect(result.text).toContain('| Milestone | Status |');
    expect(result.text).toContain('| Phase 1 Universal Extraction | Completed |');
    expect(result.metadata.tableCount).toBe(1);
    expect(result.metadata.hasImages).toBe(true);
    expect(result.images).toHaveLength(1);
    expect(result.images?.[0].name).toBe('figure1.png');
    expect(result.structuredOutline).toEqual([
      { title: 'Quarterly Sovereign Roadmap', level: 1 },
    ]);
  });

  it('extracts PowerPoint OpenXML (.pptx) slide decks in presentation order', async () => {
    const zip = new JSZip();
    const slide1Xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:sp>
        <p:txBody>
          <a:p><a:r><a:t>Executive Summary</a:t></a:r></a:p>
          <a:p><a:r><a:t>Zavorth sovereign agent fabric presentation.</a:t></a:r></a:p>
        </p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
</p:sld>`;

    const slide2Xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:sp>
        <p:txBody>
          <a:p><a:r><a:t>Architecture Overview</a:t></a:r></a:p>
          <a:p><a:r><a:t>Three-column spatial grid layout.</a:t></a:r></a:p>
        </p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
</p:sld>`;

    zip.file('ppt/slides/slide1.xml', slide1Xml);
    zip.file('ppt/slides/slide2.xml', slide2Xml);

    const pptxBuffer = await zip.generateAsync({ type: 'nodebuffer' });
    const result = await adapter.extract({
      bytes: pptxBuffer,
      fileName: 'presentation.pptx',
    });

    expect(result.format).toBe('pptx');
    expect(result.metadata.slideCount).toBe(2);
    expect(result.text).toContain('### Slide 1: Executive Summary');
    expect(result.text).toContain('### Slide 2: Architecture Overview');
    expect(result.title).toBe('Executive Summary');
  });

  it('extracts Excel OpenXML (.xlsx) sheets with shared strings into markdown tables', async () => {
    const zip = new JSZip();
    const sharedStringsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="4" uniqueCount="4">
  <si><t>Metric</t></si>
  <si><t>Target</t></si>
  <si><t>Latency</t></si>
  <si><t>Under 50ms</t></si>
</sst>`;

    const sheet1Xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1">
      <c r="A1" t="s"><v>0</v></c>
      <c r="B1" t="s"><v>1</v></c>
    </row>
    <row r="2">
      <c r="A2" t="s"><v>2</v></c>
      <c r="B2" t="s"><v>3</v></c>
    </row>
  </sheetData>
</worksheet>`;

    zip.file('xl/sharedStrings.xml', sharedStringsXml);
    zip.file('xl/worksheets/sheet1.xml', sheet1Xml);

    const xlsxBuffer = await zip.generateAsync({ type: 'nodebuffer' });
    const result = await adapter.extract({
      bytes: xlsxBuffer,
      fileName: 'metrics.xlsx',
    });

    expect(result.format).toBe('sheet');
    expect(result.metadata.sheetCount).toBe(1);
    expect(result.text).toContain('| Metric | Target |');
    expect(result.text).toContain('| Latency | Under 50ms |');
  });

  it('indexes large documents locally into SqliteVecMemoryBackend with zero cloud leakage', async () => {
    const largeParagraphs = Array.from({ length: 40 }, (_, i) =>
      `Paragraph ${i + 1}: The sovereign agent architecture provides privacy-first vector indexing. All embeddings and cosine similarity checks are computed strictly on the local host machine.`,
    ).join('\n\n');

    const result = await adapter.extract({
      bytes: Buffer.from(largeParagraphs, 'utf8'),
      fileName: 'confidential_enterprise_manual.txt',
      indexLargeDocument: true,
      chunkSize: 400,
      chunkOverlap: 50,
    });

    expect(result.metadata.vectorIndexed).toBe(true);
    expect(result.metadata.vectorRecordIds).toBeDefined();
    expect(result.metadata.vectorRecordIds!.length).toBeGreaterThan(5);

    // Verify local retrieval from the SQLite backend without network calls
    const recall = backend.query({
      namespace: result.metadata.vectorNamespace,
      query: 'sovereign agent architecture privacy-first',
      limit: 3,
    });

    expect(recall.results.length).toBeGreaterThan(0);
    expect(recall.results[0].text).toContain('sovereign agent architecture');
  });

  it('preserves backwards compatibility for PdfExtractionAdapter and ReadabilityExtractionAdapter contracts', () => {
    const smoke = adapter.runSmoke();
    expect(smoke.artifacts).toHaveLength(2);
    expect(smoke.receipts).toHaveLength(2);
    expect(smoke.receipts[0].status).toBe('artifact-created');
    expect(smoke.receipts[1].status).toBe('artifact-created');
  });
});
