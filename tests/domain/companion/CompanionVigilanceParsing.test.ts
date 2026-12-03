import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { logger } from '../../../src/ai-gateway/shared/utils/logger.js';
import { CompanionVigilanceService } from '../../../src/domain/channels/companion/application/services/CompanionVigilanceService.js';
import {
  type ICompanionApprovalPort,
  type ICompanionLlmPort,
  type IVigilanceSource,
  type VigilanceSignal,
} from '../../../src/domain/channels/companion/contracts/CompanionVigilanceContracts.js';

function makeSignal(overrides: Partial<VigilanceSignal> = {}): VigilanceSignal {
  return {
    id: 'sig-1',
    sourceId: 'test-source',
    kind: 'connector',
    summary: 'New high-priority email arrived',
    riskClass: 'low',
    collectedAt: '2026-10-22T10:00:00.000Z',
    ...overrides,
  };
}

function makeSource(signals: VigilanceSignal[]): IVigilanceSource {
  return { sourceId: 'test-source', collect: async () => signals };
}

function makeLlm(response: string): ICompanionLlmPort {
  return { chat: async () => ({ content: response }) };
}

function makeApproval(calls: Array<Record<string, unknown>>): ICompanionApprovalPort {
  return {
    requestApproval: async (request) => {
      calls.push(request as unknown as Record<string, unknown>);
      return { permissionId: `perm-${calls.length}`, status: 'pending' };
    },
  };
}

function fixedNow(): () => Date {
  let tick = 0;
  return () => {
    tick += 1;
    return new Date(2026, 9, 22, 10, 0, tick);
  };
}

function makeService(content: string, warn?: (message: string, context?: unknown) => void): CompanionVigilanceService {
  return new CompanionVigilanceService({
    sources: [makeSource([makeSignal()])],
    llm: makeLlm(content),
    now: fixedNow(),
    warn,
  });
}

function captureWarn(): { messages: string[]; warn: (message: string) => void } {
  const messages: string[] = [];
  return {
    messages,
    warn: (message: string) => {
      messages.push(message);
    },
  };
}

function invalidPayloadWarn(messages: readonly string[]): string {
  const warn = messages.find((message) => message.includes('LLM returned an invalid decision payload'));
  expect(warn).toBeDefined();
  return warn ?? '';
}

describe('CompanionVigilanceService — decision payload parsing', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('fenced JSON object parses (extraction strips the markdown fence)', async () => {
    const fenced = '```json\n' + JSON.stringify({ insights: [{ decision: 'tell', title: 'Weekly digest ready', reason: 'Aggregated activity' }] }) + '\n```';

    const result = await makeService(fenced).runVigilanceCycle();

    expect(result.ok).toBe(true);
    expect(result.skipped).toBeNull();
    expect(result.told).toBe(1);
  });

  test('top-level array of insights parses', async () => {
    const array = JSON.stringify([{ decision: 'tell', title: 'Weekly digest ready', reason: 'Aggregated activity' }]);

    const result = await makeService(array).runVigilanceCycle();

    expect(result.ok).toBe(true);
    expect(result.skipped).toBeNull();
    expect(result.told).toBe(1);
    expect(result.insights[0].title).toBe('Weekly digest ready');
  });

  test('insights nested under a "result" wrapper parse', async () => {
    const wrapped = JSON.stringify({ result: { insights: [{ decision: 'tell', title: 'Wrapped insight', reason: 'Envelope drift' }] } });

    const result = await makeService(wrapped).runVigilanceCycle();

    expect(result.ok).toBe(true);
    expect(result.told).toBe(1);
  });

  test('decision "ASK" and " Tell " normalize to lowercase before validation', async () => {
    const approvalCalls: Array<Record<string, unknown>> = [];
    const service = new CompanionVigilanceService({
      sources: [makeSource([makeSignal()])],
      llm: makeLlm(JSON.stringify({ insights: [{ decision: 'ASK', title: 'Approve calendar hold', reason: 'Conflicting meeting requires a decision' }] })),
      approval: makeApproval(approvalCalls),
      now: fixedNow(),
    });

    const result = await service.runVigilanceCycle();

    expect(result.asked).toBe(1);
    expect(result.insights[0].decision).toBe('ask');
    expect(approvalCalls).toHaveLength(1);

    const padded = await makeService(JSON.stringify({ insights: [{ decision: ' Tell ', title: 'FYI', reason: 'Informational' }] })).runVigilanceCycle();

    expect(padded.told).toBe(1);
  });

  test('missing title: fails loudly — warn message carries the offending path and a raw sample', async () => {
    const { messages, warn: capture } = captureWarn();
    const payload = JSON.stringify({ insights: [{ decision: 'tell', reason: 'No title given' }] });

    const result = await makeService(payload, capture).runVigilanceCycle();

    expect(result.ok).toBe(false);
    expect(result.skipped).toBe('invalid_payload');
    expect(result.insights).toHaveLength(0);
    const warn = invalidPayloadWarn(messages);
    expect(warn).toContain('insights.0.title');
    expect(warn).toContain('raw="');
    expect(warn).toContain('No title given');
  });

  test('non-JSON prose with no braces: fails with "no JSON object found"', async () => {
    const { messages, warn: capture } = captureWarn();

    const result = await makeService('Sorry, I cannot summarize these signals.', capture).runVigilanceCycle();

    expect(result.ok).toBe(false);
    expect(result.skipped).toBe('invalid_payload');
    expect(result.insights).toHaveLength(0);
    expect(invalidPayloadWarn(messages)).toContain('no JSON object found in LLM response');
  });

  test('a 60-item insights array fails the schema cap (max 50) instead of being silently truncated', async () => {
    const { messages, warn: capture } = captureWarn();
    const many = JSON.stringify({ insights: Array.from({ length: 60 }, (_, index) => ({ decision: 'tell', title: `insight ${index}`, reason: 'r' })) });

    const result = await makeService(many, capture).runVigilanceCycle();

    expect(result.ok).toBe(false);
    expect(result.skipped).toBe('invalid_payload');
    expect(result.insights).toHaveLength(0);
    const warn = invalidPayloadWarn(messages);
    expect(warn).toContain('insights: ');
    expect(warn).toContain('…');
  });
});
