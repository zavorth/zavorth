import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';

import { SessionModelRouteService } from '../../../../src/domain/sessions/application/SessionModelRouteService.js';

describe('SessionModelRouteService', () => {
  let root: string;
  let rawDb: ReturnType<typeof Database>;
  let service: SessionModelRouteService;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-session-model-'));
    rawDb = new Database(':memory:');
    service = new SessionModelRouteService({ storageDir: root, rawDb });
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
    rawDb.close();
  });

  it('sets and reads mid-session model route', () => {
    service.setSessionModel({
      sessionId: 'sess-1',
      modelName: 'gpt-4o-mini',
      providerName: 'openai',
      source: 'cli',
    });
    const route = service.getSessionModel('sess-1');
    expect(route?.modelName).toBe('gpt-4o-mini');
    expect(route?.providerName).toBe('openai');
    expect(route?.source).toBe('cli');
  });

  it('records per-model usage ledger', async () => {
    service.setSessionModel({ sessionId: 'sess-2', modelName: 'gemini-2.5-flash', providerName: 'gemini' });
    service.recordUsage({
      sessionId: 'sess-2',
      modelName: 'gemini-2.5-flash',
      providerName: 'gemini',
      inputTokens: 100,
      outputTokens: 50,
      estimatedCostUsd: 0.001,
    });
    service.recordUsage({
      sessionId: 'sess-2',
      modelName: 'gpt-4o',
      providerName: 'openai',
      inputTokens: 200,
      outputTokens: 80,
      estimatedCostUsd: 0.02,
    });

    const ledger = await service.getLedger('sess-2');
    expect(ledger.totalsByModel['gemini/gemini-2.5-flash'].calls).toBe(1);
    expect(ledger.totalsByModel['openai/gpt-4o'].outputTokens).toBe(80);
    expect(ledger.usage.length).toBe(2);
  });

  it('clears session model', () => {
    service.setSessionModel({ sessionId: 'sess-3', modelName: 'x' });
    service.clearSessionModel('sess-3');
    expect(service.getSessionModel('sess-3')).toBeNull();
  });
});
