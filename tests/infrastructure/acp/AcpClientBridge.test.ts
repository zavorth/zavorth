import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { AcpClientBridge } from '../../../src/infrastructure/acp/AcpClientBridge.js';
import { SessionPersistenceService } from '../../../src/shared/infrastructure/storage/SessionPersistenceService.js';
import { SessionEventJournal } from '../../../src/domain/execution/infrastructure/sessions/SessionEventJournal.js';
import { SessionJournalProjection } from '../../../src/domain/execution/infrastructure/sessions/SessionJournalProjection.js';
import { SessionForkService } from '../../../src/domain/execution/infrastructure/sessions/SessionForkService.js';
import { bindSessionForkRuntime } from '../../../src/shared/infrastructure/storage/SessionForkRuntime.js';
import {
  bindTokenPricingPort,
  resetTokenPricingRuntime,
} from '../../../src/domain/governance/pricing/TokenPricingRuntime.js';

jest.mock('../../../src/domain/providers/infrastructure/adapters/ProviderFactory.js', () => ({
  ProviderFactory: {
    create: jest.fn().mockReturnValue({
      chat: jest.fn(async () => ({
        content: 'Test response from provider',
        tokens: {
          input: 10,
          output: 20,
          reasoning: 5,
          cacheRead: 2,
          cacheWrite: 1,
        },
      })),
    }),
  },
}));

describe('AcpClientBridge (Desktop & Dashboard Coexistence)', () => {
  let bridge: AcpClientBridge;
  let journalDir: string;
  let journal: SessionEventJournal;

  beforeEach(() => {
    SessionPersistenceService.resetForTesting();
    journalDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-acp-bridge-'));
    journal = new SessionEventJournal({ dbPath: path.join(journalDir, 'events.db') });
    const projection = new SessionJournalProjection(journal);
    bindSessionForkRuntime(new SessionForkService(journal, projection));
    bridge = new AcpClientBridge();
  });

  afterEach(() => {
    resetTokenPricingRuntime();
    bindSessionForkRuntime(null);
    journal.close();
    fs.rmSync(journalDir, { recursive: true, force: true });
  });

  it('should create and retrieve active session across surfaces', async () => {
    const session = await bridge.getOrCreateSession('Desktop Work Session', 'Claude 3.7 Sonnet');
    expect(session.id).toBeDefined();
    expect(session.title).toBe('Desktop Work Session');

    const active = bridge.getActiveSession();
    expect(active?.id).toBe(session.id);
  });

  it('should list sessions from shared persistence', async () => {
    await bridge.getOrCreateSession('Session A');
    await bridge.getOrCreateSession('Session B');

    const list = await bridge.listSessions();
    expect(list.length).toBeGreaterThanOrEqual(2);
  });

  it('should stream thoughts and calculate dynamic prompt cost', async () => {
    const session = await bridge.getOrCreateSession('Stream Session');
    const events: string[] = [];

    bridge.onStreamEvent((event) => {
      if (event.type === 'thought' || event.type === 'chunk') {
        events.push(event.type);
      }
    });

    const result = await bridge.sendPrompt(session.id, 'Help me implement an agnostic router');
    expect(result.response).toBe('Test response from provider');
    expect(result.cost).toBeGreaterThanOrEqual(0);
    expect(result.turnCost).toBeNull();
    expect(result.costStatus).toBe('partial');
    expect(result.unpricedTurns).toBe(1);
    expect(result.tokens).toEqual({
      input: 10,
      output: 20,
      reasoning: 5,
      cache_read: 2,
      cache_write: 1,
    });
    expect(events).toContain('thought');
    expect(events).toContain('chunk');
  });

  it('preserves known spend when the current turn has no governed price', async () => {
    const session = await bridge.getOrCreateSession('Priced Subtotal Session');
    SessionPersistenceService.updateSession(session.id, { cost: 0.25 });

    const result = await bridge.sendPrompt(session.id, 'Continue the audited task');
    const stored = SessionPersistenceService.getSession(session.id);

    expect(result.cost).toBe(0.25);
    expect(result.turnCost).toBeNull();
    expect(stored?.cost).toBe(0.25);
    expect(stored?.costStatus).toBe('partial');
    expect(stored?.unpricedTurns).toBe(1);
  });

  it('preserves an unknown cost status when a later turn has a known price', async () => {
    const session = await bridge.getOrCreateSession('Unknown Status Session', 'priced-model');
    SessionPersistenceService.updateSession(session.id, {
      cost: 0.25,
      costStatus: 'unknown',
      unpricedTurns: 0,
    });
    bindTokenPricingPort({
      quote: (modelId, providerId) => ({
        status: 'priced',
        modelId,
        providerId: providerId ?? null,
        source: 'acp-test-pricing',
        rates: {
          inputUsdPerMillion: 1,
          outputUsdPerMillion: 2,
          cacheReadUsdPerMillion: 0.5,
          cacheWriteUsdPerMillion: 0.75,
          reasoningUsdPerMillion: 3,
        },
        updatedAt: '2026-11-15T00:00:00.000Z',
        free: false,
        freshness: 'fresh',
      }),
    });

    const result = await bridge.sendPrompt(session.id, 'Continue with a priced turn');
    const stored = SessionPersistenceService.getSession(session.id);

    expect(result.turnCost).not.toBeNull();
    expect(result.cost).toBeGreaterThan(0.25);
    expect(result.costStatus).toBe('unknown');
    expect(result.unpricedTurns).toBe(0);
    expect(stored?.costStatus).toBe('unknown');
  });

  it('should fork session into a child branch for desktop branching', async () => {
    const parent = await bridge.getOrCreateSession('Main Branch');
    const forked = await bridge.forkSession(parent.id, 'Child Branch');

    expect(forked).not.toBeNull();
    expect(forked?.parentId).toBe(parent.id);
    expect(bridge.getActiveSession()?.id).toBe(forked?.id);
  });
});
