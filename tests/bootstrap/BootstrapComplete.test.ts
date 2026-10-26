import fs from 'fs';
import path from 'path';

import { ToolRegistry } from '../../src/domain/ecosystem/tools/ToolRegistry';
import { BaseTool } from '../../src/domain/ecosystem/tools/BaseTool';

import { ZavorthSchedulerTool } from '../../src/domain/ecosystem/tools/ZavorthSchedulerTool';
import { ZavorthDelegateTool } from '../../src/domain/ecosystem/tools/ZavorthDelegateTool';
import { ZavorthComputerUseTool } from '../../src/domain/ecosystem/tools/ZavorthComputerUseTool';
import { ZavorthVoiceModeTool } from '../../src/domain/ecosystem/tools/ZavorthVoiceModeTool';
import { ZavorthSessionSearchTool } from '../../src/domain/ecosystem/tools/ZavorthSessionSearchTool';
import { ZavorthChannelSendTool } from '../../src/domain/ecosystem/tools/ZavorthChannelSendTool';
import { ZavorthDocumentExtractorTool } from '../../src/domain/ecosystem/tools/ZavorthDocumentExtractorTool';
import { ZavorthTtsTool } from '../../src/domain/ecosystem/tools/ZavorthTtsTool';
import { ZavorthSttTool } from '../../src/domain/ecosystem/tools/ZavorthSttTool';
import { ZavorthReceiptSearchTool } from '../../src/domain/ecosystem/tools/ZavorthReceiptSearchTool';
import { ZavorthPolicyEnforcerTool } from '../../src/domain/ecosystem/tools/ZavorthPolicyEnforcerTool';
import { ZavorthApiClientTool } from '../../src/domain/ecosystem/tools/ZavorthApiClientTool';
import { ZavorthTrajectoryExportTool } from '../../src/domain/ecosystem/tools/ZavorthTrajectoryExportTool';
import { ZavorthDockerComposeTool } from '../../src/domain/ecosystem/tools/ZavorthDockerComposeTool';
import { ZavorthCodeIntelligenceTool } from '../../src/domain/ecosystem/tools/ZavorthCodeIntelligenceTool';
import { ZavorthSshTunnelTool } from '../../src/domain/ecosystem/tools/ZavorthSshTunnelTool';
import { ZavorthChartGeneratorTool } from '../../src/domain/ecosystem/tools/ZavorthChartGeneratorTool';
import { ZavorthFileWatcherTool } from '../../src/domain/ecosystem/tools/ZavorthFileWatcherTool';
import { ZavorthNetworkTool } from '../../src/domain/ecosystem/tools/ZavorthNetworkTool';
import { ZavorthWebhookReceiverTool } from '../../src/domain/ecosystem/tools/ZavorthWebhookReceiverTool';
import { ZavorthMcpMarketplaceTool } from '../../src/domain/ecosystem/tools/ZavorthMcpMarketplaceTool';
import { ZavorthAgentGovernanceTool } from '../../src/domain/ecosystem/tools/ZavorthAgentGovernanceTool';
import { ZavorthRagBuilderTool } from '../../src/domain/ecosystem/tools/ZavorthRagBuilderTool';
import { ZavorthAgentEvalTool } from '../../src/domain/ecosystem/tools/ZavorthAgentEvalTool';
import { ZavorthPrivacyVaultTool } from '../../src/domain/ecosystem/tools/ZavorthPrivacyVaultTool';
import { ZavorthMultiRepoTool } from '../../src/domain/ecosystem/tools/ZavorthMultiRepoTool';
import { ZavorthDocProviderTool } from '../../src/domain/ecosystem/tools/ZavorthDocProviderTool';
import { ZavorthPromptLibraryTool } from '../../src/domain/ecosystem/tools/ZavorthPromptLibraryTool';
import { ZavorthTokenBudgetTool } from '../../src/domain/ecosystem/tools/ZavorthTokenBudgetTool';
import { ZavorthMemoryGraphTool } from '../../src/domain/ecosystem/tools/ZavorthMemoryGraphTool';
import { ZavorthSandboxCloudTool } from '../../src/domain/ecosystem/tools/ZavorthSandboxCloudTool';
import { ZavorthWorkflowBuilderTool } from '../../src/domain/ecosystem/tools/ZavorthWorkflowBuilderTool';
import { ZavorthEdgeComputingTool } from '../../src/domain/ecosystem/tools/ZavorthEdgeComputingTool';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;



