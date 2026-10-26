import { z } from 'zod';
import {
  ToolRuntimeCodeModeEngine,
  createGovernedToolProxy,
  ToolRegistryPort,
  ToolManifestEntry,
  IApprovalLeaseGate,
  GovernedApprovalLeaseGate,
} from '../../../src/domain/execution/infrastructure/ToolRuntimeCodeModeEngine.js';
import { ToolRegistry } from '../../../src/domain/ecosystem/tools/ToolRegistry.js';
import { BaseTool } from '../../../src/domain/ecosystem/tools/BaseTool.js';
import type { ToolDefinition } from '../../../src/domain/providers/domain/ports/ILanguageModelProvider.ts.js';

class MockCalculatorTool extends BaseTool {
  public readonly name = 'calculator';
  public readonly description = 'Adds two numbers';
  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      a: { type: 'number' },
      b: { type: 'number' },
    },
    required: ['a', 'b'],
  };

  public async execute(args: Record<string, unknown>): Promise<string> {
    const a = Number(args.a || 0);
    const b = Number(args.b || 0);
    return JSON.stringify({ sum: a + b });
  }
}

describe('ToolRuntimeCodeModeEngine & Governed Tool Proxy', () => {
  let engine: ToolRuntimeCodeModeEngine;
  let registry: ToolRegistry;

  beforeEach(() => {
    registry = new ToolRegistry();
    registry.register(new MockCalculatorTool());
    engine = new ToolRuntimeCodeModeEngine(registry);
  });

  describe('Legacy and Core Code Mode Execution', () => {
    it('executes isolated JavaScript calculations and captures logs', async () => {
      const script = `
        console.log("Starting calculation");
        const a = 10;
        const b = 25;
        return a * b;
      `;

      const result = await engine.executeScript({ script, toolRegistry: registry });

      expect(result.success).toBe(true);
      expect(result.returnValue).toBe(250);
      expect(result.logs).toContain('Starting calculation');
    });

    it('calls registered tools seamlessly from inside the JS script pipeline via tools.call', async () => {
      const script = `
        const res1 = await tools.call("calculator", { a: 15, b: 25 });
        const res2 = await tools.call("calculator", { a: res1.sum, b: 60 });
        return res2.sum;
      `;

      const result = await engine.executeScript({ script, toolRegistry: registry });

      expect(result.success).toBe(true);
      expect(result.executedToolCallsCount).toBe(2);
      expect(result.returnValue).toBe(100);
    });

    it('calls registered tools via direct dynamic invocation on tools proxy', async () => {
      const script = `
        const res = await tools.calculator({ a: 20, b: 30 });
        return res.sum;
      `;

      const result = await engine.executeScript({ script, toolRegistry: registry });

      expect(result.success).toBe(true);
      expect(result.executedToolCallsCount).toBe(1);
      expect(result.returnValue).toBe(50);
    });

    it('prevents breakout and safely intercepts errors within timeout', async () => {
      const dangerousScript = `
        return process.env;
      `;

      const result = await engine.executeScript({ script: dangerousScript, toolRegistry: registry });
      expect(result.success).toBe(false);
      expect(result.error).toContain('process is not defined');
    });
  });

  describe('createGovernedToolProxy', () => {
    const mathToolSchema = z.object({
      x: z.number(),
      y: z.number(),
    });

    const mockTool: ToolManifestEntry<{ x: number; y: number }, { product: number }> = {
      name: 'multiply',
      description: 'Multiplies two numbers',
      schema: mathToolSchema,
      execute: async (args) => ({ product: args.x * args.y }),
    };

    const mockPort: ToolRegistryPort = {
      getTool: (name: string) => (name === 'multiply' ? (mockTool as unknown as ToolManifestEntry) : undefined),
      listTools: () => [mockTool as unknown as ToolManifestEntry],
    };

    it('executes permitted tool when valid arguments and active lease are present', async () => {
      const leaseGate: IApprovalLeaseGate = {
        assertLeaseValid: jest.fn().mockResolvedValue(undefined),
      };

      const proxy = createGovernedToolProxy(mockPort, new Set(['multiply']), leaseGate);

      const result = await proxy['multiply']({ x: 6, y: 7 });

      expect(result).toEqual({ product: 42 });
      expect(leaseGate.assertLeaseValid).toHaveBeenCalledWith('multiply', { x: 6, y: 7 });
    });

    it('throws error when accessing a tool not included in allowedTools', async () => {
      const leaseGate = new GovernedApprovalLeaseGate();
      const proxy = createGovernedToolProxy(mockPort, new Set(['other_tool']), leaseGate);

      expect(() => proxy['multiply']({ x: 1, y: 2 })).toThrow(
        "Tool 'multiply' is not allowed for this persona",
      );
    });

    it('throws error when tool is in allowedTools but missing from registry', async () => {
      const leaseGate = new GovernedApprovalLeaseGate();
      const proxy = createGovernedToolProxy(mockPort, new Set(['ghost_tool']), leaseGate);

      await expect(proxy['ghost_tool']({})).rejects.toThrow(
        "Tool 'ghost_tool' not found",
      );
    });

    it('validates arguments strictly against Zod schema', async () => {
      const leaseGate = new GovernedApprovalLeaseGate();
      const proxy = createGovernedToolProxy(mockPort, new Set(['multiply']), leaseGate);

      await expect(proxy['multiply']({ x: 'invalid', y: 10 })).rejects.toThrow(z.ZodError);
    });

    it('rejects execution when approval lease gate assertion fails', async () => {
      const leaseGate: IApprovalLeaseGate = {
        assertLeaseValid: jest.fn().mockRejectedValue(new Error('Cryptographic lease expired or invalid')),
      };

      const proxy = createGovernedToolProxy(mockPort, new Set(['multiply']), leaseGate);

      await expect(proxy['multiply']({ x: 3, y: 4 })).rejects.toThrow(
        'Cryptographic lease expired or invalid',
      );
    });
  });

  describe('Governed Execution in executeScript', () => {
    it('enforces persona allowedTools in executeScript', async () => {
      const script = `
        return await tools.call("calculator", { a: 1, b: 2 });
      `;

      // Allow only 'other_tool', calculator should be disallowed
      const result = await engine.executeScript({
        script,
        toolRegistry: registry,
        allowedTools: new Set(['other_tool']),
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain("Tool 'calculator' is not allowed for this persona");
    });

    it('enforces leaseGate validation in executeScript', async () => {
      const leaseGate: IApprovalLeaseGate = {
        assertLeaseValid: jest.fn().mockRejectedValue(new Error('Anti-TOCTOU lease verification failed')),
      };

      const script = `
        return await tools.call("calculator", { a: 5, b: 5 });
      `;

      const result = await engine.executeScript({
        script,
        toolRegistry: registry,
        allowedTools: new Set(['calculator']),
        leaseGate,
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Anti-TOCTOU lease verification failed');
      expect(leaseGate.assertLeaseValid).toHaveBeenCalledWith('calculator', expect.any(Object));
    });
  });
});
