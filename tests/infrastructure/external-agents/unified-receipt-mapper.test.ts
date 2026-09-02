import { describe, it, expect } from 'vitest';
import { UnifiedReceiptMapper } from '../../../src/infrastructure/external-agents/UnifiedReceiptMapper.js';
import { normalizeAcpSessionReceipt, normalizeCliResult } from '../../../src/domain/external-agents/UnifiedExternalReceipt.js';

function acpReceipt(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    status: 'completed',
    session: { id: 'acp-1234-abcd-ef56', serverId: 'srv', transport: 'local-jsonrpc', liveExecutionPerformed: true },
    events: [
      { kind: 'transport-opened', at: '2026-08-31T00:00:01.000Z', summary: 'opened' },
      { kind: 'tool-request', at: '2026-08-31T00:00:02.000Z', summary: 'agent asked for read_file' },
    ],
    toolDecisions: [
      { requestId: 'r1', toolName: 'write_file', decision: 'allow' as const, reason: 'workspace write within scope', approvalRequired: false },
    ],
    output: { text: 'agent final answer', eventCount: 2 },
    ...overrides,
  };
}

describe('UnifiedReceiptMapper', () => {
  const mapper = new UnifiedReceiptMapper();

  describe('fromAcp', () => {
    it('normalizes sessionId, tool decisions, and event count', () => {
      const unified = mapper.fromAcp(acpReceipt());
      expect(unified.transportUsed).toBe('acp');
      expect(unified.sessionId).toBe('acp-1234-abcd-ef56');
      expect(unified.outputText).toBe('agent final answer');
      expect(unified.eventCount).toBe(2);
      expect(unified.toolObservations).toHaveLength(2);
      expect(unified.toolObservations[0]).toMatchObject({ toolName: 'write_file', decision: 'allow' });
      expect(unified.toolObservations[1]).toMatchObject({ toolName: 'tool-request', decision: 'observed' });
    });

    it('appends tool-like events as observed (non-decisioned) activity', () => {
      const unified = mapper.fromAcp(acpReceipt());
      const observed = unified.toolObservations.filter((o) => o.decision === 'observed');
      expect(observed).toHaveLength(1);
      expect(observed[0].toolName).toBe('tool-request');
      expect(observed[0].summary).toContain('read_file');
    });

    it('handles an ACP receipt with no tool activity', () => {
      const unified = mapper.fromAcp(acpReceipt({ toolDecisions: [], events: [] , output: { text: 'done', eventCount: 0 } }));
      expect(unified.toolObservations).toHaveLength(0);
      expect(unified.eventCount).toBe(0);
      expect(unified.sessionId).toBe('acp-1234-abcd-ef56');
    });
  });

  describe('fromCli', () => {
    it('normalizes a cli run: no session, no tool visibility', () => {
      const unified = mapper.fromCli({ stdout: 'cli answer', stderr: null, exitCode: 0 });
      expect(unified.transportUsed).toBe('cli');
      expect(unified.sessionId).toBeNull();
      expect(unified.toolObservations).toEqual([]);
      expect(unified.outputText).toBe('cli answer');
      expect(unified.exitCode).toBe(0);
    });

    it('preserves stderr and non-zero exit code', () => {
      const unified = mapper.fromCli({ stdout: '', stderr: 'agent crashed', exitCode: 1 });
      expect(unified.stderr).toBe('agent crashed');
      expect(unified.exitCode).toBe(1);
    });
  });

  describe('summarize', () => {
    it('differentiates acp and cli summaries', () => {
      const acpSummary = mapper.summarize(mapper.fromAcp(acpReceipt()));
      expect(acpSummary).toContain('acp');
      expect(acpSummary).toContain('session acp-1234');
      const cliSummary = mapper.summarize(mapper.fromCli({ stdout: 'x', stderr: null, exitCode: 0 }));
      expect(cliSummary).toContain('no tool visibility');
    });
  });
});

describe('normalizeAcpSessionReceipt / normalizeCliResult (domain purity)', () => {
  it('domain normalizers match mapper output for the same input', () => {
    const mapper = new UnifiedReceiptMapper();
    const viaMapper = mapper.fromAcp(acpReceipt());
    const viaDomain = normalizeAcpSessionReceipt(acpReceipt());
    expect(viaMapper.transportUsed).toBe(viaDomain.transportUsed);
    expect(viaMapper.sessionId).toBe(viaDomain.sessionId);
    expect(viaMapper.outputText).toBe(viaDomain.outputText);
    expect(viaMapper.eventCount).toBe(viaDomain.eventCount);
    // Mapper adds observed events on top of the domain decisions.
    expect(viaDomain.toolObservations).toEqual(viaMapper.toolObservations.slice(0, viaDomain.toolObservations.length));
  });

  it('cli normalizer is deterministic', () => {
    const a = normalizeCliResult({ stdout: 'x', stderr: null, exitCode: 0 });
    const b = normalizeCliResult({ stdout: 'x', stderr: null, exitCode: 0 });
    expect(a).toEqual(b);
  });
});
