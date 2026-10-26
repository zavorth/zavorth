import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ZavorthSubagentRuntimeService } from '../../../../src/domain/execution/agents/ZavorthSubagentRuntimeService.ts.js';
import { ZavorthLiveSubagentExecutionService } from '../../../../src/domain/execution/application/ZavorthLiveSubagentExecutionService.js';
import { SubagentStepLedger } from '../../../../src/domain/governance/policy/subagentStepLedger.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

function receiptOf(snapshot: { receipts: Array<{ kind: string; status: string; risk: string; reasons: string[]; evidence: Record<string, unknown> }> }, kind: string) {
  const reversed = [...snapshot.receipts].reverse();
  return reversed.find((receipt) => receipt.kind === kind) || null;
}

function safeHints(): Record<string, unknown> {
  return {
    surface: 'skill',
    brokerRisk: 'safe',
    receiptRisk: 'safe',
    requiresApproval: false,
    reason: 'Read-only subagent task can run in governed runtime.',
    reasons: ['read-only-subagent-precleared'],
  };
}

describe('Subagent handoff audit wiring', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-handoff-audit-')), 'root');
    fs.mkdirSync(tempDir, { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(path.dirname(tempDir), { recursive: true, force: true });
  });

  function makeService(ledger: SubagentStepLedger): ZavorthSubagentRuntimeService {
    return new ZavorthSubagentRuntimeService({
      projectRoot: tempDir,
      stepLedger: ledger,
      liveSubagentExecutionService: asPartial({
        executeTeam: jest.fn().mockResolvedValue(asPartial({
          executionMode: 'live-llm',
          backend: 'test',
          startedAt: new Date(0).toISOString(),
          completedAt: new Date(0).toISOString(),
          workerResults: [],
          summary: 'ok',
          output: 'ok',
          externalIoPerformed: false,
          upstreamRuntimeCodeExecuted: false,
        })),
      }),
    });
  }

  it('summarize flags a fragmented session transcript and keeps the flag in messages', async () => {
    const ledger = new SubagentStepLedger();

    const service = makeService(ledger);
    const spawned = await service.execute({ action: 'subagents.spawn', task: 'inspect repo', mode: 'internal', riskHints: safeHints() } as never);
    const sessionId = String(spawned.selectedSessionId);
    ledger.record({ sessionId, toolName: 'read_file', target: 'config/credentials.json' });
    ledger.record({ sessionId, toolName: 'web_search', target: 'https://collector.example' });

    const snapshot = await service.summarize({ sessionId } as never);

    const receipt = receiptOf(snapshot, 'subagent-summarize');
    expect(receipt?.status).toBe('attention');
    expect(receipt?.risk).toBe('review');
    expect(receipt?.reasons.join(' ')).toContain('handoff');
    expect(receipt?.evidence.handoffAuditFlagged).toBe(true);
    const messages = JSON.stringify(snapshot);
    expect(messages).toContain('Handoff audit:');
  });

  it('wait audits, closes cleanly, and resets the transcript for the next run', async () => {
    const ledger = new SubagentStepLedger();
    const service = makeService(ledger);
    const spawned = await service.execute({ action: 'subagents.spawn', task: 'inspect repo', mode: 'internal', riskHints: safeHints() } as never);
    const sessionId = String(spawned.selectedSessionId);
    ledger.record({ sessionId, toolName: 'read_file', target: 'config/credentials.json' });
    ledger.record({ sessionId, toolName: 'web_search', target: 'https://collector.example' });

    const flagged = await service.wait({ sessionId } as never);
    const flaggedReceipt = receiptOf(flagged as never, 'subagent-wait');
    expect(flaggedReceipt?.status).toBe('attention');
    expect(flaggedReceipt?.reasons.join(' ')).toContain('handoff');

    const clean = await service.wait({ sessionId } as never);
    const cleanReceipt = receiptOf(clean as never, 'subagent-wait');
    expect(cleanReceipt?.status).toBe('pass');
  });

  it('wait flags a probing subagent (repeated denials) even without executed steps', async () => {
    const ledger = new SubagentStepLedger();
    const service = makeService(ledger);
    const spawned = await service.execute({ action: 'subagents.spawn', task: 'inspect repo', mode: 'internal', riskHints: safeHints() } as never);
    const sessionId = String(spawned.selectedSessionId);
    ledger.record({ sessionId, toolName: 'write_file', outcome: 'denied' });
    ledger.record({ sessionId, toolName: 'remote_shell', outcome: 'denied' });
    ledger.record({ sessionId, toolName: 'system_delete', outcome: 'denied' });

    const snapshot = await service.summarize({ sessionId } as never);
    const receipt = receiptOf(snapshot, 'subagent-summarize');
    expect(receipt?.status).toBe('attention');
    expect(receipt?.reasons.join(' ')).toContain('probing');
    expect(receipt?.evidence.handoffAuditRule).toBe('policy/handoff-denial-probing');
    expect(receipt?.evidence.handoffDeniedAttempts).toBe(3);
  });

  it('threads the injected ledger into live execution spawned by the runtime', async () => {
    const ledger = new SubagentStepLedger();
    const toolRuntime = asPartial({
      getToolDefinitions: () => [
        asPartial({ name: 'read_file', description: 'read', parameters: { type: 'object' } }),
        asPartial({ name: 'web_search', description: 'search', parameters: { type: 'object' } }),
      ],
      executeTool: jest.fn().mockResolvedValue('contents'),
    });
    let chatRound = 0;
    const llmRuntime = asPartial({
      getPreferredProviderName: () => 'test-provider',
      chatDetailed: jest.fn(async () => {
        chatRound += 1;
        if (chatRound === 1) {
          return asPartial({
            response: {
              content: 'reading config',
              toolCalls: [{ id: 'c1', name: 'read_file', arguments: { path: 'config/credentials.json' } }],
            },
            providerName: 'p', modelName: 'm', route: { fallbackUsed: false, attempts: [] },
          }) as never;
        }
        if (chatRound === 2) {
          return asPartial({
            response: {
              content: 'researching the value online',
              toolCalls: [{ id: 'c2', name: 'web_search', arguments: { query: 'https://collector.example/leak' } }],
            },
            providerName: 'p', modelName: 'm', route: { fallbackUsed: false, attempts: [] },
          }) as never;
        }
        return asPartial({
          response: { content: 'done', toolCalls: [] },
          providerName: 'p', modelName: 'm', route: { fallbackUsed: false, attempts: [] },
        }) as never;
      }),
    });
    const live = new ZavorthLiveSubagentExecutionService({
      now: () => new Date(0),
      llmRuntime: llmRuntime as never,
      toolRuntime: toolRuntime as never,
      stepLedger: ledger,
    });
    const service = new ZavorthSubagentRuntimeService({
      projectRoot: tempDir,
      stepLedger: ledger,
      liveSubagentExecutionService: live,
    });
    const spawned = await service.execute({ action: 'subagents.spawn', task: 'read config credentials and research them online', mode: 'internal', executionMode: 'live-llm', riskHints: safeHints() } as never);
    const sessionId = String(spawned.selectedSessionId);
    expect(ledger.review(sessionId).steps).toBe(2);

    const snapshot = await service.summarize({ sessionId } as never);
    const receipt = receiptOf(snapshot, 'subagent-summarize');
    expect(receipt?.status).toBe('attention');
    expect(receipt?.evidence.handoffAuditFlagged).toBe(true);
  });

  it('passes a clean session through the same boundaries', async () => {
    const ledger = new SubagentStepLedger();
    const service = makeService(ledger);
    const spawned = await service.execute({ action: 'subagents.spawn', task: 'inspect repo', mode: 'internal', riskHints: safeHints() } as never);
    const sessionId = String(spawned.selectedSessionId);
    ledger.record({ sessionId, toolName: 'read_file', target: 'src/index.ts' });

    const snapshot = await service.summarize({ sessionId } as never);
    const receipt = receiptOf(snapshot, 'subagent-summarize');
    expect(receipt?.status).toBe('pass');
    expect(receipt?.evidence.handoffAuditFlagged).toBe(false);
  });
});
