import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { SessionTokenMeter } from '../../../src/domain/execution/infrastructure/sessions/SessionTokenMeter.js';
import { SessionEventJournal } from '../../../src/domain/execution/infrastructure/sessions/SessionEventJournal.js';
import type {
  TokenPriceQuote,
  TokenPricingPort,
} from '../../../src/domain/governance/pricing/TokenPricingPort.js';

function pricingPort(quote: TokenPriceQuote): TokenPricingPort {
  return { quote: () => quote };
}

function createTempJournalPath(): { dir: string; dbPath: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-token-meter-'));
  return { dir, dbPath: path.join(dir, 'events.db') };
}

describe('SessionTokenMeter', () => {
  let dir: string;
  let dbPath: string;
  let eventLog: SessionEventJournal;

  beforeEach(() => {
    ({ dir, dbPath } = createTempJournalPath());
    eventLog = new SessionEventJournal({ dbPath });
  });

  afterEach(() => {
    eventLog.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('aggregates consecutive turns of one session', () => {
    const meter = new SessionTokenMeter(eventLog);
    meter.record({
      sessionId: 'ses_meter_1',
      inputTokens: 100,
      outputTokens: 40,
      cacheReadTokens: 500,
      providerName: 'openai',
      modelId: 'gpt-x',
      surface: 'cli',
    });
    const summary = meter.record({
      sessionId: 'ses_meter_1',
      inputTokens: 80,
      outputTokens: 60,
    });

    expect(summary.turns).toBe(2);
    expect(summary.inputTokens).toBe(180);
    expect(summary.outputTokens).toBe(100);
    expect(summary.cacheReadTokens).toBe(500);
    expect(summary.cacheWriteTokens).toBe(0);
    expect(summary.totalTokens).toBe(780);
    expect(summary.lastTurnAt).not.toBe('');
  });

  it('keeps sessions independent and lists most-recent-first', () => {
    const meter = new SessionTokenMeter();
    meter.record({ sessionId: 'ses_a', inputTokens: 10, outputTokens: 1 });
    meter.record({ sessionId: 'ses_b', inputTokens: 20, outputTokens: 2 });
    meter.record({ sessionId: 'ses_a', inputTokens: 5, outputTokens: 1 });

    const summaries = meter.listSummaries();
    expect(summaries).toHaveLength(2);
    expect(summaries[0].sessionId).toBe('ses_a');
    expect(summaries[0].turns).toBe(2);
    expect(summaries[1].sessionId).toBe('ses_b');
  });

  it('returns null for untracked sessions', () => {
    const meter = new SessionTokenMeter();
    expect(meter.getSummary('ses_absent')).toBeNull();
  });

  it('throws loudly on invalid meter input', () => {
    const meter = new SessionTokenMeter();
    expect(() => meter.record({ sessionId: '  ', inputTokens: 1, outputTokens: 1 })).toThrow(/non-empty sessionId/);
    expect(() => meter.record({ sessionId: 'ses_x', inputTokens: -5, outputTokens: 1 })).toThrow(/invalid inputTokens/);
    expect(() => meter.record({ sessionId: 'ses_x', inputTokens: Number.NaN, outputTokens: 1 })).toThrow(/invalid inputTokens/);
  });

  it('appends a tokens.recorded audit event when wired to the event log', () => {
    const meter = new SessionTokenMeter(eventLog);
    meter.record({
      sessionId: 'ses_audit',
      inputTokens: 100,
      outputTokens: 50,
      cacheWriteTokens: 30,
      providerName: 'anthropic',
      modelId: 'claude-y',
    });

    const replay = eventLog.replay('ses_audit');
    expect(replay.integrity).toBe('ok');
    expect(replay.events).toHaveLength(1);
    expect(replay.events[0].payload).toMatchObject({
      kind: 'tokens.recorded',
      inputTokens: 100,
      outputTokens: 50,
      cacheWriteTokens: 30,
      providerName: 'anthropic',
      modelId: 'claude-y',
    });
  });

  it('still aggregates when no event journal is attached', () => {
    const meter = new SessionTokenMeter();
    const summary = meter.record({ sessionId: 'ses_nolog', inputTokens: 7, outputTokens: 3 });
    expect(summary.totalTokens).toBe(10);
    const detachedJournal = new SessionEventJournal({ dbPath });
    expect(detachedJournal.replay('ses_nolog').integrity).toBe('missing');
    detachedJournal.close();
  });

  it('keeps the runtime path alive when the event journal rejects the append', () => {
    const meter = new SessionTokenMeter(eventLog);
    eventLog.append('ses_blocked', { kind: 'session.created', title: 'T', directory: '/d', model: 'm' });

    const Database = require('better-sqlite3');
    const db = new Database(dbPath);
    db.prepare("UPDATE session_event SET hash = 'tampered' WHERE session_id = ? AND seq = 1").run('ses_blocked');
    db.close();

    expect(() => meter.record({ sessionId: 'ses_blocked', inputTokens: 1, outputTokens: 1 })).not.toThrow();
    const summary = meter.getSummary('ses_blocked');
    expect(summary?.turns).toBe(1);
  });

  it('keeps the recorded spend after a restart', () => {
    const meter = new SessionTokenMeter(eventLog);
    meter.record({ sessionId: 'ses_durable', inputTokens: 100, outputTokens: 40 });
    meter.record({ sessionId: 'ses_durable', inputTokens: 20, outputTokens: 5 });

    // The process restarts: a new handle over the same journal, a new meter.
    eventLog.close();
    const restartedJournal = new SessionEventJournal({ dbPath });
    const restartedMeter = new SessionTokenMeter(restartedJournal);

    try {
      const summary = restartedMeter.getSummary('ses_durable');
      expect(summary?.turns).toBe(2);
      expect(summary?.inputTokens).toBe(120);
      expect(summary?.outputTokens).toBe(45);
      expect(summary?.totalTokens).toBe(165);

      const summaries = restartedMeter.listSummaries();
      expect(summaries.map((entry) => entry.sessionId)).toEqual(['ses_durable']);
      expect(summaries[0].turns).toBe(2);
    } finally {
      restartedJournal.close();
    }
  });

  it('records the priced cost of a turn in the journal and in its summary', () => {
    const pricing = pricingPort({
      status: 'priced',
      modelId: 'priced-model',
      providerId: 'openai',
      source: 'model-catalog',
      rates: {
        inputUsdPerMillion: 2,
        outputUsdPerMillion: 10,
        cacheReadUsdPerMillion: 1,
        cacheWriteUsdPerMillion: 2.5,
        reasoningUsdPerMillion: null,
      },
      updatedAt: '2026-11-14T00:00:00.000Z',
      free: false,
      freshness: 'fresh',
    });
    const meter = new SessionTokenMeter({ journal: eventLog, pricing });

    const summary = meter.record({
      sessionId: 'ses_priced',
      inputTokens: 1_000_000,
      outputTokens: 100_000,
      cacheReadTokens: 100_000,
      cacheWriteTokens: 100_000,
      providerName: 'openai',
      modelId: 'priced-model',
    });

    expect(summary.costUsd).toBeCloseTo(2.95, 6);
    expect(summary.unpricedTurns).toBe(0);
    expect(summary.costStatus).toBe('complete');
    expect(eventLog.replay('ses_priced').events[0].payload).toMatchObject({
      kind: 'tokens.recorded',
      costUsd: 2.95,
      pricingSource: 'model-catalog',
      pricingFreshness: 'fresh',
    });
  });

  it('keeps an unknown price explicit instead of reporting a free turn', () => {
    const pricing = pricingPort({
      status: 'unpriced',
      modelId: 'unknown-model',
      providerId: 'openai',
      source: 'model-catalog',
      rates: null,
      updatedAt: null,
      free: false,
      freshness: 'unknown',
    });
    const meter = new SessionTokenMeter({ journal: eventLog, pricing });

    const summary = meter.record({
      sessionId: 'ses_unpriced',
      inputTokens: 100,
      outputTokens: 20,
      providerName: 'openai',
      modelId: 'unknown-model',
    });

    expect(summary.costUsd).toBe(0);
    expect(summary.unpricedTurns).toBe(1);
    expect(summary.costStatus).toBe('partial');
    expect(eventLog.replay('ses_unpriced').events[0].payload).not.toHaveProperty('costUsd');
  });

  it('records a free model as a priced zero-cost turn', () => {
    const pricing = pricingPort({
      status: 'priced',
      modelId: 'local-model',
      providerId: 'ollama',
      source: 'model-catalog',
      rates: {
        inputUsdPerMillion: 0,
        outputUsdPerMillion: 0,
        cacheReadUsdPerMillion: null,
        cacheWriteUsdPerMillion: null,
        reasoningUsdPerMillion: null,
      },
      updatedAt: null,
      free: true,
      freshness: 'fresh',
    });
    const meter = new SessionTokenMeter({ journal: eventLog, pricing });

    const summary = meter.record({
      sessionId: 'ses_free',
      inputTokens: 100,
      outputTokens: 20,
      providerName: 'ollama',
      modelId: 'local-model',
    });

    expect(summary.costUsd).toBe(0);
    expect(summary.unpricedTurns).toBe(0);
    expect(summary.costStatus).toBe('complete');
    expect(eventLog.replay('ses_free').events[0].payload).toMatchObject({ costUsd: 0 });
  });

  it('counts a turn whose event could not be written', () => {
    const meter = new SessionTokenMeter(eventLog);
    eventLog.append('ses_partial', { kind: 'session.created', title: 'T', directory: '/d', model: 'm' });

    const Database = require('better-sqlite3');
    const db = new Database(dbPath);
    db.prepare("UPDATE session_event SET hash = 'tampered' WHERE session_id = ? AND seq = 1").run('ses_partial');
    db.close();

    const summary = meter.record({ sessionId: 'ses_partial', inputTokens: 11, outputTokens: 3 });

    expect(summary.turns).toBe(1);
    expect(summary.totalTokens).toBe(14);
  });
});
