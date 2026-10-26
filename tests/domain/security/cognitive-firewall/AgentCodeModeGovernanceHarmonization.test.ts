import { ToolClusterRegistry } from '../../../../src/domain/security/cognitive-firewall/ToolClusterRegistry.js';
import { ToolGatekeeper } from '../../../../src/domain/security/cognitive-firewall/ToolGatekeeper.js';
import { NATIVE_AGENT_TOOL_SECURITY_DEFINITIONS } from '../../../../src/domain/security/AgentToolSecurityCatalog.js';
import { BOOTSTRAP_NATIVE_TOOL_SECURITY_MANIFEST } from '../../../../src/domain/security/AgentToolSecurityBootstrapManifest.js';
import { ProviderNativeCapabilityMatrixService } from '../../../../src/domain/providers/infrastructure/llm/ProviderNativeCapabilityMatrixService.js';

describe('AgentCodeModeGovernanceHarmonization (Phase 2)', () => {
  describe('ToolClusterRegistry', () => {
    it('registers agent_code_mode under the execution cluster', () => {
      const registry = new ToolClusterRegistry();
      const cluster = registry.getCluster('execution');

      expect(cluster).toBeDefined();
      expect(cluster?.toolNames).toContain('agent_code_mode');
      expect(cluster?.toolNames).toContain('run_sandbox_code');
    });

    it('resolves clusters for execution intent including agent_code_mode', () => {
      const registry = new ToolClusterRegistry();
      const clusters = registry.getClustersForIntent('execution');
      const executionCluster = clusters.find((c) => c.name === 'execution');

      expect(executionCluster).toBeDefined();
      expect(executionCluster?.toolNames).toContain('agent_code_mode');
    });
  });

  describe('ToolGatekeeper', () => {
    it('recommends agent_code_mode for execution intent', () => {
      const gatekeeper = new ToolGatekeeper();
      const tools = [
        { name: 'agent_code_mode', description: 'Run agent code mode', inputSchema: {} },
        { name: 'run_sandbox_code', description: 'Run sandbox code', inputSchema: {} },
        { name: 'web_search', description: 'Search web', inputSchema: {} },
      ];
      const profile = gatekeeper.buildHintProfile(tools, 'execution');

      expect(profile.recommendedToolNames).toContain('agent_code_mode');
      expect(profile.tools.some((t) => t.name === 'agent_code_mode')).toBe(true);
    });
  });

  describe('AgentToolSecurityCatalog & BootstrapManifest', () => {
    it('defines strict security policy for agent_code_mode in catalog', () => {
      const def = NATIVE_AGENT_TOOL_SECURITY_DEFINITIONS.find((t) => t.toolName === 'agent_code_mode');

      expect(def).toBeDefined();
      expect(def?.surface).toBe('native-tool');
      expect(def?.capabilities).toEqual(expect.arrayContaining(['execution', 'sandbox', 'untrusted-input']));
      expect(def?.defaultRisk).toBe('review');
      expect(def?.requiresConfirmation).toBe(true);
    });

    it('registers AgentCodeModeTool in security bootstrap manifest', () => {
      const entry = BOOTSTRAP_NATIVE_TOOL_SECURITY_MANIFEST.find((e) => e.toolName === 'agent_code_mode');

      expect(entry).toBeDefined();
      expect(entry?.className).toBe('AgentCodeModeTool');
    });
  });

  describe('ProviderNativeCapabilityMatrixService', () => {
    const matrix = new ProviderNativeCapabilityMatrixService();

    it('resolves run_sandbox_code for default/isolated code execution on Gemini', () => {
      const decision = matrix.resolve({
        providerName: 'gemini',
        capability: 'native_code_execution',
      });

      expect(decision.status).toBe('native_enabled');
      expect(decision.providerToolName).toBe('code_execution');
      expect(decision.fallbackToolName).toBe('run_sandbox_code');
    });

    it('resolves agent_code_mode for agent_pipeline executionMode on Gemini', () => {
      const decision = matrix.resolve({
        providerName: 'gemini',
        capability: 'native_code_execution',
        executionMode: 'agent_pipeline',
      });

      expect(decision.status).toBe('native_enabled');
      expect(decision.fallbackToolName).toBe('agent_code_mode');
      expect(decision.notes.some((n) => n.includes('agent_code_mode'))).toBe(true);
    });

    it('resolves run_sandbox_code for default executionMode on unsupported provider', () => {
      const decision = matrix.resolve({
        providerName: 'openai',
        capability: 'native_code_execution',
      });

      expect(decision.status).toBe('unsupported');
      expect(decision.fallbackToolName).toBe('run_sandbox_code');
    });

    it('resolves agent_code_mode for agent_pipeline executionMode on unsupported provider', () => {
      const decision = matrix.resolve({
        providerName: 'openai',
        capability: 'native_code_execution',
        executionMode: 'agent_pipeline',
      });

      expect(decision.status).toBe('unsupported');
      expect(decision.fallbackToolName).toBe('agent_code_mode');
      expect(decision.notes.some((n) => n.includes('agent_code_mode'))).toBe(true);
    });
  });
});
