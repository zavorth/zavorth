/**
 * Cockpit parity evidence (ADR-058 Fase 3): memory-wiki extension.
 *
 * The cockpit plugin exposed agent-facing wiki page operations (apply,
 * search, get, status) over a vault. The canonical successor is the memory
 * domain wiki service (MemoryWikiService over GitMarkdownWikiService),
 * registered under the `memory.wiki` capability. These pins cover the
 * consumer-facing page operations: upsert, search, get, and validation.
 *
 * Residual not ported 1:1 (plugin machinery, not page operations): vault
 * generation identity, compiled-cache publication, import-run state, source
 * sync orchestration, and the prompt-section builder. See the Fase 3 status
 * in docs/migration/parity-completion-plan.md.
 */
import { afterAll, describe, expect, it } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MemoryWikiService } from '../../src/domain/memory/application/MemoryWikiService.js';

const storageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-memory-wiki-parity-'));

afterAll(() => {
  fs.rmSync(storageDir, { recursive: true, force: true });
});

describe('memory-wiki parity (cockpit successor)', () => {
  const service = new MemoryWikiService({ storageDir });

  it('upserts, searches, and reads back a wiki page', () => {
    const upserted = service.upsertPage({
      title: 'Quixotic Ledger Parity',
      body: 'The quixotic ledger records every parity decision.',
      tags: ['parity'],
    });

    expect(upserted.ok).toBe(true);
    expect(upserted.page).not.toBeNull();
    const pageId = upserted.page?.pageId ?? '';
    expect(pageId.length).toBeGreaterThan(0);

    const found = service.getPage(pageId);
    expect(found?.title).toBe('Quixotic Ledger Parity');
    expect(found?.body).toContain('quixotic ledger');

    const search = service.searchPages({ query: 'quixotic ledger' });
    expect(search.ok).toBe(true);
    expect(search.pages.some((page) => page.pageId === pageId)).toBe(true);

    const listed = service.listPages();
    expect(listed.some((page) => page.pageId === pageId)).toBe(true);
  });

  it('rejects empty upserts without creating a page', () => {
    const rejected = service.upsertPage({ title: '', body: '' });

    expect(rejected.ok).toBe(false);
    expect(rejected.page).toBeNull();
    expect(rejected.error).toBe('title and body are required');
  });
});
