import { z } from 'zod';
import {
  createGovernedToolProxy,
  ToolRegistryPort,
  ToolManifestEntry,
  IApprovalLeaseGate,
  NoopApprovalLeaseGate,
} from '../../../src/domain/execution/infrastructure/ToolRuntimeCodeModeEngine.js';

describe('Unit Test: Governed Tool Proxy (Zero Any & Anti-TOCTOU)', () => {
  const fileSchema = z.object({
    path: z.string().min(1),
    content: z.string().optional(),
  });

  const mockFileTool: ToolManifestEntry<{ path: string; content?: string }, { bytesWritten: number }> = {
    name: 'write_file',
    description: 'Writes content to file',
    schema: fileSchema,
    execute: async (args) => ({ bytesWritten: (args.content ?? '').length }),
  };

  const registry: ToolRegistryPort = {
    getTool: (name: string) => (name === 'write_file' ? (mockFileTool as unknown as ToolManifestEntry) : undefined),
    listTools: () => [mockFileTool as unknown as ToolManifestEntry],
  };

  it('allows execution when tool is present in allowedTools and arguments match Zod schema', async () => {
    const leaseGate = new NoopApprovalLeaseGate();
    const proxy = createGovernedToolProxy(registry, new Set(['write_file']), leaseGate);

    const result = await proxy['write_file']({ path: '/tmp/test.txt', content: 'hello world' });

    expect(result).toEqual({ bytesWritten: 11 });
  });

  it('rejects with descriptive error when tool is not in allowedTools', () => {
    const leaseGate = new NoopApprovalLeaseGate();
    const proxy = createGovernedToolProxy(registry, new Set(['other_tool']), leaseGate);

    expect(() => proxy['write_file']({ path: '/tmp/test.txt' })).toThrow(
      "Tool 'write_file' is not allowed for this persona",
    );
  });

  it('validates schema and rejects invalid arguments with ZodError', async () => {
    const leaseGate = new NoopApprovalLeaseGate();
    const proxy = createGovernedToolProxy(registry, new Set(['write_file']), leaseGate);

    // Empty path violates min(1)
    await expect(proxy['write_file']({ path: '' })).rejects.toThrow(z.ZodError);
    // Invalid type for path
    await expect(proxy['write_file']({ path: 12345 })).rejects.toThrow(z.ZodError);
  });

  it('calls leaseGate.assertLeaseValid before executing the tool', async () => {
    const leaseGate: IApprovalLeaseGate = {
      assertLeaseValid: jest.fn().mockResolvedValue(undefined),
    };

    const proxy = createGovernedToolProxy(registry, new Set(['write_file']), leaseGate);

    await proxy['write_file']({ path: '/workspace/doc.md', content: 'draft' });

    expect(leaseGate.assertLeaseValid).toHaveBeenCalledTimes(1);
    expect(leaseGate.assertLeaseValid).toHaveBeenCalledWith('write_file', {
      path: '/workspace/doc.md',
      content: 'draft',
    });
  });

  it('prevents execution when leaseGate throws an error', async () => {
    const leaseGate: IApprovalLeaseGate = {
      assertLeaseValid: jest.fn().mockRejectedValue(new Error('Lease expired or revoked')),
    };

    const proxy = createGovernedToolProxy(registry, new Set(['write_file']), leaseGate);

    await expect(proxy['write_file']({ path: '/workspace/doc.md' })).rejects.toThrow(
      'Lease expired or revoked',
    );
  });
});
