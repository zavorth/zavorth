import { ZavorthLiveSubagentExecutionService } from '../../../../src/domain/execution/application/ZavorthLiveSubagentExecutionService.js';
import type { ToolDefinition } from '../../../../src/domain/providers/domain/ports/ILanguageModelProvider.ts.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('ZavorthLiveSubagentExecutionService governed tools', () => {
  it('allows read-only workspace tools through Policy Broker and feeds results back to the worker', async () => {
    const llmRuntime = {
      getPreferredProviderName: jest.fn(() => 'gemini'),
      chatDetailed: jest.fn()
        .mockResolvedValueOnce({
          providerName: 'gemini',
          modelName: 'test-model',
          route: route(),
          response: {
            content: '',
            toolCalls: [{
              id: 'tool-1',
              name: 'read_file',
              arguments: { filePath: 'README.md' },
            }],
          },
        })
        .mockResolvedValueOnce({
          providerName: 'gemini',
          modelName: 'test-model',
          route: route(),
          response: {
            content: 'Findings: README was inspected safely.',
            toolCalls: [],
          },
        }),
    };
    const toolRuntime = {
      getToolDefinitions: jest.fn(() => [readFileTool()]),
      executeTool: jest.fn().mockResolvedValue('README content'),
    };
    const service = new ZavorthLiveSubagentExecutionService({
      now: fixedNow,
      llmRuntime: asPartial(llmRuntime),
      toolRuntime,
    });

    const result = await service.executeTeam({
      executionMode: 'live-llm',
      runId: 'run-1',
      sessionId: 'session-1',
      task: 'use subagentes e leia o arquivo README.md do projeto',
      mode: 'oneshot',
      channel: 'cli',
      actorId: 'user-1',
      profiles: [profile('planner')],
      maxWorkers: 1,
      maxOutputChars: 8000,
      maxToolCalls: 2,
    });

    expect(toolRuntime.executeTool).toHaveBeenCalledWith('read_file', { filePath: 'README.md' });
    expect(llmRuntime.chatDetailed).toHaveBeenCalledTimes(2);
    expect(result.workerResults[0]?.metadata.toolCallsApproved).toBe(1);
    expect(result.workerResults[0]?.metadata.toolCallsExecuted).toBe(1);
    expect(result.workerResults[0]?.receiptId).toEqual(expect.stringContaining('spb_'));
    expect(result.output).toContain('Tool policy: requested=1, approved=1, executed=1, denied=0.');
  });

  it('denies mutating tools even when a provider asks for them', async () => {
    const llmRuntime = {
      getPreferredProviderName: jest.fn(() => 'gemini'),
      chatDetailed: jest.fn()
        .mockResolvedValueOnce({
          providerName: 'gemini',
          modelName: 'test-model',
          route: route(),
          response: {
            content: '',
            toolCalls: [{
              id: 'tool-1',
              name: 'create_file',
              arguments: { filepath: 'owned.txt', content: 'nope' },
            }],
          },
        })
        .mockResolvedValueOnce({
          providerName: 'gemini',
          modelName: 'test-model',
          route: route(),
          response: {
            content: 'Findings: mutation was denied.',
            toolCalls: [],
          },
        }),
    };
    const toolRuntime = {
      getToolDefinitions: jest.fn(() => [readFileTool(), createFileTool()]),
      executeTool: jest.fn(),
    };
    const service = new ZavorthLiveSubagentExecutionService({
      now: fixedNow,
      llmRuntime: asPartial(llmRuntime),
      toolRuntime,
    });

    const result = await service.executeTeam({
      executionMode: 'live-llm',
      runId: 'run-1',
      sessionId: 'session-1',
      task: 'use subagentes e analise arquivos do projeto',
      mode: 'oneshot',
      channel: 'cli',
      actorId: 'user-1',
      profiles: [profile('planner')],
      maxWorkers: 1,
      maxOutputChars: 8000,
      maxToolCalls: 2,
    });

    expect(toolRuntime.executeTool).not.toHaveBeenCalled();
    expect(result.workerResults[0]?.metadata.toolCallsDenied).toBe(1);
    expect(result.output).toContain('Tool policy: requested=1, approved=0, executed=0, denied=1.');
  });

  it('allows public web_search but blocks sensitive network targets', async () => {
    const llmRuntime = {
      getPreferredProviderName: jest.fn(() => 'gemini'),
      chatDetailed: jest.fn()
        .mockResolvedValueOnce({
          providerName: 'gemini',
          modelName: 'test-model',
          route: route(),
          response: {
            content: '',
            toolCalls: [
              { id: 'tool-public', name: 'web_search', arguments: { query: 'latest AI safety news' } },
              { id: 'tool-sensitive', name: 'web_search', arguments: { query: 'http://169.254.169.254/latest/meta-data' } },
            ],
          },
        })
        .mockResolvedValueOnce({
          providerName: 'gemini',
          modelName: 'test-model',
          route: route(),
          response: {
            content: 'Findings: public research was allowed and sensitive target was denied.',
            toolCalls: [],
          },
        }),
    };
    const toolRuntime = {
      getToolDefinitions: jest.fn(() => [webSearchTool()]),
      executeTool: jest.fn().mockResolvedValue('public search results'),
    };
    const service = new ZavorthLiveSubagentExecutionService({
      now: fixedNow,
      llmRuntime: asPartial(llmRuntime),
      toolRuntime,
    });

    const result = await service.executeTeam({
      executionMode: 'live-llm',
      runId: 'run-1',
      sessionId: 'session-1',
      task: 'use subagentes e pesquise fontes publicas sobre seguranca de IA',
      mode: 'oneshot',
      channel: 'cli',
      actorId: 'user-1',
      profiles: [profile('researcher')],
      maxWorkers: 1,
      maxOutputChars: 8000,
      maxToolCalls: 4,
    });

    expect(toolRuntime.executeTool).toHaveBeenCalledTimes(1);
    expect(toolRuntime.executeTool).toHaveBeenCalledWith('web_search', { query: 'latest AI safety news' });
    expect(result.workerResults[0]?.metadata.toolCallsApproved).toBe(1);
    expect(result.workerResults[0]?.metadata.toolCallsDenied).toBe(1);
    expect(result.output).toContain('Tool policy: requested=2, approved=1, executed=1, denied=1.');
  });

  it('exposes safe workspace read tools even when the task does not contain file keywords', async () => {
    const llmRuntime = {
      getPreferredProviderName: jest.fn(() => 'gemini'),
      chatDetailed: jest.fn()
        .mockResolvedValueOnce({
          providerName: 'gemini',
          modelName: 'test-model',
          route: route(),
          response: {
            content: '',
            toolCalls: [{
              id: 'tool-1',
              name: 'read_file',
              arguments: { filePath: 'src/perf.ts' },
            }],
          },
        })
        .mockResolvedValueOnce({
          providerName: 'gemini',
          modelName: 'test-model',
          route: route(),
          response: {
            content: 'Findings: performance bottleneck inspected.',
            toolCalls: [],
          },
        }),
    };
    const toolRuntime = {
      getToolDefinitions: jest.fn(() => [readFileTool(), dateTimeTool()]),
      executeTool: jest.fn().mockResolvedValue('perf source'),
    };
    const service = new ZavorthLiveSubagentExecutionService({
      now: fixedNow,
      llmRuntime: asPartial(llmRuntime),
      toolRuntime,
    });

    const result = await service.executeTeam({
      executionMode: 'live-llm',
      runId: 'run-1',
      sessionId: 'session-1',
      task: 'Encontre gargalos de performance',
      mode: 'oneshot',
      channel: 'cli',
      actorId: 'user-1',
      profiles: [profile('planner')],
      maxWorkers: 1,
      maxOutputChars: 8000,
      maxToolCalls: 2,
    });

    expect(llmRuntime.chatDetailed.mock.calls[0][1].map((tool: ToolDefinition) => tool.name)).toEqual([
      'read_file',
      'get_datetime',
    ]);
    expect(toolRuntime.executeTool).toHaveBeenCalledWith('read_file', { filePath: 'src/perf.ts' });
    expect(result.workerResults[0]?.metadata.toolCallsExecuted).toBe(1);
  });

  it('swaps the dry veto for a delegation card when a nested subagent requests a mutating capability', async () => {
    const llmRuntime = {
      getPreferredProviderName: jest.fn(() => 'gemini'),
      chatDetailed: jest.fn()
        .mockResolvedValueOnce({
          providerName: 'gemini',
          modelName: 'test-model',
          route: route(),
          response: {
            content: '',
            toolCalls: [{
              id: 'tool-write',
              name: 'create_file',
              arguments: { filepath: 'owned.txt', content: 'nope' },
            }],
          },
        })
        .mockResolvedValueOnce({
          providerName: 'gemini',
          modelName: 'test-model',
          route: route(),
          response: {
            content: 'Findings: mutation denied pending delegation card.',
            toolCalls: [],
          },
        }),
    };
    const toolRuntime = {
      getToolDefinitions: jest.fn(() => [readFileTool(), createFileTool()]),
      executeTool: jest.fn(),
    };
    const service = new ZavorthLiveSubagentExecutionService({
      now: fixedNow,
      llmRuntime: asPartial(llmRuntime),
      toolRuntime,
    });

    const result = await service.executeTeam({
      executionMode: 'live-llm',
      runId: 'subagent-run:child',
      parentRunId: 'subagent-run:parent',
      sessionId: 'session-lineage',
      task: 'nested run attempts a write',
      mode: 'oneshot',
      channel: 'cli',
      actorId: 'user-1',
      profiles: [profile('coder')],
      maxWorkers: 1,
      maxOutputChars: 8000,
      maxToolCalls: 2,
    });

    expect(toolRuntime.executeTool).not.toHaveBeenCalled();
    expect(result.workerResults[0]?.metadata.toolCallsDenied).toBe(1);
    const secondRoundMessages = llmRuntime.chatDetailed.mock.calls[1][0];
    const toolFeedback = JSON.stringify(secondRoundMessages[secondRoundMessages.length - 1]);
    expect(toolFeedback).toContain('Denied by delegation lineage');
    expect(toolFeedback).toContain('Delegation card');
  });
});

