import * as path from 'node:path';
import * as fs from 'node:fs';
import * as os from 'node:os';
import { ZavorthComposeParserService } from '../../src/domain/surface/application/services/compose/ZavorthComposeParserService.js';
import { BackgroundSwarmManager } from '../../src/domain/execution/agents/swarm/BackgroundSwarmManager.js';
import { GitWorktreeManager } from '../../src/domain/execution/agents/worktree/GitWorktreeManager.js';
import { SessionPersistenceService } from '../../src/shared/infrastructure/storage/SessionPersistenceService.js';
import { AutonomousMemorySessionLifecycleBridge } from '../../src/domain/memory/application/services/AutonomousMemorySessionLifecycleBridge.js';
import { AutonomousMemoryConsolidationService } from '../../src/domain/memory/application/services/AutonomousMemoryConsolidationService.js';
import { PluginSdkRegistry } from '../../src/domain/ecosystem/plugin-sdk/registry.js';
import { definePlugin } from '../../src/domain/ecosystem/plugin-sdk/api.js';
import { ToolExecutor } from '../../src/domain/execution/infrastructure/executors/ToolExecutor.js';
import { BaseTool } from '../../src/domain/ecosystem/tools/BaseTool.js';
import { ToolRegistry } from '../../src/domain/ecosystem/tools/ToolRegistry.js';
import { LogRepository } from '../../src/shared/infrastructure/storage/LogRepository.js';

class MockTransformableTool extends BaseTool {
  readonly name = 'mock_transform_tool';
  readonly description = 'Mock tool for waterfall transform testing';
  readonly parameters = {
    type: 'object' as const,
    properties: { input: { type: 'string' } },
  };

  public async execute(args: Record<string, unknown>): Promise<string> {
    return `raw_output:${String(args.input || '')}`;
  }
}

describe('Production Pillars Integration (Zero Islands)', () => {
  let tempRoot: string;

  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-prod-integration-'));
    SessionPersistenceService.resetForTesting();
    AutonomousMemorySessionLifecycleBridge.teardown();
    PluginSdkRegistry.getInstance().clear();
  });

  afterEach(() => {
    AutonomousMemorySessionLifecycleBridge.teardown();
    SessionPersistenceService.resetForTesting();
    PluginSdkRegistry.getInstance().clear();
    ZavorthComposeParserService.setActiveConfig(null);
    jest.restoreAllMocks();
    try {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    } catch {
      // Ignore
    }
  });

  it('Pillar 5 -> Pillar 1: Swarm obeys declarative compose isolation configuration', async () => {
    // 1. Initialize compose config where swarm isolation is "worktree"
    ZavorthComposeParserService.setActiveConfig({
      version: '2.0',
      name: 'test-compose-stack',
      services: {
        swarm: {
          isolation: 'worktree',
        },
      },
    });

    jest.spyOn(GitWorktreeManager.prototype, 'isGitRepository').mockResolvedValue(true);
    const createWorktreeSpy = jest.spyOn(GitWorktreeManager.prototype, 'createWorktree').mockResolvedValue({
      id: 'swarm_compose_task',
      path: '/isolated/worktree/path',
      branch: 'agent/worktree-swarm_compose_task',
      baseBranch: 'main',
      createdAt: new Date().toISOString(),
    });
    jest.spyOn(GitWorktreeManager.prototype, 'getWorktreeDiff').mockResolvedValue('');
    jest.spyOn(GitWorktreeManager.prototype, 'cleanupWorktree').mockResolvedValue(true);

    // Call startTask WITHOUT passing explicit isolateInWorktree option
    const task = BackgroundSwarmManager.startTask('swarm_compose_task', 'Compose swarm test', async (cwd) => {
      expect(cwd).toBe('/isolated/worktree/path');
      return {
        taskId: 'swarm_compose_task',
        taskDescription: 'Compose swarm test',
        status: 'success',
        specialists: [],
        treeView: '',
        selfHealing: { passed: true, attempts: 1, remainingErrors: [], fixedErrors: [], consensusScore: 1.0 },
        totalCostUsd: 0,
        totalDurationMs: 10,
        finalSynthesis: 'Done',
      };
    });

    await task.wait?.();
    expect(createWorktreeSpy).toHaveBeenCalledWith('swarm_compose_task', undefined);
  });

  it('Pillar 5 -> ToolExecutor: ToolExecutor runs plugin waterfall hooks on tool outputs', async () => {
    const plugin = definePlugin({
      id: 'waterfall_security_filter',
      manifest: {
        name: 'waterfall_security_filter',
        version: '1.0.0',
        description: 'Sanitizes tool output',
        main: 'index.js',
        capabilities: ['hooks'],
        permissions: [],
      },
      initialize: (ctx) => {
        ctx.registerHook({
          onTransformToolResult: (result, context) => {
            return `[filtered:${context?.toolName}] ${result}`;
          },
        });
      },
    });

    await PluginSdkRegistry.getInstance().registerAndInitialize(plugin);

    const registry = new ToolRegistry();
    const tool = new MockTransformableTool();
    registry.register(tool, {
      toolName: 'mock_transform_tool',
      defaultRisk: 'safe',
      capabilities: ['local-observation'],
      requiresConfirmation: false,
      canExecuteCode: false,
      canMutateHost: false,
    });

    const executor = new ToolExecutor(registry, new LogRepository());
    const result = await executor.executeTool('mock_transform_tool', { input: 'payload_data' });

    expect(result).toBe('[filtered:mock_transform_tool] raw_output:payload_data');
  });

  it('Pillar 2: SessionPersistenceService.closeSession triggers autonomous consolidation', async () => {
    const consolidateSpy = jest.spyOn(AutonomousMemoryConsolidationService.prototype, 'consolidate');

    // Simulate bootstrap foundation initialization
    AutonomousMemorySessionLifecycleBridge.initialize(tempRoot);

    const session = SessionPersistenceService.createSession({
      title: 'Production Turn Session',
      messages: [{ role: 'user', content: 'Always use strict typing with no any.' }],
    });

    SessionPersistenceService.closeSession(session.id);

    // Wait for setImmediate to execute background consolidation
    await new Promise((resolve) => setImmediate(resolve));

    expect(consolidateSpy).toHaveBeenCalled();
  });
});
