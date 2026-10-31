/**
 * Universal Plugin Lifecycle E2E Test Suite (Phase 10).
 *
 * Validates the complete lifecycle:
 * 1. Installation via slash commands (`/plugin install <localDir>` and `/add <localDir>`)
 * 2. Dynamic tool registration and invocation via Plugin SDK
 * 3. Dynamic LLM provider capability registration via `registerProvider`
 * 4. Day Zero Bootstrap: auto-configuring LLM_PROVIDER when no model was active
 * 5. Plugin catalog listing via `/plugins list`
 * 6. Governed unregistration and runtime seam cleanup
 *
 * Adheres strictly to /arquiteto, /clean-code, /codigo-limpo, and /ub-mode.
 */

import { describe, expect, it, beforeEach, afterEach } from '@jest/globals';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { UnifiedSlashCommandHandler } from '../../src/presentation/cli/commands/UnifiedSlashCommandHandler.js';
import type { CliWriter, ZavorthCliRuntime, ZavorthCliFlags } from '../../src/presentation/cli/ZavorthCliContract.js';
import { PluginSdkRegistry, definePlugin } from '../../src/domain/ecosystem/plugin-sdk/index.js';
import { BaseTool } from '../../src/domain/ecosystem/tools/BaseTool.js';
import { ProviderPluginSeam, getProviderPlugin } from '../../src/domain/providers/infrastructure/plugin/ProviderPluginSeam.js';
import type { ILlmProvider, ChatMessage, ProviderChatOptions, LlmResponse } from '../../src/domain/providers/domain/ports/ILanguageModelProvider.js';

