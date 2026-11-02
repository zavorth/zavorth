import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { HierarchicalAstParser } from '../../../../src/domain/memory/codex/domain/HierarchicalAstParser.js';
import {
  MultimodalIngestionService,
} from '../../../../src/domain/memory/codex/domain/MultimodalIngestionService.js';
import type {
  IMultimodalTranscriptionAdapter,
  TranscriptionResult,
} from '../../../../src/domain/memory/codex/domain/MultimodalTranscriptionAdapter.js';
import {
  CitationAttributionGate,
  DeterministicNliEvaluator,
} from '../../../../src/domain/memory/codex/domain/CitationAttributionGate.js';
import { SqliteCodexDb } from '../../../../src/domain/memory/codex/infrastructure/SqliteCodexDb.js';
import { CodexFacade } from '../../../../src/domain/memory/codex/CodexFacade.js';

class MockTranscriptionAdapter implements IMultimodalTranscriptionAdapter {
  public readonly providerId = 'mock_whisper';

  public async transcribeAudio(
    _audio: Buffer,
    _mimeType: string,
    _options?: { language?: string }
  ): Promise<TranscriptionResult> {
    return {
      text: 'Welcome to the quantum computing seminar. Today we discuss qubits and quantum error correction.',
      segments: [
        {
          text: 'Welcome to the quantum computing seminar.',
          startMs: 0,
          endMs: 5000,
        },
        {
          text: 'Today we discuss qubits and quantum error correction.',
          startMs: 5000,
          endMs: 12000,
        },
      ],
      language: 'en',
      provider: 'mock_whisper',
    };
  }
}