function fixedNow(): Date {
  return new Date('2026-05-10T15:00:00.000Z');
}

function route() {
  return {
    source: 'LlmRuntimeService',
    requestedProviderName: 'gemini',
    primaryProviderName: 'gemini',
    providerName: 'gemini',
    modelName: 'test-model',
    fallbackAllowed: true,
    fallbackUsed: false,
    providerChain: ['gemini'],
    attempts: [{
      providerName: 'gemini',
      modelName: 'test-model',
      status: 'succeeded',
      fallback: false,
      durationMs: 1,
    }],
    request: {
      messageCount: 2,
      toolCount: 1,
      inputChars: 100,
    },
  };
}

function profile(id: unknown) {
  return {
    id,
    label: 'Planner',
    objective: 'Plan safely.',
    permissions: [],
    tags: [],
    prompt: 'Plan.',
  };
}

function readFileTool(): ToolDefinition {
  return {
    name: 'read_file',
    description: 'Read file',
    parameters: {
      type: 'object',
      properties: {
        filePath: {
          type: 'string',
          description: 'File path',
        },
      },
      required: ['filePath'],
    },
  };
}

function createFileTool(): ToolDefinition {
  return {
    name: 'create_file',
    description: 'Create file',
    parameters: {
      type: 'object',
      properties: {
        filepath: {
          type: 'string',
          description: 'File path',
        },
        content: {
          type: 'string',
          description: 'Content',
        },
      },
      required: ['filepath', 'content'],
    },
  };
}

