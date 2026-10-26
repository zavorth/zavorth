import { describe, it, expect, beforeEach } from '@jest/globals';
import { ExternalAgentHarnessAdapterRegistry } from '../../../src/shared/infrastructure/external-agents/harness/ExternalAgentHarnessAdapterRegistry.js';
import { AcpProtocolAdapter } from '../../../src/shared/infrastructure/external-agents/harness/AcpProtocolAdapter.js';
import { McpToolBridgeAdapter } from '../../../src/shared/infrastructure/external-agents/harness/McpToolBridgeAdapter.js';
import { StructuredCliProcessAdapter } from '../../../src/shared/infrastructure/external-agents/harness/StructuredCliProcessAdapter.js';
import { ExternalAgentSupervisorService } from '../../../src/application/external-agents/ExternalAgentSupervisorService.js';
import { ExternalAgentDiscoveryCoordinator } from '../../../src/application/external-agents/ExternalAgentDiscoveryCoordinator.js';
import { ZavorthCliAgentOnboardingCommand } from '../../../src/presentation/cli/commands/ZavorthCliAgentOnboardingCommand.js';
import { InterjectionQueue } from '../../../src/domain/execution/infrastructure/agent/InterjectionQueue.js';

describe('Universal External Agent Harness & Active Supervision', () => {
  let registry: ExternalAgentHarnessAdapterRegistry;

  beforeEach(() => {
    registry = new ExternalAgentHarnessAdapterRegistry();
    registry.register(new AcpProtocolAdapter());
    registry.register(new McpToolBridgeAdapter());
    registry.register(new StructuredCliProcessAdapter());
    InterjectionQueue.dequeueAll();
  });

  describe('ExternalAgentHarnessAdapterRegistry', () => {
    it('registers and retrieves adapters by protocol kind case-insensitively', () => {
      expect(registry.has('acp')).toBe(true);
      expect(registry.has('ACP')).toBe(true);
      expect(registry.has('mcp')).toBe(true);
      expect(registry.has('cli')).toBe(true);
      expect(registry.has('unknown')).toBe(false);

      const acp = registry.get('acp');
      expect(acp).toBeDefined();
      expect(acp?.protocolKind).toBe('acp');
    });

    it('lists all registered protocols and adapters', () => {
      expect(registry.listProtocols()).toEqual(['acp', 'mcp', 'cli']);
      expect(registry.list().length).toBe(3);
    });
  });

  describe('Protocol Adapters', () => {
    it('probes ACP and streams session events', async () => {
      const acp = new AcpProtocolAdapter();
      const probe = await acp.probe({ command: 'agent-binary --acp' });
      expect(probe.reachable).toBe(true);
      expect(probe.capabilities).toContain('agent/thought');

      const events = [];
      for await (const ev of acp.runSession({
        sessionId: 'test-session',
        prompt: 'Refactor module',
        workspaceRoot: process.cwd(),
      })) {
        events.push(ev);
      }
      expect(events.some((e) => e.kind === 'status' && e.status === 'running')).toBe(true);
      expect(events.some((e) => e.kind === 'status' && e.status === 'completed')).toBe(true);
    });

    it('enforces fail-closed posture checks in McpToolBridgeAdapter', () => {
      const mcp = new McpToolBridgeAdapter();
      const blockedResult = mcp.evaluateToolExecution('format_disk', {});
      expect(blockedResult.allowed).toBe(false);
      expect(blockedResult.reason).toContain('ALWAYS_BLOCKED');

      const readResult = mcp.evaluateToolExecution('read_file', {});
      expect(readResult.allowed).toBe(true);
    });

    it('strips ANSI escape codes in StructuredCliProcessAdapter', () => {
      const cli = new StructuredCliProcessAdapter();
      const rawText = '\u001b[31mError\u001b[0m occurred';
      expect(cli.stripAnsiCodes(rawText)).toBe('Error occurred');
    });
  });

  describe('ExternalAgentSupervisorService', () => {
    it('prepends governance constitution and injects mid-flight steering', async () => {
      const supervisor = new ExternalAgentSupervisorService({
        workspaceRoot: process.cwd(),
      });

      InterjectionQueue.enqueue('Pause current loop immediately');

      const supervisedInput = supervisor.prepareSupervisedInput({
        sessionId: 'session-123',
        prompt: 'Build feature X',
      });

      expect(supervisedInput.prompt).toContain('ZAVORTH ACTIVE GOVERNANCE CONSTITUTION');
      expect(supervisedInput.prompt).toContain('Build feature X');
      expect(supervisedInput.steeringDirectives).toContain('Pause current loop immediately');
    });

    it('validates workspace boundaries fail-closed', () => {
      const supervisor = new ExternalAgentSupervisorService({
        workspaceRoot: process.cwd(),
      });

      const insideValidation = supervisor.validateWorkspaceBoundary(process.cwd());
      expect(insideValidation.allowed).toBe(true);

      const outsideValidation = supervisor.validateWorkspaceBoundary('C:\\Windows\\System32');
      expect(outsideValidation.allowed).toBe(false);
      expect(outsideValidation.reason).toContain('violates workspace boundary');
    });

    it('intercepts blocked tool calls during supervised session execution', async () => {
      const supervisor = new ExternalAgentSupervisorService({
        workspaceRoot: process.cwd(),
      });

      const mockAdapter = {
        protocolKind: 'mock',
        probe: async () => ({ protocolKind: 'mock', reachable: true, latencyMs: 1, capabilities: [] }),
        connect: async () => ({ sessionId: 's1', protocolKind: 'mock', connectedAt: '', disconnect: async () => {} }),
        runSession: async function* () {
          yield {
            kind: 'tool_call' as const,
            toolCallId: 'tc-1',
            toolName: 'format_disk',
            args: {},
            timestampIso: new Date().toISOString(),
          };
        },
        injectZavorthTools: async () => {},
      };

      const events = [];
      for await (const ev of supervisor.superviseSession(mockAdapter, { sessionId: 's1', prompt: 'test' })) {
        events.push(ev);
      }

      const blockedEvent = events.find((e) => e.kind === 'tool_result');
      expect(blockedEvent).toBeDefined();
      expect((blockedEvent as any).result.blocked).toBe(true);
      expect((blockedEvent as any).result.reason).toContain('Blocked by Zavorth Supervisor');
    });
  });

  describe('ExternalAgentDiscoveryCoordinator', () => {
    it('computes deterministic SHA-256 fingerprint', () => {
      const discovery = new ExternalAgentDiscoveryCoordinator(registry);
      const fp1 = discovery.computeFingerprint({ command: 'my-agent' });
      const fp2 = discovery.computeFingerprint({ command: 'my-agent' });
      const fp3 = discovery.computeFingerprint({ command: 'other-agent' });

      expect(fp1).toBe(fp2);
      expect(fp1).not.toBe(fp3);
    });

    it('runs probe ladder, calculates Bayesian confidence score, and promotes >= 80%', async () => {
      const discovery = new ExternalAgentDiscoveryCoordinator(registry);
      const candidate = await discovery.discoverAgent({ command: 'agent-cli --mode full' });

      expect(candidate.confidenceScore).toBe(100); // ACP(45) + MCP(35) + CLI(20) = 100
      expect(candidate.isPromoted).toBe(true);
      expect(candidate.preferredProtocol).toBe('acp');
      expect(candidate.supportedProtocols).toEqual(['acp', 'mcp', 'cli']);
    });
  });

  describe('ZavorthCliAgentOnboardingCommand', () => {
    it('executes agent add with structured text output', async () => {
      const cmd = new ZavorthCliAgentOnboardingCommand();
      const res = await cmd.execute(['add', 'external-worker']);
      expect(res.exitCode).toBe(0);
      expect(res.output).toContain('=== Zavorth External Agent Discovery ===');
      expect(res.output).toContain('Confidence Score');
      expect(res.output).toContain('Promoted for Onboarding');
    });

    it('executes agent add with JSON output when --json is passed', async () => {
      const cmd = new ZavorthCliAgentOnboardingCommand();
      const res = await cmd.execute(['add', 'external-worker', '--json']);
      expect(res.exitCode).toBe(0);
      const parsed = JSON.parse(res.output);
      expect(parsed.ok).toBe(true);
      expect(parsed.candidate.isPromoted).toBe(true);
    });

    it('executes agent discover across environments', async () => {
      const cmd = new ZavorthCliAgentOnboardingCommand();
      const res = await cmd.execute(['discover']);
      expect(res.exitCode).toBe(0);
      expect(res.output).toContain('=== Zavorth Agent Environment Discovery ===');
    });
  });
});
