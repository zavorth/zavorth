import { describe, expect, it } from '@jest/globals';
import { LogRepository } from '../../src/shared/infrastructure/storage/LogRepository.js';
import { createBootstrapToolRuntime } from '../../src/bootstrap/bootstrapToolRuntime.js';
import { ToolExposurePolicy } from '../../src/domain/execution/infrastructure/agent/ToolExposurePolicy.js';
import { initializeBuiltinCommands } from '../../src/domain/execution/infrastructure/commands/index.js';

describe('ToolSearch Real Runtime Loop Integration (No Mocks)', () => {
  const previousPluginOsRuntime = process.env.ZAVORTH_PLUGIN_OS_RUNTIME;

  beforeAll(() => {
    // This suite exercises tool registry/execution only; keep the background
    // plugin-OS bootstrap from outliving the test environment.
    process.env.ZAVORTH_PLUGIN_OS_RUNTIME = '0';
  });

  afterAll(() => {
    if (previousPluginOsRuntime === undefined) delete process.env.ZAVORTH_PLUGIN_OS_RUNTIME;
    else process.env.ZAVORTH_PLUGIN_OS_RUNTIME = previousPluginOsRuntime;
  });

  it('boots the official ToolRuntime and verifies tool_search is registered in the live registry and Ring Zero safe profile', () => {
    initializeBuiltinCommands();
    const logRepo = new LogRepository();
    const runtime = createBootstrapToolRuntime(logRepo);

    // 1. Live ToolRegistry contains tool_search
    const toolSearchTool = runtime.toolRegistry.getTool('tool_search');
    expect(toolSearchTool).toBeDefined();
    const toolDef = toolSearchTool?.getDefinition();
    expect(toolDef).toBeDefined();
    expect(toolDef?.name).toBe('tool_search');
    expect(toolDef?.parameters.properties).toHaveProperty('query');

    // 2. Ring Zero / Policy exposure verification: tool_search is classified as safe by default
    const exposurePolicy = new ToolExposurePolicy();
    const profile = exposurePolicy.buildProfile({
      requestedTools: ['tool_search'],
    });
    const exposedTool = profile.tools.find((t) => t.id === 'tool_search');
    expect(exposedTool).toBeDefined();
    expect(exposedTool?.risk).toBe('safe');
    expect(exposedTool?.requiresApproval).toBe(false);

    runtime.dispose();
  });

  it('executes live tool_search via ToolRuntimeService for natural language: "Crie uma landing page de alta conversão para SaaS"', async () => {
    initializeBuiltinCommands();
    const logRepo = new LogRepository();
    const runtime = createBootstrapToolRuntime(logRepo);

    const result = await runtime.toolRuntime.executeTool('tool_search', {
      query: 'Crie uma landing page de alta conversão para SaaS',
      limit: 3,
    });

    console.log('[REAL RUNTIME EVIDENCE 1 - SAAS DESIGN QUERY RESULT]:\n', result);

    expect(typeof result).toBe('string');
    expect(result).toContain('zavorth_design_generate');
    expect(result).toContain('Zavorth Studio');
    expect(result).toContain('Score:');

    runtime.dispose();
  });

  it('executes live tool_search via ToolRuntimeService for informal infra prompt: "Dá uma olhada nos containers que estão rodando e nos logs"', async () => {
    initializeBuiltinCommands();
    const logRepo = new LogRepository();
    const runtime = createBootstrapToolRuntime(logRepo);

    const result = await runtime.toolRuntime.executeTool('tool_search', {
      query: 'Dá uma olhada nos containers que estão rodando e nos logs',
      limit: 3,
    });

    console.log('[REAL RUNTIME EVIDENCE 2 - DOCKER INFRA QUERY RESULT]:\n', result);

    expect(typeof result).toBe('string');
    const hasDockerOrContainer = result.toLowerCase().includes('docker') || result.toLowerCase().includes('container');
    expect(hasDockerOrContainer).toBe(true);

    runtime.dispose();
  });
});