const ALL_TOOL_FACTORIES: Array<{ name: string; Factory: new (...args: unknown[]) => BaseTool }> = [
  { name: 'ZavorthSchedulerTool', Factory: asPartial(ZavorthSchedulerTool) },
  { name: 'ZavorthDelegateTool', Factory: asPartial(ZavorthDelegateTool) },
  { name: 'ZavorthComputerUseTool', Factory: asPartial(ZavorthComputerUseTool) },
  { name: 'ZavorthVoiceModeTool', Factory: asPartial(ZavorthVoiceModeTool) },
  { name: 'ZavorthSessionSearchTool', Factory: asPartial(ZavorthSessionSearchTool) },
  { name: 'ZavorthChannelSendTool', Factory: asPartial(ZavorthChannelSendTool) },
  { name: 'ZavorthDocumentExtractorTool', Factory: asPartial(ZavorthDocumentExtractorTool) },
  { name: 'ZavorthTtsTool', Factory: asPartial(ZavorthTtsTool) },
  { name: 'ZavorthSttTool', Factory: asPartial(ZavorthSttTool) },
  { name: 'ZavorthReceiptSearchTool', Factory: asPartial(ZavorthReceiptSearchTool) },
  { name: 'ZavorthPolicyEnforcerTool', Factory: asPartial(ZavorthPolicyEnforcerTool) },
  { name: 'ZavorthApiClientTool', Factory: asPartial(ZavorthApiClientTool) },
  { name: 'ZavorthTrajectoryExportTool', Factory: asPartial(ZavorthTrajectoryExportTool) },
  { name: 'ZavorthDockerComposeTool', Factory: asPartial(ZavorthDockerComposeTool) },
  { name: 'ZavorthCodeIntelligenceTool', Factory: asPartial(ZavorthCodeIntelligenceTool) },
  { name: 'ZavorthSshTunnelTool', Factory: asPartial(ZavorthSshTunnelTool) },
  { name: 'ZavorthChartGeneratorTool', Factory: asPartial(ZavorthChartGeneratorTool) },
  { name: 'ZavorthFileWatcherTool', Factory: asPartial(ZavorthFileWatcherTool) },
  { name: 'ZavorthNetworkTool', Factory: asPartial(ZavorthNetworkTool) },
  { name: 'ZavorthWebhookReceiverTool', Factory: asPartial(ZavorthWebhookReceiverTool) },
  { name: 'ZavorthMcpMarketplaceTool', Factory: asPartial(ZavorthMcpMarketplaceTool) },
  { name: 'ZavorthAgentGovernanceTool', Factory: asPartial(ZavorthAgentGovernanceTool) },
  { name: 'ZavorthRagBuilderTool', Factory: asPartial(ZavorthRagBuilderTool) },
  { name: 'ZavorthAgentEvalTool', Factory: asPartial(ZavorthAgentEvalTool) },
  { name: 'ZavorthPrivacyVaultTool', Factory: asPartial(ZavorthPrivacyVaultTool) },
  { name: 'ZavorthMultiRepoTool', Factory: asPartial(ZavorthMultiRepoTool) },
  { name: 'ZavorthDocProviderTool', Factory: asPartial(ZavorthDocProviderTool) },
  { name: 'ZavorthPromptLibraryTool', Factory: asPartial(ZavorthPromptLibraryTool) },
  { name: 'ZavorthTokenBudgetTool', Factory: asPartial(ZavorthTokenBudgetTool) },
  { name: 'ZavorthMemoryGraphTool', Factory: asPartial(ZavorthMemoryGraphTool) },
  { name: 'ZavorthSandboxCloudTool', Factory: asPartial(ZavorthSandboxCloudTool) },
  { name: 'ZavorthWorkflowBuilderTool', Factory: asPartial(ZavorthWorkflowBuilderTool) },
  { name: 'ZavorthEdgeComputingTool', Factory: asPartial(ZavorthEdgeComputingTool) },
];

