import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { parsePtcScript } from '../../../../src/domain/execution/infrastructure/ptc/PtcScriptParser.js';
import { PtcInterpreter } from '../../../../src/domain/execution/infrastructure/ptc/PtcInterpreter.js';
import { bindPtcRuntimePorts } from '../../../../src/domain/execution/infrastructure/ptc/PtcRuntimePorts.js';
import { createPtcRunCommandDescriptor } from '../../../../src/domain/execution/infrastructure/commands/builtin/PtcRunCommandDescriptor.js';
import { SessionEventJournal } from '../../../../src/domain/execution/infrastructure/sessions/SessionEventJournal.js';

function script(steps: unknown[]): string {
  return JSON.stringify({ version: 'ptc.script/v2', steps });
}

describe('PtcInterpreter v2', () => {
  it('keeps the v1 parser version-isolated', () => {
    const result = parsePtcScript(script([{ id: 'a', op: 'tool', tool: 't' }]));

    expect(result.ok).toBe(false);
  });

  it('runs set, tool and data-only conditions in sequence', async () => {
    const calls: Array<{ tool: string; args: Record<string, unknown> }> = [];
    const interpreter = new PtcInterpreter();
    const run = await interpreter.run(
      script([
        { id: 'enabled', op: 'set', name: 'enabled', value: true },
        {
          id: 'first',
          op: 'tool',
          tool: 'probe',
          args: { enabled: { $var: 'enabled' } },
          when: { op: 'eq', left: { $var: 'enabled' }, right: true },
        },
        {
          id: 'skipped',
          op: 'tool',
          tool: 'skipped',
          when: { op: 'ne', left: { $var: 'enabled' }, right: true },
        },
        {
          id: 'second',
          op: 'tool',
          tool: 'echo',
          args: { previous: { $ref: 'first' } },
        },
      ]),
      {
        executor: async (tool, args) => {
          calls.push({ tool, args });
          return tool === 'probe' ? 'probe-result' : JSON.stringify(args);
        },
      },
    );

    expect(run.ok).toBe(true);
    expect(calls.map((call) => call.tool)).toEqual(['probe', 'echo']);
    expect(calls[0]?.args).toEqual({ enabled: true });
    expect(calls[1]?.args).toEqual({ previous: 'probe-result' });
    expect(run.steps.map((step) => step.id)).toEqual(['first', 'second']);
  });

  it('resolves references to set nodes recursively', async () => {
    const calls: Array<Record<string, unknown>> = [];
    const interpreter = new PtcInterpreter();
    const run = await interpreter.run(
      script([
        {
          id: 'payload',
          op: 'set',
          name: 'payload',
          value: { nested: { ok: true } },
        },
        {
          id: 'use',
          op: 'tool',
          tool: 'use',
          args: { payload: { $ref: 'payload' } },
        },
      ]),
      {
        executor: async (_tool, args) => {
          calls.push(args);
          return 'ok';
        },
      },
    );

    expect(run.ok).toBe(true);
    expect(calls).toEqual([{ payload: { nested: { ok: true } } }]);
  });

  it('evaluates contains, in and not without truthiness coercion', async () => {
    const calls: string[] = [];
    const interpreter = new PtcInterpreter();
    const run = await interpreter.run(
      script([
        { id: 'items', op: 'set', name: 'items', value: ['alpha', 'beta'] },
        {
          id: 'contains',
          op: 'tool',
          tool: 'contains',
          when: { op: 'contains', left: { $var: 'items' }, right: 'alpha' },
        },
        {
          id: 'contains-wrong-type',
          op: 'tool',
          tool: 'contains-wrong-type',
          when: { op: 'contains', left: { $var: 'items' }, right: 1 },
        },
        {
          id: 'in',
          op: 'tool',
          tool: 'in',
          when: { op: 'in', left: 'beta', right: { $var: 'items' } },
        },
        {
          id: 'not',
          op: 'tool',
          tool: 'not',
          when: { op: 'not', condition: { op: 'eq', left: 1, right: '1' } },
        },
        {
          id: 'both',
          op: 'tool',
          tool: 'both',
          when: {
            op: 'and',
            conditions: [
              { op: 'eq', left: 1, right: 1 },
              { op: 'or', conditions: [{ op: 'eq', left: false, right: false }] },
            ],
          },
        },
      ]),
      {
        executor: async (tool) => {
          calls.push(tool);
          return 'ok';
        },
      },
    );

    expect(run.ok).toBe(true);
    expect(calls).toEqual(['contains', 'in', 'not', 'both']);
    expect(run.steps).toHaveLength(4);
  });

  it('maps arrays in order through an explicit item binding', async () => {
    const calls: Array<Record<string, unknown>> = [];
    const interpreter = new PtcInterpreter();
    const run = await interpreter.run(
      script([
        { id: 'items', op: 'set', name: 'items', value: ['a', 'b', 'c'] },
        {
          id: 'mapped',
          op: 'map',
          items: { $var: 'items' },
          as: 'item',
          steps: [
            {
              id: 'write',
              op: 'tool',
              tool: 'write',
              args: { value: { $var: 'item' } },
            },
          ],
        },
      ]),
      {
        executor: async (_tool, args) => {
          calls.push(args);
          return 'ok';
        },
      },
    );

    expect(run.ok).toBe(true);
    expect(calls).toEqual([{ value: 'a' }, { value: 'b' }, { value: 'c' }]);
    expect(run.steps).toHaveLength(3);
    expect(run.steps.every((step) => step.id === 'write')).toBe(true);
  });

  it('uses a fresh scope for every map iteration', async () => {
    const calls: Array<Record<string, unknown>> = [];
    const interpreter = new PtcInterpreter();
    const run = await interpreter.run(
      script([
        {
          id: 'mapped',
          op: 'map',
          items: [1, 2],
          as: 'item',
          steps: [
            { id: 'local', op: 'set', name: 'local', value: { $var: 'item' } },
            {
              id: 'use',
              op: 'tool',
              tool: 'use',
              args: { value: { $var: 'local' } },
            },
          ],
        },
      ]),
      {
        executor: async (_tool, args) => {
          calls.push(args);
          return 'ok';
        },
      },
    );

    expect(run.ok).toBe(true);
    expect(calls).toEqual([{ value: 1 }, { value: 2 }]);
  });

  it('does not leak a binding from one map iteration into the next', async () => {
    const calls: Array<Record<string, unknown>> = [];
    const interpreter = new PtcInterpreter();
    const run = await interpreter.run(
      script([
        {
          id: 'mapped',
          op: 'map',
          items: [1, 2],
          as: 'item',
          steps: [
            {
              id: 'selected',
              op: 'set',
              name: 'selected',
              value: { $var: 'item' },
              when: { op: 'eq', left: { $var: 'item' }, right: 1 },
            },
            {
              id: 'use',
              op: 'tool',
              tool: 'use',
              args: { selected: { $var: 'selected' } },
            },
          ],
        },
      ]),
      {
        executor: async (_tool, args) => {
          calls.push(args);
          return 'ok';
        },
      },
    );

    expect(run.ok).toBe(false);
    expect(calls).toEqual([{ selected: 1 }]);
    expect(run.error).toContain("unavailable variable 'selected'");
  });

  it('skips an entire subtree when its condition is false', async () => {
    const calls: string[] = [];
    const interpreter = new PtcInterpreter();
    const run = await interpreter.run(
      script([
        {
          id: 'disabled',
          op: 'repeat',
          count: 3,
          steps: [{ id: 'never', op: 'tool', tool: 'never' }],
          when: { op: 'eq', left: false, right: true },
        },
      ]),
      {
        executor: async (tool) => {
          calls.push(tool);
          return 'ok';
        },
      },
    );

    expect(run.ok).toBe(true);
    expect(calls).toEqual([]);
    expect(run.steps).toEqual([]);
  });

  it('fails fast when a tool attempt fails', async () => {
    const calls: string[] = [];
    const interpreter = new PtcInterpreter();
    const run = await interpreter.run(
      script([
        { id: 'boom', op: 'tool', tool: 'boom' },
        { id: 'never', op: 'tool', tool: 'never' },
      ]),
      {
        executor: async (tool) => {
          calls.push(tool);
          if (tool === 'boom') throw new Error('kaput');
          return 'ok';
        },
      },
    );

    expect(run.ok).toBe(false);
    expect(calls).toEqual(['boom']);
    expect(run.steps).toHaveLength(1);
    expect(run.steps[0]?.error).toContain('kaput');
    expect(run.stoppedAtStepIndex).toBe(0);
  });

  it('blocks tools outside the allowlist before invoking the executor', async () => {
    const calls: string[] = [];
    const interpreter = new PtcInterpreter();
    const run = await interpreter.run(script([{ id: 'blocked', op: 'tool', tool: 'blocked' }]), {
      executor: async (tool) => {
        calls.push(tool);
        return 'ok';
      },
      allowedTools: ['allowed'],
    });

    expect(run.ok).toBe(false);
    expect(calls).toEqual([]);
    expect(run.steps[0]?.error).toContain('not in the allowed tool list');
  });

  it('enforces one global dispatch budget across expanded steps', async () => {
    const calls: string[] = [];
    const interpreter = new PtcInterpreter({}, { maxDispatches: 2 });
    const run = await interpreter.run(
      script([
        {
          id: 'loop',
          op: 'repeat',
          count: 3,
          steps: [{ id: 'call', op: 'tool', tool: 'call' }],
        },
      ]),
      {
        executor: async (tool) => {
          calls.push(tool);
          return 'ok';
        },
      },
    );

    expect(run.ok).toBe(false);
    expect(calls).toHaveLength(2);
    expect(run.steps).toHaveLength(2);
    expect(run.error).toContain('dispatch budget');
  });

  it('rejects an oversized tool result before binding or forwarding it', async () => {
    const interpreter = new PtcInterpreter({}, { maxToolResultBytes: 3 });
    const run = await interpreter.run(
      script([
        { id: 'large', op: 'tool', tool: 'large' },
        { id: 'use', op: 'tool', tool: 'use', args: { value: { $ref: 'large' } } },
      ]),
      { executor: async () => 'four' },
    );

    expect(run.ok).toBe(false);
    expect(run.steps).toHaveLength(1);
    expect(run.steps[0]?.error).toContain('above the 3-byte limit');
  });

  it('enforces one global iteration budget across loops', async () => {
    const calls: string[] = [];
    const interpreter = new PtcInterpreter({}, { maxIterations: 3 });
    const run = await interpreter.run(
      script([
        {
          id: 'first-loop',
          op: 'repeat',
          count: 2,
          steps: [{ id: 'first-call', op: 'tool', tool: 'call' }],
        },
        {
          id: 'second-loop',
          op: 'repeat',
          count: 2,
          steps: [{ id: 'second-call', op: 'tool', tool: 'call' }],
        },
      ]),
      {
        executor: async (tool) => {
          calls.push(tool);
          return 'ok';
        },
      },
    );

    expect(run.ok).toBe(false);
    expect(calls).toHaveLength(3);
    expect(run.error).toContain('iteration budget');
  });

  it('counts map items against the global iteration budget', async () => {
    const calls: string[] = [];
    const interpreter = new PtcInterpreter({}, { maxIterations: 2 });
    const run = await interpreter.run(
      script([
        {
          id: 'mapped',
          op: 'map',
          items: [1, 2, 3],
          as: 'item',
          steps: [{ id: 'call', op: 'tool', tool: 'call' }],
        },
      ]),
      {
        executor: async (tool) => {
          calls.push(tool);
          return 'ok';
        },
      },
    );

    expect(run.ok).toBe(false);
    expect(calls).toHaveLength(2);
    expect(run.error).toContain('iteration budget');
  });

  it('reports a non-array map input as a structural failure', async () => {
    const interpreter = new PtcInterpreter();
    const run = await interpreter.run(
      script([
        { id: 'items', op: 'set', name: 'items', value: 'not-an-array' },
        {
          id: 'mapped',
          op: 'map',
          items: { $var: 'items' },
          as: 'item',
          steps: [{ id: 'never', op: 'tool', tool: 'never' }],
        },
      ]),
      { executor: async () => 'ok' },
    );

    expect(run.ok).toBe(false);
    expect(run.steps).toEqual([]);
    expect(run.error).toContain('array');
  });
});