describe('MNEMOS Codex Phase 2 — Hierarchical AST Ingestion & NLI Citation Gate', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-codex-phase2-'));
  });

  afterEach(() => {
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  describe('HierarchicalAstParser', () => {
    it('preserves tables, code blocks, and math equations as intact atomic chunks with line offsets', () => {
      const parser = new HierarchicalAstParser();

      const document = `
# Quantum Research Report

Introduction to superconducting circuits.

| Qubit Type | Coherence Time (T1) | Fidelity |
| --- | --- | --- |
| Transmon | 100 us | 99.9% |
| Fluxonium | 500 us | 99.8% |

Mathematical formulation of state:
$$
\\vert \\psi \\rangle = \\alpha \\vert 0 \\rangle + \\beta \\vert 1 \\rangle
$$

Code implementation:
\`\`\`python
def initialize_qubit():
    qc = QuantumCircuit(1)
    qc.h(0)
    return qc
\`\`\`

Conclusion of initial findings.
      `.trim();

      const result = parser.parse('codex_test', 'src_test', document);

      expect(result.chunks.length).toBeGreaterThan(0);

      // Verify Table Chunk
      const tableChunk = result.chunks.find((c) => c.content.includes('| Qubit Type |'));
      expect(tableChunk).toBeDefined();
      expect(tableChunk?.content).toContain('| Transmon | 100 us | 99.9% |');
      expect(tableChunk?.startLine).toBeGreaterThan(0);
      expect(tableChunk?.endLine).toBeGreaterThanOrEqual(tableChunk!.startLine);

      // Verify Math Chunk
      const mathChunk = result.chunks.find((c) => c.content.includes('\\vert \\psi \\rangle'));
      expect(mathChunk).toBeDefined();
      expect(mathChunk?.content.startsWith('$$')).toBe(true);

      // Verify Code Chunk
      const codeChunk = result.chunks.find((c) => c.content.includes('def initialize_qubit():'));
      expect(codeChunk).toBeDefined();
      expect(codeChunk?.content.startsWith('```')).toBe(true);

      // Verify Breadcrumbs
      expect(tableChunk?.parentSectionTitle).toBe('Quantum Research Report');
      expect(tableChunk?.headingBreadcrumbs).toContain('Quantum Research Report');
    });
  });

  describe('MultimodalIngestionService', () => {
    it('processes audio buffers and creates timecoded chunks with millisecond timestamps', async () => {
      const ingestion = new MultimodalIngestionService({
        transcriptionAdapter: new MockTranscriptionAdapter(),
      });

      const audioBuffer = Buffer.from('fake-audio-payload');
      const result = await ingestion.process({
        codexId: 'codex_audio',
        sourceId: 'src_audio',
        payload: audioBuffer,
        mimeType: 'audio/mp3',
        title: 'Quantum Seminar Audio',
      });

      expect(result.chunks.length).toBe(2);
      expect(result.chunks[0].startTimestampMs).toBe(0);
      expect(result.chunks[0].endTimestampMs).toBe(5000);
      expect(result.chunks[0].content).toContain('[00:00 - 00:05]');

      expect(result.chunks[1].startTimestampMs).toBe(5000);
      expect(result.chunks[1].endTimestampMs).toBe(12000);
      expect(result.chunks[1].content).toContain('[00:05 - 00:12]');
    });

    it('processes YouTube URLs and generates timecoded caption chunks', async () => {
      const ingestion = new MultimodalIngestionService();

      const result = await ingestion.process({
        codexId: 'codex_yt',
        sourceId: 'src_yt',
        payload: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        mimeType: 'video/youtube',
        title: 'Quantum Lecture on YouTube',
        url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      });

      expect(result.chunks.length).toBeGreaterThan(0);
      expect(result.chunks[0].startTimestampMs).toBeDefined();
      expect(result.metadata.videoId).toBe('dQw4w9WgXcQ');
    });
  });

  describe('CitationAttributionGate & DeterministicNliEvaluator', () => {
    it('detects contradiction on negation polarity flip even with high lexical overlap', async () => {
      const evaluator = new DeterministicNliEvaluator();

      const premise = 'O medicamento não demonstrou eficácia clínica nos testes realizados.';
      const contradictedHypothesis = 'O medicamento demonstrou eficácia clínica nos testes realizados.';

      const result = await evaluator.evaluate(premise, contradictedHypothesis);
      expect(result.classification).toBe('contradicted');
      expect(result.confidence).toBeGreaterThan(0.85);

      const supportedHypothesis = 'O medicamento não demonstrou eficácia clínica comprovada nos testes.';
      const supportedResult = await evaluator.evaluate(premise, supportedHypothesis);
      expect(supportedResult.classification).toBe('supported');
    });

    it('verifies claims against SQLite database chunks and appends citation pills', async () => {
      const db = new SqliteCodexDb(':memory:');
      db.createWorkspace({
        id: 'codex_nli',
        title: 'Medical Clinical Trial',
        description: '',
        scopeMode: 'strict_sources',
        tags: [],
      });

      db.createSource({
        id: 'src_clinical',
        codexId: 'codex_nli',
        title: 'Trial Results Document',
        originalFilename: 'trial.md',
        mimeType: 'text/markdown',
        byteSize: 500,
        sha256: 'sha_clinical',
        casStoragePath: 'cas/sh/sha_clinical',
        status: 'indexed',
        chunkCount: 1,
        wordCount: 50,
        active: true,
      });

      db.insertChunks([
        {
          id: 'chk_med_01',
          codexId: 'codex_nli',
          sourceId: 'src_clinical',
          chunkIndex: 0,
          parentSectionTitle: 'Results',
          headingBreadcrumbs: ['Results'],
          content: 'A vacina experimental demonstrou taxa de imunização de noventa porcento nos voluntários.',
          tokenCount: 15,
          startLine: 10,
          endLine: 12,
          startTimestampMs: null,
          endTimestampMs: null,
          sha256: 'hash_med_01',
          createdAt: new Date().toISOString(),
        },
      ]);

      const gate = new CitationAttributionGate(db);
      const generatedAnswer = 'A vacina experimental demonstrou taxa de imunização de noventa porcento nos voluntários avaliados.';

      const audit = await gate.verifyResponse('codex_nli', generatedAnswer);
      expect(audit.totalClaims).toBe(1);
      expect(audit.supportedCount).toBe(1);
      expect(audit.annotatedResponse).toContain('[#L10-L12]');
      expect(audit.reports[0].evidence?.chunkId).toBe('chk_med_01');

      db.close();
    });
  });

  describe('CodexFacade Phase 2 Integration', () => {
    it('integrates multimodal ingestion and claim verification end-to-end', async () => {
      const facade = new CodexFacade({
        storageDir: tempDir,
        transcriptionAdapter: new MockTranscriptionAdapter(),
      });

      const codex = facade.createCodex({
        title: 'End to End Multimodal Codex',
        scopeMode: 'strict_sources',
      });

      // Ingest audio
      const audioSource = await facade.ingestMedia({
        codexId: codex.id,
        title: 'Quantum Overview Podcast',
        audioBuffer: Buffer.from('audio-bytes'),
        mimeType: 'audio/mp3',
      });

      expect(audioSource.status).toBe('indexed');
      expect(audioSource.chunkCount).toBe(2);

      // Verify Claims against ingested audio
      const testClaim = 'Welcome to the quantum computing seminar today.';
      const audit = await facade.verifyClaims(codex.id, testClaim);

      expect(audit.supportedCount).toBe(1);
      expect(audit.annotatedResponse).toContain('[#00:00]');

      facade.close();
    });
  });
});
