import { describe, expect, it } from '@jest/globals';
import {
  AnsiInlineExecutionRenderer,
} from '../../../../src/infrastructure/execution/streaming/AnsiInlineExecutionRenderer.js';
import type {
  DelegationStreamEvent,
} from '../../../../src/domain/execution/streaming/DelegationStreamEvent.js';

const started: DelegationStreamEvent = {
  kind: 'delegation.started',
  executionId: 'exec-1',
  agentId: 'agent-a',
  capabilityId: 'external:agent-a:tool.search',
  at: new Date(0).toISOString(),
  transportKind: 'cli',
  isolationKind: 'process-direct',
};

const tick: DelegationStreamEvent = {
  kind: 'delegation.tick',
  executionId: 'exec-1',
  agentId: 'agent-a',
  capabilityId: 'external:agent-a:tool.search',
  at: new Date(0).toISOString(),
  outputBytes: 2_000,
  durationMs: 4_000,
  chunkBytes: 500,
  lastOutputAt: new Date(0).toISOString(),
  tail: 'npm test 12/40',
};

const heartbeat: DelegationStreamEvent = {
  kind: 'delegation.heartbeat',
  executionId: 'exec-1',
  agentId: 'agent-a',
  capabilityId: 'external:agent-a:tool.search',
  at: new Date(0).toISOString(),
  outputBytes: 2_000,
  durationMs: 14_000,
  silentMs: 9_000,
};

const completed: DelegationStreamEvent = {
  kind: 'delegation.completed',
  executionId: 'exec-1',
  agentId: 'agent-a',
  capabilityId: 'external:agent-a:tool.search',
  at: new Date(0).toISOString(),
  outputBytes: 5_000,
  durationMs: 6_000,
  exitCode: 0,
};

const failed: DelegationStreamEvent = {
  kind: 'delegation.failed',
  executionId: 'exec-1',
  agentId: 'agent-a',
  capabilityId: 'external:agent-a:tool.search',
  at: new Date(0).toISOString(),
  outputBytes: 500,
  durationMs: 1_000,
  reason: 'stall detected beyond the idle budget',
};

function buffer(): { text: string; write: (line: string) => void } {
  const state = { text: '' };
  return {
    // A getter keeps `.text` live: the renderer mutates `state` after return.
    get text() {
      return state.text;
    },
    write: (line: string) => {
      state.text += line;
    },
  };
}

function ttyRenderer() {
  const out = buffer();
  const renderer = new AnsiInlineExecutionRenderer({
    write: out.write,
    environment: { term: 'xterm-256color', isTty: true, ci: false },
  });
  return { renderer, out };
}

describe('AnsiInlineExecutionRenderer (P7.d CLI surface)', () => {
  it('interactive mode: started prints one status line', () => {
    const { renderer, out } = ttyRenderer();
    renderer.consume(started);
    expect(out.text).toContain('agent-a');
    expect(out.text).toContain('external:agent-a:tool.search');
    expect(out.text).not.toContain('\u001b[1A');
  });

  it('interactive mode: ticks rewrite the SAME line in place', () => {
    const { renderer, out } = ttyRenderer();
    renderer.consume(started);
    renderer.consume(tick);
    expect(out.text).toContain('\u001b[1A\u001b[2K'); // cursor up + clear line
    expect(out.text).toContain('500B/s'); // 2000B / 4000ms
    expect(out.text).toContain('npm test 12/40');
  });

  it('interactive mode: heartbeat keeps the line alive with the silence marker', () => {
    const { renderer, out } = ttyRenderer();
    renderer.consume(started);
    renderer.consume(heartbeat);
    expect(out.text).toContain('◌');
  });

  it('interactive mode: completed clears the line and prints the outcome', () => {
    const { renderer, out } = ttyRenderer();
    renderer.consume(started);
    renderer.consume(completed);
    expect(out.text).toContain('✓');
    expect(out.text).toContain('done in 6s (5000B)');
    expect(out.text.endsWith('\n')).toBe(true);
  });

  it('interactive mode: failed prints the reason with the failure marker', () => {
    const { renderer, out } = ttyRenderer();
    renderer.consume(started);
    renderer.consume(failed);
    expect(out.text).toContain('✗');
    expect(out.text).toContain('stall detected beyond the idle budget');
  });

  it('TERM=dumb degrades to clean append lifecycle lines with zero escapes', () => {
    const out = buffer();
    const renderer = new AnsiInlineExecutionRenderer({
      write: out.write,
      environment: { term: 'dumb', isTty: true, ci: false },
    });
    renderer.consume(started);
    renderer.consume(tick);
    renderer.consume(heartbeat);
    renderer.consume(completed);
    expect(out.text).not.toContain('\u001b');
    expect(out.text).toContain('[delegation] started');
    expect(out.text).toContain('[delegation] completed');
    expect(out.text).not.toContain('npm test 12/40'); // ticks suppressed
  });

  it('CI environments degrade the same way', () => {
    const out = buffer();
    const renderer = new AnsiInlineExecutionRenderer({
      write: out.write,
      environment: { term: 'xterm', isTty: true, ci: true },
    });
    renderer.consume(tick);
    expect(out.text).toBe(''); // ticks never reach a CI log
  });

  it('non-TTY (piped output) degrades without escapes', () => {
    const out = buffer();
    const renderer = new AnsiInlineExecutionRenderer({
      write: out.write,
      environment: { term: 'xterm', isTty: false, ci: false },
    });
    renderer.consume(started);
    renderer.consume(failed);
    expect(out.text).not.toContain('\u001b');
    expect(out.text).toContain('[delegation] failed');
  });
});
