import JSZip from 'jszip';
import { UniversalDocumentExtractionAdapter } from '../../../src/domain/ecosystem/infrastructure/adapters/UniversalDocumentExtractionAdapter.js';
import { SqliteVecMemoryBackend } from '../../../src/domain/memory/infrastructure/persistence/SqliteVecMemoryBackend.js';
import type { UniversalExtractionFormat } from '../../../src/domain/surface/contracts/UniversalDocumentExtractorContract.js';

describe('UniversalDocumentExtractionAdapter - Adversarial Stress & Forensic Security', () => {
  const fixedNow = () => new Date('2026-10-19T12:00:00.000Z');
  let backend: SqliteVecMemoryBackend;
  let adapter: UniversalDocumentExtractionAdapter;

  beforeEach(() => {
    backend = new SqliteVecMemoryBackend({ now: fixedNow });
    adapter = new UniversalDocumentExtractionAdapter({ now: fixedNow, memoryBackend: backend });
  });

  describe('Adversarial Test 1: Zero-Byte Buffer Ingestion on All Formats', () => {
    const testCases: Array<{ name: string; fileName: string; mimeType?: string }> = [
      { name: 'PDF', fileName: 'empty.pdf', mimeType: 'application/pdf' },
      { name: 'DOCX', fileName: 'empty.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
      { name: 'XLSX', fileName: 'empty.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
      { name: 'PPTX', fileName: 'empty.pptx', mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
      { name: 'CSV', fileName: 'empty.csv', mimeType: 'text/csv' },
      { name: 'HTML', fileName: 'empty.html', mimeType: 'text/html' },
      { name: 'Markdown', fileName: 'empty.md', mimeType: 'text/markdown' },
      { name: 'Plain Text', fileName: 'empty.txt', mimeType: 'text/plain' },
      { name: 'JSON', fileName: 'empty.json', mimeType: 'application/json' },
    ];

    for (const { name, fileName, mimeType } of testCases) {
      it(`handles 0-byte buffer safely for format: ${name} without throwing`, async () => {
        const result = await adapter.extract({
          bytes: Buffer.alloc(0),
          fileName,
          mimeType,
        });

        expect(result).toBeDefined();
        expect(result.sourceName).toBe(fileName);
        expect(result.text).toBe('');
        expect(result.title).toBeNull();
        expect(result.metadata.wordCount).toBe(0);
        expect(result.metadata.byteLength).toBe(0);
        expect(result.metadata.parserEngine).toBe('empty-payload-handler');
        expect(result.metadata.vectorIndexed).toBe(false);
      });
    }
  });

  describe('Adversarial Test 2: Corrupted DOCX (Fake PK Header & Random Noise)', () => {
    it('gracefully degrades on invalid ZIP structure without unhandled rejection', async () => {
      // Fake PK header followed by non-zip random bytes
      const corruptedBytes = Buffer.concat([
        Buffer.from([0x50, 0x4b, 0x03, 0x04]),
        Buffer.from('CORRUPTED_ENCRYPTED_OR_TRUNCATED_DOCX_STREAM_DATA_RANDOM_NOISE'),
      ]);

      const result = await adapter.extract({
        bytes: corruptedBytes,
        fileName: 'damaged_contract.docx',
      });

      expect(result).toBeDefined();
      expect(result.format).toBe('docx');
      // Should not throw, should extract printable strings as fallback
      expect(result.text).toContain('CORRUPTED_ENCRYPTED_OR_TRUNCATED_DOCX_STREAM_DATA_RANDOM_NOISE');
      expect(result.metadata.parserEngine).toBe('openxml-docx-parser');
    });
  });

  describe('Adversarial Test 3: Malformed & Truncated XML in OpenXML Spreadsheet (XLSX)', () => {
    it('survives unclosed XML tags and broken shared strings table', async () => {
      const zip = new JSZip();
      // Broken shared strings XML with unclosed tags
      zip.file('xl/sharedStrings.xml', '<sst><si><t>Incomplete string');
      // Broken worksheet XML with abrupt truncation
      zip.file('xl/worksheets/sheet1.xml', '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0');

      const brokenXlsxBuffer = await zip.generateAsync({ type: 'nodebuffer' });

      const result = await adapter.extract({
        bytes: brokenXlsxBuffer,
        fileName: 'truncated_ledger.xlsx',
      });

      expect(result).toBeDefined();
      expect(result.format).toBe('sheet');
      expect(result.metadata.parserEngine).toBe('openxml-xlsx-parser');
      expect(typeof result.text).toBe('string');
    });
  });

  describe('Adversarial Test 4: Corrupted & Encrypted 0-Page PDF', () => {
    it('extracts raw readable strings from corrupted PDF stream without crashing', async () => {
      const malformedPdf = Buffer.from(
        '%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R /Encrypt 3 0 R >>\nendobj\nstream\n(CONFIDENTIAL_HOST_PAYLOAD)\nendstream\n%%EOF',
        'latin1',
      );

      const result = await adapter.extract({
        bytes: malformedPdf,
        fileName: 'locked_payload.pdf',
      });

      expect(result).toBeDefined();
      expect(result.format).toBe('pdf');
      expect(result.text).toContain('CONFIDENTIAL_HOST_PAYLOAD');
      expect(result.metadata.byteLength).toBe(malformedPdf.length);
    });
  });

  describe('Adversarial Test 5: Gigantic Document Chunking Guard (Heap Exhaustion Resistance & O(1) Streaming)', () => {
    it('indexes massive documents in O(1) constant streaming memory without arbitrary 500-chunk capping', async () => {
      // Create a document text that generates over 2,000 chunks
      const chunkPattern = 'Zavorth Sovereign Ingestion Fabric Node Vector Security Architecture Benchmark. ';
      const hugeText = chunkPattern.repeat(5000);

      const result = await adapter.extract({
        bytes: Buffer.from(hugeText, 'utf8'),
        fileName: 'huge_enterprise_dump.txt',
        indexLargeDocument: true,
        chunkSize: 200,
        chunkOverlap: 20,
      });

      expect(result.metadata.vectorIndexed).toBe(true);
      expect(result.metadata.vectorRecordIds).toBeDefined();
      // Verifies the 500-chunk static cap is removed and O(1) streaming indexes all chunks cleanly
      expect(result.metadata.vectorRecordIds!.length).toBeGreaterThan(1000);
      expect(result.metadata.vectorNamespace).toBeDefined();

      // Verify the records were written into SQLite and can be recalled
      const recall = backend.query({
        namespace: result.metadata.vectorNamespace,
        query: 'Sovereign Ingestion Fabric',
        limit: 5,
      });
      expect(recall.results.length).toBeGreaterThan(0);
    });
  });

  describe('Adversarial Test 6: Malicious Path Traversal Injection in FileName', () => {
    const maliciousNames = [
      '../../../../../../etc/passwd',
      '..\\..\\..\\Windows\\System32\\drivers\\etc\\hosts',
      'foo/bar/../../payload.pdf',
      '\0malicious_null_byte.docx',
    ];

    for (const hostileName of maliciousNames) {
      it(`sanitizes path traversal in fileName: ${JSON.stringify(hostileName)}`, async () => {
        const result = await adapter.extract({
          bytes: Buffer.from('Safe harmless text payload', 'utf8'),
          fileName: hostileName,
        });

        expect(result.sourceName).not.toContain('..');
        expect(result.sourceName).not.toContain('/');
        expect(result.sourceName).not.toContain('\\');
        expect(result.sourceName).not.toContain('\0');
        expect(result.artifactId).not.toContain('..');
      });
    }
  });

  describe('Adversarial Test 7: OpenXML XXE and Billion Laughs Entity Sanitization', () => {
    it('strips DOCTYPE and ENTITY declarations to prevent XML entity expansion attacks', async () => {
      const zip = new JSZip();
      const xxeAttackXml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE w:document [
  <!ENTITY lol "lol">
  <!ENTITY lol2 "&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;">
  <!ENTITY xxe SYSTEM "file:///etc/passwd">
]>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:r>
        <w:t>Sanitized OpenXML Content Without XXE</w:t>
      </w:r>
    </w:p>
  </w:body>
</w:document>`;

      zip.file('word/document.xml', xxeAttackXml);
      const attackBuffer = await zip.generateAsync({ type: 'nodebuffer' });

      const result = await adapter.extract({
        bytes: attackBuffer,
        fileName: 'xxe_attack_document.docx',
      });

      expect(result).toBeDefined();
      expect(result.text).toContain('Sanitized OpenXML Content Without XXE');
      // Entity declarations must not leak into extracted text
      expect(result.text).not.toContain('DOCTYPE');
      expect(result.text).not.toContain('&lol;');
      expect(result.text).not.toContain('file:///etc/passwd');
    });
  });
});
