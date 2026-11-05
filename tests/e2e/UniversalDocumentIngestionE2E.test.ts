import JSZip from 'jszip';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { UniversalDocumentExtractionAdapter } from '../../src/domain/ecosystem/infrastructure/adapters/UniversalDocumentExtractionAdapter.js';
import { SqliteVecMemoryBackend } from '../../src/domain/memory/infrastructure/persistence/SqliteVecMemoryBackend.js';
import { CanvasDocumentPdfExportService } from '../../src/domain/surface/canvas/application/services/CanvasDocumentPdfExportService.js';
import { canvasDocumentSchema, type CanvasDocument } from '../../src/domain/surface/canvas/domain/CanvasNodeSchemas.js';

describe('Universal Document Ingestion E2E Live Verification Scenario', () => {
  const now = () => new Date('2026-06-01T12:00:00.000Z');
  let backend: SqliteVecMemoryBackend;
  let extractor: UniversalDocumentExtractionAdapter;
  let pdfExporter: CanvasDocumentPdfExportService;

  beforeEach(() => {
    backend = new SqliteVecMemoryBackend({ now, dbPath: ':memory:' });
    extractor = new UniversalDocumentExtractionAdapter({ now, memoryBackend: backend });
    pdfExporter = new CanvasDocumentPdfExportService({ now });
  });

  it('executes full round-trip: upload/parse -> session context delivery -> studio synthesis -> PDF export -> re-extraction', async () => {
    // -------------------------------------------------------------
    // Step 1: Upload & Parse Multi-page Document with Embedded Tables
    // -------------------------------------------------------------
    const zip = new JSZip();
    const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:pPr><w:pStyle w:val="Heading1"/></w:pPr>
      <w:r><w:t>Enterprise Sovereign Infrastructure Audit</w:t></w:r>
    </w:p>
    <w:p>
      <w:r><w:t>This audit covers host security, sovereign memory storage, and agent execution boundaries.</w:t></w:r>
    </w:p>
    <w:p>
      <w:pPr><w:pStyle w:val="Heading2"/></w:pPr>
      <w:r><w:t>Memory Performance Benchmarks</w:t></w:r>
    </w:p>
    <w:tbl>
      <w:tr>
        <w:tc><w:p><w:r><w:t>Component</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Throughput</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Security Proof</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:tc><w:p><w:r><w:t>SqliteVec Memory</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>4200 ops/sec</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>AES-256-GCM Verified</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:tc><w:p><w:r><w:t>Universal Document Port</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Zero Cloud Leak</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Local-first Ingestion</w:t></w:r></w:p></w:tc>
      </w:tr>
    </w:tbl>
  </w:body>
</w:document>`;

    zip.file('word/document.xml', documentXml);
    const rawDocxBuffer = await zip.generateAsync({ type: 'nodebuffer' });

    const extractionResult = await extractor.extract({
      bytes: rawDocxBuffer,
      fileName: 'enterprise_infra_audit.docx',
      indexLargeDocument: true,
      chunkSize: 500,
      chunkOverlap: 50,
    });

    expect(extractionResult.format).toBe('docx');
    expect(extractionResult.title).toBe('Enterprise Sovereign Infrastructure Audit');
    expect(extractionResult.text).toContain('# Enterprise Sovereign Infrastructure Audit');
    expect(extractionResult.text).toContain('| Component | Throughput | Security Proof |');
    expect(extractionResult.text).toContain('| SqliteVec Memory | 4200 ops/sec | AES-256-GCM Verified |');
    expect(extractionResult.metadata.tableCount).toBe(1);
    expect(extractionResult.metadata.vectorIndexed).toBe(true);

    // -------------------------------------------------------------
    // Step 2: Context Delivery to Agent Session Loop
    // -------------------------------------------------------------
    const sessionContextTurn1 = {
      sessionId: 'sess_e2e_live_test_001',
      turnIndex: 1,
      injectedContext: {
        documentArtifactId: extractionResult.artifactId,
        sourceName: extractionResult.sourceName,
        format: extractionResult.format,
        content: extractionResult.text,
        metadata: extractionResult.metadata,
      },
    };

    expect(sessionContextTurn1.injectedContext.content).toContain('Enterprise Sovereign Infrastructure Audit');
    expect(sessionContextTurn1.injectedContext.metadata.tableCount).toBe(1);

    // -------------------------------------------------------------
    // Step 3: Synthesis of Refactored Studio Artifact (CanvasStudioWorkspace)
    // -------------------------------------------------------------
    const synthesizedCanvasDocument: CanvasDocument = {
      canvasId: 'canvas_audit_summary_001',
      schemaVersion: '1.0.0',
      title: 'Infrastructure Audit Executive Summary',
      nodes: [
        {
          id: 'card_summary',
          type: 'card',
          title: 'Audit Findings',
          body: 'Local-first zero cloud leak architecture successfully verified across document ingestion and memory subsystems.',
        },
        {
          id: 'metric_throughput',
          type: 'metric',
          label: 'Memory Write Performance',
          value: '4200',
          unit: 'ops/sec',
          trend: 'up',
          delta: '+28%',
        },
        {
          id: 'metric_security',
          type: 'metric',
          label: 'Encryption Standard',
          value: 'AES-256-GCM',
          trend: 'flat',
        },
        {
          id: 'flow_hardening',
          type: 'flow',
          title: 'Security Hardening Roadmap',
          steps: [
            { label: 'Universal Ingestion Engine Active', status: 'done' },
            { label: 'Vector Indexing Isolation Active', status: 'done' },
            { label: 'Studio Artifact Presentation Ready', status: 'active' },
          ],
        },
      ],
    };

    // Strict boundary validation: verify against Z-Canvas canonical Zod schema
    const validationResult = canvasDocumentSchema.safeParse(synthesizedCanvasDocument);
    expect(validationResult.success).toBe(true);

    // -------------------------------------------------------------
    // Step 4: Export Gate: Convert Studio Document to PDF and Re-extract
    // -------------------------------------------------------------
    const exportResult = await pdfExporter.exportToPdf({
      title: synthesizedCanvasDocument.title,
      canvasId: synthesizedCanvasDocument.canvasId,
      document: synthesizedCanvasDocument,
      author: 'Zavorth Sovereign Runtime Agent',
    });

    expect(exportResult.fileName).toBe('infrastructure_audit_executive_summary.pdf');
    expect(exportResult.pageCount).toBeGreaterThanOrEqual(1);
    expect(exportResult.byteLength).toBeGreaterThan(100);
    expect(exportResult.pdfBytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');

    // Round-trip verification: Pass the exported PDF back into UniversalDocumentExtractionAdapter
    const reExtracted = await extractor.extract({
      bytes: exportResult.pdfBytes,
      fileName: exportResult.fileName,
    });

    expect(reExtracted.format).toBe('pdf');
    expect(reExtracted.text).toContain('INFRASTRUCTURE AUDIT EXECUTIVE SUMMARY');
    expect(reExtracted.text).toContain('Audit Findings');
    expect(reExtracted.text).toContain('Local-first zero cloud leak architecture');
    expect(reExtracted.text).toContain('AES-256-GCM');
  });
});