describe('PtcInterpreter v2 audit', () => {
  let dir: string;
  let eventLog: SessionEventJournal;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-ptc-v2-'));
    eventLog = new SessionEventJournal({ dbPath: path.join(dir, 'events.db') });
  });

  afterEach(() => {
    eventLog.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('does not emit a tool event for a structural failure', async () => {
    const interpreter = new PtcInterpreter();
    const run = await interpreter.run(
      script([
        { id: 'items', op: 'set', name: 'items', value: 'not-an-array' },
        {
          id: 'mapped',
          op: 'map',
          items: { $var: 'items' },
          as: 'item',
          steps: [{ id: 'never', op: 'tool', tool: 'never' }],
        },
      ]),
      {
        executor: async () => 'ok',
        eventLog,
        sessionId: 'ses_ptc_v2_structural',
      },
    );

    expect(run.ok).toBe(false);
    const replay = eventLog.replay('ses_ptc_v2_structural');
    expect(replay.integrity).toBe('missing');
    expect(replay.events).toEqual([]);
  });

  it('records only tool attempts with monotonic attempt indexes', async () => {
    const interpreter = new PtcInterpreter();
    const run = await interpreter.run(
      script([
        { id: 'seed', op: 'set', name: 'seed', value: true },
        {
          id: 'loop',
          op: 'repeat',
          count: 2,
          steps: [{ id: 'call', op: 'tool', tool: 'call' }],
        },
      ]),
      {
        executor: async () => 'ok',
        eventLog,
        sessionId: 'ses_ptc_v2',
      },
    );

    expect(run.ok).toBe(true);
    const replay = eventLog.replay('ses_ptc_v2');
    expect(replay.integrity).toBe('ok');
    expect(replay.events).toHaveLength(2);
    expect(replay.events[0]?.payload).toMatchObject({
      kind: 'ptc.step',
      stepIndex: 0,
      stepId: 'call',
      tool: 'call',
      ok: true,
    });
    expect(replay.events[1]?.payload).toMatchObject({
      kind: 'ptc.step',
      stepIndex: 1,
      stepId: 'call',
    });
  });
});

describe('ptc.run descriptor with v2', () => {
  it('blocks nested PTC in every expanded dispatch', async () => {
    const calls: string[] = [];
    bindPtcRuntimePorts({
      executor: async (tool) => {
        calls.push(tool);
        return 'ok';
      },
    });
    const descriptor = createPtcRunCommandDescriptor();

    const repeated = await descriptor.execute({
      script: script([
        {
          id: 'loop',
          op: 'repeat',
          count: 1,
          steps: [{ id: 'nested', op: 'tool', tool: 'ptc_run' }],
        },
      ]),
    });
    const mapped = await descriptor.execute({
      script: script([
        {
          id: 'map',
          op: 'map',
          items: [1],
          as: 'item',
          steps: [{ id: 'nested', op: 'tool', tool: 'ptc.run' }],
        },
      ]),
    });

    expect(repeated.success).toBe(false);
    expect(repeated.error).toContain('Nested ptc.run');
    expect(mapped.success).toBe(false);
    expect(mapped.error).toContain('Nested ptc.run');
    expect(calls).toEqual([]);
  });
});
