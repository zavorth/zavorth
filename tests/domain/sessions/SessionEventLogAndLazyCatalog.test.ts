import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  SessionEventLog,
  getSharedSessionEventLog,
} from '../../../src/domain/sessions/infrastructure/SessionEventLog.js';
import { ToolManifestCatalog } from '../../../src/domain/ecosystem/tools/ToolManifestCatalog.js';
import type { BaseTool } from '../../../src/domain/ecosystem/tools/BaseTool.js';

describe('SessionEventLog SQLite WAL & ToolManifestCatalog (Phase 2B)', () => {
  it('appends 1,000 events with O(1) indexed sequence allocation and p99 < 5ms', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-eventlog-perf-'));
    try {
      const log = new SessionEventLog(tmpDir);
      const durationsMs: number[] = [];
      for (let i = 0; i < 1000; i += 1) {
        const start = performance.now();
        const evt = log.append('perf-session', {
          kind: 'turn.assistant_delta',
          messageId: 'm-1',
          delta: `chunk-${i}`,
        });
        durationsMs.push(performance.now() - start);
        expect(evt.seq).toBe(i);
      }
      durationsMs.sort((a, b) => a - b);
      const p99 = durationsMs[Math.floor(durationsMs.length * 0.99)] ?? 0;
      expect(p99).toBeLessThan(5);

      const events = log.readEvents('perf-session');
      expect(events).toHaveLength(1000);
      log.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('imports legacy JSONL once and prevents seq collisions across shared writers', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-eventlog-legacy-'));
    try {
      const legacyPath = path.join(tmpDir, 'legacy-sess.v1.jsonl');
      const legacyEvent = {
        version: 1,
        seq: 0,
        timestamp: '2026-12-14T00:00:00.000Z',
        sessionId: 'legacy-sess',
        kind: 'turn.user',
        messageId: 'u-0',
        content: 'hello from jsonl',
      };
      fs.writeFileSync(legacyPath, `${JSON.stringify(legacyEvent)}\n`, 'utf8');

      const logA = getSharedSessionEventLog(tmpDir);
      const logB = getSharedSessionEventLog(tmpDir);
      expect(logA).toBe(logB);

      const appended = logA.append('legacy-sess', {
        kind: 'turn.assistant_complete',
        messageId: 'a-1',
        content: 'reply from sqlite',
      });
      expect(appended.seq).toBe(1);

      const messages = logB.deriveConversationMessages('legacy-sess');
      expect(messages).toHaveLength(2);
      expect(messages[0]?.content).toBe('hello from jsonl');
      expect(messages[1]?.content).toBe('reply from sqlite');
      logA.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('registers static manifests without invoking lazy loaders until resolveTool is called', async () => {
    const catalog = new ToolManifestCatalog();
    const loader = jest.fn(async () => ({ name: 'pdf_extract' }) as unknown as BaseTool);

    catalog.registerManifest({
      name: 'pdf_extract',
      description: 'Extracts text from PDF documents',
      category: 'documents',
      tags: ['pdf', 'document'],
      effectClass: 'observation',
      parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
      loader,
    });

    expect(catalog.hasManifest('pdf_extract')).toBe(true);
    expect(catalog.isLoaded('pdf_extract')).toBe(false);
    expect(loader).not.toHaveBeenCalled();

    const [first, second] = await Promise.all([
      catalog.resolveTool('pdf_extract'),
      catalog.resolveTool('pdf_extract'),
    ]);
    expect(first).toBe(second);
    expect(loader).toHaveBeenCalledTimes(1);
    expect(catalog.isLoaded('pdf_extract')).toBe(true);
  });
});
