import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { CasFileStore } from '../../../../src/domain/memory/codex/infrastructure/CasFileStore.js';
import { SqliteCodexDb } from '../../../../src/domain/memory/codex/infrastructure/SqliteCodexDb.js';
import { CodexFacade } from '../../../../src/domain/memory/codex/CodexFacade.js';

describe('MNEMOS Codex Phase 1 — Foundational Data & Storage Substrate', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-codex-test-'));
  });

  afterEach(() => {
    try {
      if (fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    } catch {
      // Ignore temporary file lock during rapid teardown on Windows
    }
  });

  describe('CasFileStore', () => {
    it('stores a buffer, generates a deterministic SHA-256 hash, and deduplicates', async () => {
      const cas = new CasFileStore(tempDir);
      const content = 'Zavorth Autonomous Agent Architecture Document';
      const buffer = Buffer.from(content, 'utf-8');

      const result1 = await cas.storeBuffer(buffer);
      expect(result1.sha256).toBeDefined();
      expect(result1.byteSize).toBe(buffer.byteLength);
      expect(result1.relativePath).toContain('cas');

      // Verify file exists at sharded path
      const absPath = cas.getAbsolutePath(result1.sha256);
      expect(fs.existsSync(absPath)).toBe(true);
      expect(cas.has(result1.sha256)).toBe(true);

      // Verify content read
      const readContent = cas.readString(result1.sha256);
      expect(readContent).toBe(content);

      // Verify deduplication: storing again produces identical result without error
      const result2 = await cas.storeBuffer(buffer);
      expect(result2.sha256).toBe(result1.sha256);
      expect(result2.byteSize).toBe(result1.byteSize);

      // Verify integrity check
      expect(cas.verifyIntegrity(result1.sha256)).toBe(true);
      expect(cas.verifyIntegrity('0000000000000000000000000000000000000000000000000000000000000000')).toBe(false);
    });
  });

  describe('SqliteCodexDb', () => {
    it('manages workspaces, sources, chunks and executes FTS5 lexical searches', () => {
      const db = new SqliteCodexDb(':memory:');

      // 1. Create Workspace
      const workspace = db.createWorkspace({
        id: 'codex_test_01',
        title: 'Zavorth Core Research',
        description: 'Researching memory systems and agent autonomy',
        scopeMode: 'strict_sources',
        tags: ['core', 'ai'],
      });

      expect(workspace.id).toBe('codex_test_01');
      expect(workspace.scopeMode).toBe('strict_sources');

      const retrieved = db.getWorkspace('codex_test_01');
      expect(retrieved).not.toBeNull();
      expect(retrieved?.title).toBe('Zavorth Core Research');

      // 2. Update Scope Mode
      const scopeUpdated = db.updateWorkspaceScope('codex_test_01', 'sources_and_agent_web');
      expect(scopeUpdated).toBe(true);
      expect(db.getWorkspace('codex_test_01')?.scopeMode).toBe('sources_and_agent_web');

      // 3. Create Source
      const source = db.createSource({
        id: 'src_doc_01',
        codexId: 'codex_test_01',
        title: 'Zavorth Whitepaper',
        originalFilename: 'whitepaper.md',
        mimeType: 'text/markdown',
        byteSize: 1024,
        sha256: 'abc123hash',
        casStoragePath: 'cas/ab/abc123hash',
        status: 'indexed',
        chunkCount: 2,
        wordCount: 150,
        active: true,
      });

      expect(source.id).toBe('src_doc_01');
      expect(source.active).toBe(true);

      // 4. Insert Chunks with FTS indexing
      db.insertChunks([
        {
          id: 'chk_01',
          codexId: 'codex_test_01',
          sourceId: 'src_doc_01',
          chunkIndex: 0,
          parentSectionTitle: 'Introduction',
          headingBreadcrumbs: ['Introduction'],
          content: 'Zavorth is a high performance autonomous cognitive harness.',
          tokenCount: 10,
          startLine: 1,
          endLine: 10,
          startTimestampMs: null,
          endTimestampMs: null,
          sha256: 'hash_chk_01',
          createdAt: new Date().toISOString(),
        },
        {
          id: 'chk_02',
          codexId: 'codex_test_01',
          sourceId: 'src_doc_01',
          chunkIndex: 1,
          parentSectionTitle: 'Memory Engine',
          headingBreadcrumbs: ['Memory Engine'],
          content: 'The MNEMOS storage layer uses content addressed storage and SQLite WAL.',
          tokenCount: 15,
          startLine: 11,
          endLine: 25,
          startTimestampMs: null,
          endTimestampMs: null,
          sha256: 'hash_chk_02',
          createdAt: new Date().toISOString(),
        },
      ]);

      // 5. Lexical search via FTS5
      const searchResults = db.searchLexical('codex_test_01', 'cognitive harness');
      expect(searchResults.length).toBeGreaterThan(0);
      expect(searchResults[0].chunk.id).toBe('chk_01');
      expect(searchResults[0].source.title).toBe('Zavorth Whitepaper');

      // 6. Test source filtering mask
      db.toggleSourceActive('src_doc_01', false);
      const searchWithActiveFilter = db.searchLexical('codex_test_01', 'cognitive harness', 10, true);
      expect(searchWithActiveFilter.length).toBe(0);

      const searchWithAllSources = db.searchLexical('codex_test_01', 'cognitive harness', 10, false);
      expect(searchWithAllSources.length).toBe(1);

      // 7. Artifact creation
      const artifact = db.createArtifact({
        id: 'art_01',
        codexId: 'codex_test_01',
        artifactType: 'report',
        title: 'Summary Report',
        content: '# Executive Summary\nAll tests passing.',
        format: 'markdown',
        sourceEvidenceIds: ['src_doc_01'],
      });

      expect(artifact.id).toBe('art_01');
      const artifactsList = db.listArtifacts('codex_test_01');
      expect(artifactsList.length).toBe(1);

      db.close();
    });
  });

  describe('CodexFacade', () => {
    it('integrates CAS and SQLite for full ingestion, search and artifact lifecycle', async () => {
      const facade = new CodexFacade({
        storageDir: tempDir,
      });

      // Create Codex
      const codex = facade.createCodex({
        title: 'Project Zavorth Codex',
        description: 'Complete project documentation and architecture',
        scopeMode: 'strict_sources',
        tags: ['zavorth', 'architecture'],
      });

      expect(codex.id).toBeDefined();
      expect(codex.title).toBe('Project Zavorth Codex');

      // Ingest document
      const sampleMarkdown = `
# System Architecture
The Zavorth Agent is an autonomous system built on Node.js and TypeScript.

## Storage Subsystem
MNEMOS Codex provides immutable document preservation and verifiable evidence retrieval.
      `.trim();

      const source = await facade.ingestDocument({
        codexId: codex.id,
        title: 'Architecture Overview',
        content: sampleMarkdown,
        originalFilename: 'architecture.md',
        mimeType: 'text/markdown',
      });

      expect(source.status).toBe('indexed');
      expect(source.chunkCount).toBeGreaterThan(0);
      expect(source.sha256).toBeDefined();

      // Search across ingested chunks
      const results = facade.search(codex.id, 'immutable preservation');
      expect(results.length).toBeGreaterThan(0);
      expect(results[0].chunk.content).toContain('MNEMOS Codex');

      // Create Studio Artifact
      const mindMap = facade.createArtifact({
        codexId: codex.id,
        artifactType: 'mind_map',
        title: 'Architecture Mind Map',
        content: 'graph TD\n  Zavorth --> MNEMOS\n  MNEMOS --> CAS',
        format: 'mermaid',
      });

      expect(mindMap.artifactType).toBe('mind_map');
      expect(facade.listArtifacts(codex.id).length).toBe(1);

      // Cleanup
      facade.deleteCodex(codex.id);
      expect(facade.getCodex(codex.id)).toBeNull();

      facade.close();
    });
  });
});