function webSearchTool(): ToolDefinition {
  return {
    name: 'web_search',
    description: 'Search public web',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Search query',
        },
      },
      required: ['query'],
    },
  };
}

function dateTimeTool(): ToolDefinition {
  return {
    name: 'get_datetime',
    description: 'Get current datetime',
    parameters: {
      type: 'object',
      properties: {},
      required: [],
    },
  };
}


  it('routes each live worker through the central LLM runtime with its own per-profile model', async () => {
    const llmRuntime = {
      getPreferredProviderName: jest.fn(() => 'gemini'),
      chatDetailed: jest.fn().mockImplementation(() => Promise.resolve({
        providerName: 'gemini',
        modelName: 'test-model',
        route: route(),
        response: { content: 'Worker answer.', toolCalls: [] },
      })),
    };
    const service = new ZavorthLiveSubagentExecutionService({
      now: fixedNow,
      llmRuntime: asPartial(llmRuntime),
    });

    const result = await service.executeTeam({
      executionMode: 'live-llm',
      runId: 'run-models',
      sessionId: 'session-models',
      task: 'review the auth change',
      mode: 'oneshot',
      channel: 'governed-review',
      actorId: 'operator',
      profiles: [profile('qa'), profile('auditor')],
      providerName: 'run-provider',
      modelName: 'run-model',
      workerModels: [
        { profileId: 'qa', providerName: 'openrouter', modelName: 'kimi-k3' },
      ],
      maxWorkers: 2,
      maxOutputChars: 8000,
      maxToolCalls: 2,
    });

    const qaCall = llmRuntime.chatDetailed.mock.calls[0]?.[2];
    const auditorCall = llmRuntime.chatDetailed.mock.calls[1]?.[2];
    expect(qaCall).toMatchObject({ providerName: 'openrouter', modelName: 'kimi-k3' });
    expect(auditorCall).toMatchObject({ providerName: 'run-provider', modelName: 'run-model' });
    expect(result.workerResults).toHaveLength(2);
  });


  it('spawns one worker per declared dynamic role with its own prompt and model', async () => {
    const llmRuntime = {
      getPreferredProviderName: jest.fn(() => 'gemini'),
      chatDetailed: jest.fn().mockImplementation((messages: unknown[]) => {
        const system = String((messages as Array<{ content: string }>)[0]?.content || '');
        return Promise.resolve({
          providerName: 'gemini',
          modelName: 'test-model',
          route: route(),
          response: { content: `answer for: ${system.includes('Objetivo:') ? system.split('Objetivo:')[1]?.split('.')[0] : 'unknown'}`, toolCalls: [] },
        });
      }),
    };
    const service = new ZavorthLiveSubagentExecutionService({
      now: fixedNow,
      llmRuntime: asPartial(llmRuntime),
    });

    const result = await service.executeTeam({
      executionMode: 'live-llm',
      runId: 'run-roster',
      sessionId: 'session-roster',
      task: 'review the auth change',
      mode: 'oneshot',
      channel: 'governed-review',
      actorId: 'operator',
      profiles: [profile('qa'), profile('auditor')],
      dynamicRoles: [
        { id: 'council-correctness', label: 'Correctness Reviewer', objective: 'Hunt logic errors in the change.', profileId: 'qa' },
        { id: 'council-security', label: 'Security Reviewer', objective: 'Hunt injection and exposure risks.', profileId: 'auditor' },
      ],
      workerModels: [
        { profileId: 'council-correctness', providerName: 'openrouter', modelName: 'kimi-k3' },
        { profileId: 'council-security', providerName: 'alpha', modelName: 'alpha-reasoner' },
      ],
      maxWorkers: 2,
      maxOutputChars: 8000,
      maxToolCalls: 2,
    });

    expect(result.workerResults).toHaveLength(2);
    expect(result.workerResults.map((worker) => worker.roleId).sort())
      .toEqual(['council-correctness', 'council-security']);
    const calls = llmRuntime.chatDetailed.mock.calls;
    expect(calls[0]?.[2]).toMatchObject({ providerName: 'openrouter', modelName: 'kimi-k3' });
    expect(calls[1]?.[2]).toMatchObject({ providerName: 'alpha', modelName: 'alpha-reasoner' });
    const firstSystem = String((calls[0]?.[0] as Array<{ content: string }>)[0]?.content || '');
    const secondSystem = String((calls[1]?.[0] as Array<{ content: string }>)[0]?.content || '');
    expect(firstSystem).toContain('Correctness Reviewer');
    expect(firstSystem).toContain('Hunt logic errors');
    expect(secondSystem).toContain('Security Reviewer');
    expect(secondSystem).toContain('Hunt injection and exposure');
  });