describe('BootstrapComplete â€” Bootstrap configuration validation', () => {
  describe('ToolRegistry â€” All tools register correctly', () => {
    let registry: ToolRegistry;

    beforeEach(() => {
      registry = new ToolRegistry();
    });

    it('ToolRegistry can be instantiated', () => {
      expect(registry).toBeDefined();
      expect(registry).toBeInstanceOf(ToolRegistry);
    });

    it('empty registry should have size 0', () => {
      expect(registry.size).toBe(0);
    });

    it.each(ALL_TOOL_FACTORIES)('$Factory name can be registered', ({ Factory }) => {
      const tool = new Factory();
      registry.register(tool);
      expect(registry.getTool(tool.name)).toBeDefined();
    });

    it('registering all tools should result in correct count', () => {
      for (const { Factory } of ALL_TOOL_FACTORIES) {
        registry.register(new Factory());
      }
      expect(registry.size).toBe(ALL_TOOL_FACTORIES.length);
    });

    it('all registered tools should be retrievable by name', () => {
      for (const { Factory } of ALL_TOOL_FACTORIES) {
        const tool = new Factory();
        registry.register(tool);
        const retrieved = registry.getTool(tool.name);
        expect(retrieved).toBeDefined();
        expect(retrieved!.name).toBe(tool.name);
      }
    });

    it('getToolDefinitions() should return all definitions', () => {
      for (const { Factory } of ALL_TOOL_FACTORIES) {
        registry.register(new Factory());
      }
      const defs = registry.getToolDefinitions();
      expect(defs.length).toBe(ALL_TOOL_FACTORIES.length);
      for (const def of defs) {
        expect(def.name).toBeDefined();
        expect(def.description).toBeDefined();
        expect(def.parameters).toBeDefined();
      }
    });

    it('getAllTools() should return all tools', () => {
      for (const { Factory } of ALL_TOOL_FACTORIES) {
        registry.register(new Factory());
      }
      const tools = registry.getAllTools();
      expect(tools.length).toBe(ALL_TOOL_FACTORIES.length);
    });

    it('duplicate registration should warn but replace', () => {
      const tool = new ZavorthSchedulerTool();
      registry.register(tool);
      registry.register(tool);
      expect(registry.size).toBe(1);
    });

    it('getTool() for non-existent should return undefined', () => {
      expect(registry.getTool('nonexistent_tool_xyz')).toBeUndefined();
    });

    it('security definitions should be populated for registered tools', () => {
      for (const { Factory } of ALL_TOOL_FACTORIES) {
        registry.register(new Factory());
      }
      const secDefs = registry.getAllToolSecurityDefinitions();
      expect(secDefs.length).toBe(ALL_TOOL_FACTORIES.length);
      for (const secDef of secDefs) {
        expect(secDef.toolName).toBeDefined();
        expect(secDef.capabilities).toBeDefined();
        expect(Array.isArray(secDef.capabilities)).toBe(true);
      }
    });

    it('getToolSecurityDefinition() should return definition for registered tool', () => {
      const tool = new ZavorthPolicyEnforcerTool();
      registry.register(tool);
      const secDef = registry.getToolSecurityDefinition(tool.name);
      expect(secDef).toBeDefined();
      expect(secDef!.toolName).toBe(tool.name);
    });

    it('getSecurityCatalogAudit() should return audit data', () => {
      for (const { Factory } of ALL_TOOL_FACTORIES) {
        registry.register(new Factory());
      }
      const audit = registry.getSecurityCatalogAudit();
      expect(audit.totalTools).toBe(ALL_TOOL_FACTORIES.length);
      expect(Array.isArray(audit.explicitDefinitions)).toBe(true);
      expect(Array.isArray(audit.fallbackDefinitions)).toBe(true);
      expect(Array.isArray(audit.inferredDefinitions)).toBe(true);
    });
  });

  describe('Source files exist and are importable', () => {
    const srcDir = path.resolve(__dirname, '../../src');
    const toolsDir = path.join(srcDir, 'tools');
    const pluginsDir = path.join(srcDir, 'services/plugins');

    it('src/tools directory should exist', () => {
      expect(fs.existsSync(toolsDir)).toBe(true);
    });

    it('src/services/plugins directory should exist', () => {
      expect(fs.existsSync(pluginsDir)).toBe(true);
    });

    it('BaseTool.ts should exist', () => {
      expect(fs.existsSync(path.join(toolsDir, 'BaseTool.ts'))).toBe(true);
    });

    it('ToolRegistry.ts should exist', () => {
      expect(fs.existsSync(path.join(toolsDir, 'ToolRegistry.ts'))).toBe(true);
    });

    it.each(ALL_TOOL_FACTORIES)('$Factory name source file should exist', ({ name }) => {
      const filePath = path.join(toolsDir, `${name}.ts`);
      expect(fs.existsSync(filePath)).toBe(true);
    });

    const PLUGIN_FILES = [
      'ActiveMemoryService',
      'DiagnosticsPrometheusService',
      'KanbanSQLiteDispatcherService',
      'MemoryLanceDBService',
      'MemoryHonchoService',
      'DiagnosticsOtelService',
      'AchievementsService',
      'SkinEngineService',
      'TrajectoryResearchService',
      'DiskCleanupService',
      'CodexSupervisorService',
      'LLMRouterService',
      'ContextCompressorService',
      'ReasoningEffortService',
      'PromptCacheService',
    ];

    it.each(PLUGIN_FILES)('%s.ts plugin source file should exist', (name) => {
      const filePath = path.join(pluginsDir, `${name}.ts`);
      expect(fs.existsSync(filePath)).toBe(true);
    });
  });

  describe('Jest config validation', () => {
    let jestConfig: Record<string, unknown>;

    beforeAll(() => {
      const configPath = path.resolve(__dirname, '../../jest.config.js');
      jestConfig = require(configPath);
    });

    it('jest.config.js should exist and be valid', () => {
      expect(jestConfig).toBeDefined();
      expect(typeof jestConfig).toBe('object');
    });

    it('should have roots configured', () => {
      expect(jestConfig.roots).toBeDefined();
      expect(Array.isArray(jestConfig.roots)).toBe(true);
    });

    it('should have testMatch configured', () => {
      expect(jestConfig.testMatch).toBeDefined();
      expect(Array.isArray(jestConfig.testMatch)).toBe(true);
    });

    it('should have transform configured for TypeScript', () => {
      expect(jestConfig.transform).toBeDefined();
    });

    it('should have moduleNameMapper for @zavorth paths', () => {
      expect(jestConfig.moduleNameMapper).toBeDefined();
      const mapper = jestConfig.moduleNameMapper as Record<string, string>;
      const keys = Object.keys(mapper);
      expect(keys.some((k) => k.includes('zavorth'))).toBe(true);
    });

    it('should have coverage configuration', () => {
      expect(jestConfig.coverageDirectory).toBeDefined();
      expect(jestConfig.coverageReporters).toBeDefined();
    });

    it('should have testPathIgnorePatterns', () => {
      expect(jestConfig.testPathIgnorePatterns).toBeDefined();
      expect(Array.isArray(jestConfig.testPathIgnorePatterns)).toBe(true);
    });
  });

  describe('Package.json validation', () => {
    let pkgJson: Record<string, unknown>;

    beforeAll(() => {
      const pkgPath = path.resolve(__dirname, '../../package.json');
      pkgJson = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
    });

    it('package.json should exist', () => {
      expect(pkgJson).toBeDefined();
    });

    it('should have name field', () => {
      expect(pkgJson.name).toBeDefined();
    });

    it('should have scripts.test configured', () => {
      const scripts = pkgJson.scripts as Record<string, string>;
      expect(scripts.test).toBeDefined();
    });

    it('should have jest dependency or devDependency', () => {
      const deps = { ...(pkgJson.dependencies || {}), ...(pkgJson.devDependencies || {}) } as Record<string, string>;
      expect(deps.jest || deps['ts-jest']).toBeDefined();
    });
  });

  describe('Tool parameter schema completeness', () => {
    it.each(ALL_TOOL_FACTORIES)('$Factory name has complete schema', ({ Factory }) => {
      const tool = new Factory();
      const params = tool.parameters as Record<string, unknown>;
      expect(params.type).toBe('object');
      expect(typeof params.properties).toBe('object');
      const props = params.properties as Record<string, unknown>;
      expect(Object.keys(props).length).toBeGreaterThan(0);

      for (const [, prop] of Object.entries(props)) {
        const p = prop as Record<string, unknown>;
        expect(p.type).toBeDefined();
        expect(typeof p.description).toBe('string');
      }
    });
  });

  describe('Tool execute returns string', () => {
    it.each(ALL_TOOL_FACTORIES)('$Factory name execute returns string', async ({ Factory }) => {
      const tool = new Factory();
      const result = await tool.execute({});
      expect(typeof result).toBe('string');
      expect(result.length).toBeGreaterThan(0);
    });
  });

  describe('Module resolution checks', () => {
    it('BaseTool should be importable', () => {
      expect(BaseTool).toBeDefined();
      expect(typeof BaseTool).toBe('function');
    });

    it('ToolRegistry should be importable', () => {
      expect(ToolRegistry).toBeDefined();
      expect(typeof ToolRegistry).toBe('function');
    });

    it('BaseTool should be abstract (cannot instantiate directly)', () => {
      expect(() => new (asPartial(BaseTool))()).toThrow();
    });
  });

  describe('Tool name format validation', () => {
    it.each(ALL_TOOL_FACTORIES)('$Factory name should use snake_case naming', ({ Factory }) => {
      const tool = new Factory();
      expect(tool.name).toMatch(/^[a-z][a-z0-9_]*$/);
    });
  });
});
