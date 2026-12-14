import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AgentRunLlmRuntimeExecutor } from '../../../src/domain/execution/infrastructure/agent/flows/AgentRunLlmRuntimeExecutor.js';
import type {
  UniversalAgentRequest,
  UniversalAgentRun,
} from '../../../src/domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';
import type { ToolDefinition } from '../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';
import type { LlmRuntimeRouteReceipt } from '../../../src/domain/providers/infrastructure/llm/runtime-service/LlmRuntimeContracts.js';

type AnyAsPartial = { <T>(input: unknown): T };
const asPartial = ((input: unknown) => input) as AnyAsPartial;

function route(): LlmRuntimeRouteReceipt {
  return {
    source: 'LlmRuntimeService',
    requestedProviderName: 'gemini',
    primaryProviderName: 'gemini',
    providerName: 'gemini',
    modelName: 'test-model',
    fallbackAllowed: true,
    fallbackUsed: false,
    providerChain: ['gemini'],
    attempts: [],
    request: { messageCount: 2, toolCount: 1, inputChars: 100 },
  };
}

function writeFileTool(): ToolDefinition {
  return {
    name: 'write_file',
    description: 'Write file',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'File path' },
        content: { type: 'string', description: 'File content' },
      },
      required: ['path', 'content'],
    },
  };
}

/**
 * Real-functioning proof for Phase 5 item 2: an operator-approved write goes
 * through the real executor + native loop, lands on a real temp workspace,
 * the real EmbeddedLspManager diagnoses it, and the diagnostics ride back
 * into the next model call.
 */
describe('LSP post-write diagnostics (real executor + real LSP)', () => {
  let workspaceDir = '';

  beforeEach(() => {
    workspaceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-lsp-e2e-'));
  });

  afterEach(() => {
    fs.rmSync(workspaceDir, { recursive: true, force: true });
  });

  function buildRun(relativePath: string): UniversalAgentRun {
    return {
      id: 'run-lsp',
      traceId: 'trace-lsp',
      requestId: 'request-lsp',
      sessionId: 'session-lsp',
      userId: 'user-1',
      channel: 'cli',
      title: `write ${relativePath}`,
      input: `write ${relativePath}`,
      status: 'running',
      createdAt: '2026-05-31T00:00:00.000Z',
      updatedAt: '2026-05-31T00:00:00.000Z',
      summary: '',
      events: [],
      workspace: workspaceDir,
      toolExposure: {
        mode: 'safe',
        summary: 'Write tool exposed.',
        tools: [{ id: 'write_file', label: 'Write file', risk: 'safe', requiresApproval: false }],
      },
      replyPorts: [],
      modelProfile: { providerLabel: 'gemini', modelLabel: 'test-model', routingPolicy: 'direct' },
      approvals: [],
      artifacts: [],
      memorySignals: [],
      metadata: { capabilityNegotiationApproved: true },
    } as unknown as UniversalAgentRun;
  }

  function request(text: string): UniversalAgentRequest {
    return {
      userId: 'user-1',
      channel: 'cli',
      text,
      requestedTools: [],
      workspace: workspaceDir,
    } as UniversalAgentRequest;
  }

  function buildExecutor(source: string, relativePath: string) {
    const llmRuntime = {
      chatDetailed: jest
        .fn()
        .mockResolvedValueOnce({
          providerName: 'gemini',
          modelName: 'test-model',
          route: route(),
          response: {
            content: '',
            toolCalls: [{ id: 'call-write', name: 'write_file', arguments: { path: relativePath, content: source } }],
            finishReason: 'tool_calls',
          },
        })
        .mockResolvedValueOnce({
          providerName: 'gemini',
          modelName: 'test-model',
          route: route(),
          response: { content: 'Done.', toolCalls: [], finishReason: 'stop' },
        }),
      getPreferredProviderName: jest.fn(() => 'gemini'),
    };
    const executeTool = jest.fn(async (_name: string, args: Record<string, unknown>) => {
      const target = path.join(workspaceDir, String(args.path || relativePath));
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, String(args.content ?? source), 'utf8');
      return JSON.stringify({ success: true, path: target });
    });
    const executor = new AgentRunLlmRuntimeExecutor({
      llmRuntime: asPartial(llmRuntime),
      toolRuntime: asPartial({
        getToolDefinitions: jest.fn(() => [writeFileTool()]),
        executeTool,
        hasTool: jest.fn((name: string) => name === 'write_file'),
        isAvailable: jest.fn(() => true),
      }),
      mutationPlaneService: asPartial({ createPlan: jest.fn(() => ({ id: 'unused-plan' })) }),
    });
    return { executor, llmRuntime, executeTool };
  }

  it('appends real syntax diagnostics to the tool result the model sees next', async () => {
    const brokenSource = 'export const value: number = ;\nexport const label = "ok";\n';
    const { executor, llmRuntime } = buildExecutor(brokenSource, 'src/broken.ts');

    const result = await executor.executeIfAvailable(buildRun('src/broken.ts'), request('write src/broken.ts'));

    expect(result?.status).toBe('completed');
    expect(fs.existsSync(path.join(workspaceDir, 'src/broken.ts'))).toBe(true);
    const followUp = (llmRuntime.chatDetailed as jest.Mock).mock.calls[1][0] as Array<{ role: string; content: string }>;
    const toolMessage = followUp.find((message) => message.role === 'tool');
    expect(toolMessage?.content).toContain('LSP diagnostics');
    expect(toolMessage?.content).toMatch(/broken\.ts:\d+/);
    expect(toolMessage?.content).toMatch(/error/i);
  }, 60_000);

  it('reports a clean bill for a valid file', async () => {
    const validSource = 'export const value: number = 41 + 1;\nexport const label: string = "ok";\n';
    const { executor, llmRuntime } = buildExecutor(validSource, 'src/valid.ts');

    await executor.executeIfAvailable(buildRun('src/valid.ts'), request('write src/valid.ts'));

    const followUp = (llmRuntime.chatDetailed as jest.Mock).mock.calls[1][0] as Array<{ role: string; content: string }>;
    const toolMessage = followUp.find((message) => message.role === 'tool');
    expect(toolMessage?.content).toContain('no errors');
  }, 60_000);
});