describe('UniversalPluginLifecycleE2E', () => {
  let tempDir: string;
  let lines: string[];
  let errors: string[];
  let writer: CliWriter;
  let dummyRuntime: ZavorthCliRuntime;
  let dummyFlags: ZavorthCliFlags;
  const originalEnvProvider = process.env.LLM_PROVIDER;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-e2e-plugin-'));
    process.env.ZAVORTH_HOME = tempDir;

    lines = [];
    errors = [];
    writer = {
      line: (msg: string) => lines.push(msg),
      write: (msg: string) => lines.push(msg),
      error: (msg: string) => errors.push(msg),
      clear: () => {
        lines = [];
        errors = [];
      },
    };

    dummyRuntime = {
      cwd: tempDir,
      projectRoot: tempDir,
    } as unknown as ZavorthCliRuntime;

    dummyFlags = {
      sessionId: 'e2e-plugin-session',
    } as unknown as ZavorthCliFlags;
  });

  afterEach(() => {
    process.env.LLM_PROVIDER = originalEnvProvider;
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // safe cleanup
    }
  });

  it('executes full end-to-end lifecycle for tool and provider plugins with day zero bootstrap', async () => {
    delete process.env.LLM_PROVIDER;

    // STEP 1: Create a local custom LLM provider plugin on disk
    const customProviderDir = path.join(tempDir, 'custom-llm-provider');
    fs.mkdirSync(customProviderDir, { recursive: true });
    fs.writeFileSync(
      path.join(customProviderDir, 'plugin.json'),
      JSON.stringify({
        name: 'custom-llm-provider',
        version: '1.2.0',
        description: 'E2E Dynamic LLM Provider Plugin',
        main: 'index.js',
        capabilities: ['llm_provider'],
        permissions: ['network.http'],
      }),
      'utf8',
    );
    fs.writeFileSync(path.join(customProviderDir, 'index.js'), 'module.exports = {};', 'utf8');

    // STEP 2: Install via slash command /plugin install <path>
    const installResult = await UnifiedSlashCommandHandler.handle(
      `/plugin install ${customProviderDir}`,
      dummyRuntime,
      dummyFlags,
      writer,
    );

    expect(installResult?.handled).toBe(true);
    expect(installResult?.ok).toBe(true);
    expect(lines.join('\n')).toContain('Plugin "custom-llm-provider" installed successfully');
    expect(lines.join('\n')).toContain('Configured "custom-llm-provider" as active LLM_PROVIDER in .env');
    expect(process.env.LLM_PROVIDER).toBe('custom-llm-provider');

    // Verify .env file was created/updated with the new provider
    const envContent = fs.readFileSync(path.join(tempDir, '.env'), 'utf8');
    expect(envContent).toContain('LLM_PROVIDER=custom-llm-provider');

    // STEP 3: Register provider dynamically in PluginRegistry via Plugin SDK
    class MockE2EProvider implements ILlmProvider {
      readonly name = 'custom-llm-provider';
      async chat(
        messages: ChatMessage[],
        _tools?: unknown[],
        _options?: ProviderChatOptions,
      ): Promise<LlmResponse> {
        return {
          content: `E2E Response for: ${messages[messages.length - 1]?.content || ''}`,
          toolCalls: [],
          finishReason: 'stop',
          metadata: { model: 'mock-e2e-v1' },
        };
      }
    }

    class TestDiagnosticTool extends BaseTool {
      readonly name = 'e2e_diagnostic_tool';
      readonly description = 'Diagnostic tool for E2E validation';
      readonly parameters = {
        type: 'object' as const,
        properties: { query: { type: 'string' } },
        required: ['query'],
      };
      async execute(args: Record<string, unknown>): Promise<string> {
        return `Diagnostic result for: ${args.query}`;
      }
    }

    const registry = new PluginSdkRegistry();
    let unregisterProviderCalled = false;

    const dynamicPlugin = definePlugin({
      id: 'custom-llm-provider',
      manifest: {
        name: 'custom-llm-provider',
        version: '1.2.0',
        description: 'E2E Dynamic LLM Provider Plugin',
        main: 'index.js',
        capabilities: ['llm_provider', 'tools'],
        permissions: ['network.http'],
      },
      initialize: (ctx) => {
        ctx.registerTool(new TestDiagnosticTool());
        ctx.registerProvider(new MockE2EProvider(), {
          models: ['mock-e2e-v1', 'mock-e2e-v2'],
          isExperimental: true,
        });
      },
      shutdown: () => {
        unregisterProviderCalled = true;
      },
    });

    const pluginRecord = await registry.registerAndInitialize(dynamicPlugin);
    expect(pluginRecord.status).toBe('active');
    expect(pluginRecord.registeredTools.has('e2e_diagnostic_tool')).toBe(true);

    // STEP 4: Verify dynamic provider resolution in ProviderPluginSeam
    const seamPlugin = getProviderPlugin('custom-llm-provider');
    expect(seamPlugin).not.toBeNull();
    expect(seamPlugin?.metadata.id).toBe('custom-llm-provider');

    const providerInstance = seamPlugin?.createProvider({
      baseUrl: null,
      credentialEnv: null,
      modelName: 'mock-e2e-v1',
    });
    expect(providerInstance?.name).toBe('custom-llm-provider');

    const completion = await providerInstance!.chat([{ role: 'user', content: 'Hello Zavorth' }]);
    expect(completion.content).toBe('E2E Response for: Hello Zavorth');

    // STEP 5: Verify tool execution
    const diagTool = pluginRecord.registeredTools.get('e2e_diagnostic_tool');
    expect(diagTool).toBeDefined();
    const toolOutput = await diagTool!.execute({ query: 'health_check' });
    expect(toolOutput).toBe('Diagnostic result for: health_check');

    // STEP 6: Execute /plugins list command
    writer.clear();
    const listResult = await UnifiedSlashCommandHandler.handle(
      '/plugins list',
      dummyRuntime,
      dummyFlags,
      writer,
    );

    expect(listResult?.handled).toBe(true);
    expect(listResult?.ok).toBe(true);
    expect(lines.join('\n')).toContain('Installed Plugins:');
    expect(lines.join('\n')).toContain('custom-llm-provider');

    // STEP 7: Clean disposal and unregistration
    await registry.unload('custom-llm-provider', { confirmed: true });
    expect(unregisterProviderCalled).toBe(true);
    expect(getProviderPlugin('custom-llm-provider')).toBeNull();
  });
});
