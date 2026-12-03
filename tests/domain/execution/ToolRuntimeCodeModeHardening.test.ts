import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';

import {
  CodeModeRepeatLoopDetector,
  ToolRuntimeCodeModeEngine,
  computeCanonicalToolCallHash,
  type ToolRegistryPort,
} from '../../../src/domain/execution/infrastructure/ToolRuntimeCodeModeEngine.js';

describe('ToolRuntimeCodeModeEngine hardening pipeline', () => {
  it('computes identical canonical hashes regardless of key ordering and enforces [3, 5, 8] repeat thresholds', async () => {
    expect(computeCanonicalToolCallHash('calc', { a: 1, b: { y: 2, x: 1 } })).toBe(
      computeCanonicalToolCallHash('calc', { b: { x: 1, y: 2 }, a: 1 }),
    );

    let executions = 0;
    const port: ToolRegistryPort = {
      getTool: (name) =>
        name === 'ping'
          ? {
              name: 'ping',
              description: 'Deterministic ping',
              schema: z.object({ a: z.number(), b: z.number() }),
              execute: async (args) => {
                executions += 1;
                return { ok: true, sum: (args as { a: number; b: number }).a + (args as { b: number }).b };
              },
            }
          : undefined,
      listTools: () => [],
    };

    const verdicts: Array<{ count: number; action: string; thresholdHit: number | null }> = [];
    const escalations: number[] = [];
    const engine = new ToolRuntimeCodeModeEngine(port);

    const result = await engine.executeScript({
      allowedTools: ['ping'],
      toolRegistry: port,
      onRepeatVerdict: (verdict) => {
        verdicts.push({
          count: verdict.count,
          action: verdict.action,
          thresholdHit: verdict.thresholdHit,
        });
      },
      onEscalate: (verdict) => {
        escalations.push(verdict.count);
        return { allowed: true };
      },
      script: `
        for (let i = 0; i < 8; i += 1) {
          const args = i % 2 === 0 ? { a: 1, b: 2 } : { b: 2, a: 1 };
          if (i % 2 === 0) {
            await tools.call('ping', args);
          } else {
            await tools.ping(args);
          }
        }
      `,
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain('hard block at 8');
    expect(executions).toBe(7);
    expect(result.executedToolCallsCount).toBe(7);
    expect(verdicts.find((v) => v.count === 3)).toEqual({
      count: 3,
      action: 'warn',
      thresholdHit: 3,
    });
    expect(verdicts.find((v) => v.count === 5)).toEqual({
      count: 5,
      action: 'escalate',
      thresholdHit: 5,
    });
    expect(verdicts.find((v) => v.count === 8)).toEqual({
      count: 8,
      action: 'block',
      thresholdHit: 8,
    });
    expect(escalations).toEqual([5, 6, 7]);
    expect(new CodeModeRepeatLoopDetector().getCount('ping', { a: 1, b: 2 })).toBe(0);
  });

  it('rejects prototype hazard arguments and custom securityGuard denials cleanly', async () => {
    const port: ToolRegistryPort = {
      getTool: (name) =>
        name === 'echo'
          ? {
              name: 'echo',
              description: 'Echo args',
              schema: z.record(z.string(), z.unknown()),
              execute: async (args) => args,
            }
          : undefined,
    };

    const engine = new ToolRuntimeCodeModeEngine(port);

    const hazardResult = await engine.executeScript({
      allowedTools: ['echo'],
      toolRegistry: port,
      script: `
        const payload = JSON.parse('{"__proto__": {"polluted": true}}');
        return await tools.echo(payload);
      `,
    });
    expect(hazardResult.success).toBe(false);
    expect(hazardResult.error).toContain('prototype hazard key rejected');

    const guardedResult = await engine.executeScript({
      allowedTools: ['echo'],
      toolRegistry: port,
      securityGuard: {
        evaluateToolCall: ({ args }) =>
          args.secretAction === 'forbidden'
            ? { allowed: false, reason: 'policy explicitly denied secretAction' }
            : { allowed: true },
      },
      script: `return await tools.call('echo', { secretAction: 'forbidden' });`,
    });
    expect(guardedResult.success).toBe(false);
    expect(guardedResult.error).toContain('policy explicitly denied secretAction');
  });

  it('spills oversized tool output to disk and returns a bounded preview with spillPath', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'zavorth-spill-test-'));
    try {
      const largePayload = Array.from({ length: 60 }, (_, idx) => `line-${idx}:${'x'.repeat(50)}`).join('\n');
      const port: ToolRegistryPort = {
        getTool: () => ({
          name: 'big_reader',
          description: 'Returns oversized string',
          schema: z.object({}),
          execute: async () => largePayload,
        }),
      };

      const engine = new ToolRuntimeCodeModeEngine(port);
      const spillDir = path.join(tempDir, 'spills');
      await fs.mkdir(spillDir, { recursive: true });

      const result = await engine.executeScript({
        allowedTools: ['big_reader'],
        toolRegistry: port,
        maxOutputBytes: 512,
        maxOutputLines: 20,
        spillStore: {
          writeSpill: async ({ toolName, payloadText }) => {
            const target = path.join(spillDir, `${toolName}.log`);
            await fs.writeFile(target, payloadText, 'utf8');
            return target;
          },
        },
        script: `return await tools.call('big_reader', {});`,
      });

      expect(result.success).toBe(true);
      expect(typeof result.returnValue).toBe('string');
      expect(String(result.returnValue)).toContain('full output spilled to:');
      expect(result.spilledOutputs).toHaveLength(1);
      const spillPath = result.spilledOutputs?.[0]?.spillPath;
      expect(spillPath).toBeTruthy();
      const spilledContent = await fs.readFile(spillPath!, 'utf8');
      expect(spilledContent).toBe(largePayload);
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });

  it('neutralizes WeakRef/FinalizationRegistry and provides deterministic Math.random and Date when configured', async () => {
    const engine = new ToolRuntimeCodeModeEngine();
    const runA = await engine.executeScript({
      deterministic: { seed: 1337, fixedNowMs: 1_760_000_000_000 },
      script: `
        return {
          hasWeakRef: typeof WeakRef !== 'undefined',
          hasFinalizationRegistry: typeof FinalizationRegistry !== 'undefined',
          rand1: Math.random(),
          rand2: Math.random(),
          now: Date.now(),
          iso: new Date().toISOString(),
        };
      `,
    });
    const runB = await engine.executeScript({
      deterministic: { seed: 1337, fixedNowMs: 1_760_000_000_000 },
      script: `
        return {
          hasWeakRef: typeof WeakRef !== 'undefined',
          hasFinalizationRegistry: typeof FinalizationRegistry !== 'undefined',
          rand1: Math.random(),
          rand2: Math.random(),
          now: Date.now(),
          iso: new Date().toISOString(),
        };
      `,
    });

    expect(runA.success).toBe(true);
    expect(runA.returnValue).toEqual(runB.returnValue);
    expect(runA.returnValue).toEqual(
      expect.objectContaining({
        hasWeakRef: false,
        hasFinalizationRegistry: false,
        now: 1_760_000_000_000,
      }),
    );
  });
});
