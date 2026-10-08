import {
  AgentSecurityPolicyEngine,
  inferAgentToolCanExfiltrateData,
  normalizeAgentToolSecurityDefinition,
  type AgentToolCapability,
  type AgentToolSecurityDefinition,
} from '../../../src/domain/security/AgentSecurityPolicyEngine.js';
import {
  getSecurityProfilePolicy,
  resolveSecurityProfileConfirmationRequirement,
} from '../../../src/domain/security/SecurityProfile.js';
import { shouldTreatToolOutputAsUntrusted } from '../../../src/domain/security/ToolOutputTrust.js';

const EMITTED_CAPABILITIES: readonly AgentToolCapability[] = [
  'audit',
  'browser',
  'configuration',
  'credential',
  'desktop',
  'destructive',
  'execution',
  'external-send',
  'filesystem',
  'local-observation',
  'mcp',
  'memory',
  'network',
  'plugin',
  'sandbox',
  'shell',
  'skill',
  'unknown',
  'untrusted-input',
  'webhook',
];

const EXFILTRATION_CAPABILITIES: readonly AgentToolCapability[] = [
  'credential',
  'external-send',
  'mcp',
  'network',
  'plugin',
  'webhook',
];

const TRUSTED_OUTPUT_CAPABILITIES: readonly AgentToolCapability[] = [
  'audit',
  'execution',
  'local-observation',
];

const CHANNEL_MESSAGING_CAPABILITIES: AgentToolCapability[] = ['desktop', 'external-send'];
const WEBHOOK_DISPATCH_CAPABILITIES: AgentToolCapability[] = ['webhook', 'network', 'external-send'];

const professionalProfile = getSecurityProfilePolicy('professional');

describe('agent tool security capability parity', () => {
  describe('inferAgentToolCanExfiltrateData over the emitted capability vocabulary', () => {
    it.each(EMITTED_CAPABILITIES)('classifies single capability %s', (capability) => {
      expect(inferAgentToolCanExfiltrateData([capability]))
        .toBe(EXFILTRATION_CAPABILITIES.includes(capability));
    });

    it('keeps egress-bearing tool sets exfiltration-capable', () => {
      expect(inferAgentToolCanExfiltrateData(['network', 'external-send'])).toBe(true);
      expect(inferAgentToolCanExfiltrateData(WEBHOOK_DISPATCH_CAPABILITIES)).toBe(true);
      expect(inferAgentToolCanExfiltrateData(CHANNEL_MESSAGING_CAPABILITIES)).toBe(true);
    });

    it('keeps observation and local mutation sets non-exfiltrating', () => {
      expect(inferAgentToolCanExfiltrateData(['local-observation', 'filesystem'])).toBe(false);
      expect(inferAgentToolCanExfiltrateData(['shell'])).toBe(false);
      expect(inferAgentToolCanExfiltrateData(['browser', 'desktop'])).toBe(false);
      expect(inferAgentToolCanExfiltrateData([])).toBe(false);
    });
  });

  describe('shouldTreatToolOutputAsUntrusted over the emitted capability vocabulary', () => {
    it.each(EMITTED_CAPABILITIES)('treats capability %s according to the output trust partition', (capability) => {
      expect(shouldTreatToolOutputAsUntrusted({ toolName: 'parity_probe', capabilities: [capability] }))
        .toBe(!TRUSTED_OUTPUT_CAPABILITIES.includes(capability));
    });

    it('keeps external egress tool outputs untrusted', () => {
      expect(shouldTreatToolOutputAsUntrusted({ toolName: 'notifications.send', capabilities: CHANNEL_MESSAGING_CAPABILITIES })).toBe(true);
      expect(shouldTreatToolOutputAsUntrusted({ toolName: 'webhooks.dispatch', capabilities: WEBHOOK_DISPATCH_CAPABILITIES })).toBe(true);
      expect(shouldTreatToolOutputAsUntrusted({ toolName: 'channel_send', capabilities: ['external-send'] })).toBe(true);
    });

    it('keeps pure observation outputs trusted', () => {
      expect(shouldTreatToolOutputAsUntrusted({ toolName: 'clock', capabilities: ['local-observation'] })).toBe(false);
      expect(shouldTreatToolOutputAsUntrusted({ toolName: 'audit_trail', capabilities: ['local-observation', 'audit'] })).toBe(false);
    });

    it('fails closed for empty capability declarations', () => {
      expect(shouldTreatToolOutputAsUntrusted({ toolName: 'undeclared_tool', capabilities: [] })).toBe(true);
    });
  });

  describe('resolveSecurityProfileConfirmationRequirement over the emitted capability vocabulary', () => {
    it('keeps pure observation sets confirmation-free even when the tool reports host mutation', () => {
      const mutatingObserver: AgentToolSecurityDefinition = {
        toolName: 'parity_probe',
        surface: 'native-tool',
        capabilities: ['local-observation', 'filesystem'],
        defaultRisk: 'safe',
        requiresConfirmation: false,
        canMutateHost: true,
        description: 'Parity probe.',
      };

      const requirement = resolveSecurityProfileConfirmationRequirement(
        professionalProfile,
        ['local-observation', 'filesystem'],
        mutatingObserver,
      );

      expect(requirement.required).toBe(false);
    });

    it('still requires confirmation for mutation tools outside the observation-only vocabulary', () => {
      const shellTool: AgentToolSecurityDefinition = {
        toolName: 'parity_probe',
        surface: 'native-tool',
        capabilities: ['shell'],
        defaultRisk: 'safe',
        requiresConfirmation: false,
        canMutateHost: true,
        description: 'Parity probe.',
      };

      expect(resolveSecurityProfileConfirmationRequirement(professionalProfile, ['shell'], shellTool).required).toBe(true);
    });

    it('keeps network lookup and rag-augmented observation sets confirmation-free', () => {
      expect(resolveSecurityProfileConfirmationRequirement(professionalProfile, ['network', 'untrusted-input']).required).toBe(false);
      expect(resolveSecurityProfileConfirmationRequirement(professionalProfile, ['local-observation', 'network']).required).toBe(false);
      expect(resolveSecurityProfileConfirmationRequirement(professionalProfile, ['local-observation', 'rag']).required).toBe(false);
    });

    it('still requires confirmation for external egress sets', () => {
      expect(resolveSecurityProfileConfirmationRequirement(professionalProfile, ['external-send']).required).toBe(true);
      expect(resolveSecurityProfileConfirmationRequirement(professionalProfile, ['local-observation', 'external-send']).required).toBe(true);
      expect(resolveSecurityProfileConfirmationRequirement(professionalProfile, CHANNEL_MESSAGING_CAPABILITIES).required).toBe(true);
    });
  });

  describe('channel messaging tools remain exfiltration-capable', () => {
    const channelMessagingTool: AgentToolSecurityDefinition = {
      toolName: 'notifications.send',
      surface: 'native-tool',
      capabilities: CHANNEL_MESSAGING_CAPABILITIES,
      defaultRisk: 'safe',
      requiresConfirmation: false,
      description: 'Sends a notification through a paired channel host.',
    };

    it('infers canExfiltrateData from the external-send capability', () => {
      const normalized = normalizeAgentToolSecurityDefinition(channelMessagingTool);
      expect(normalized.canExfiltrateData).toBe(true);
    });

    it('requires profile confirmation before a channel send executes', () => {
      const engine = AgentSecurityPolicyEngine.fromDefinitions([channelMessagingTool]);
      const decision = engine.evaluateToolInvocation({
        toolName: 'notifications.send',
        sourceTrust: 'trusted-user',
        securityProfile: 'professional',
      });

      expect(decision.action).toBe('require_confirmation');
      expect(decision.rule).toBe('CONFIRMATION_REQUIRED');
      expect(decision.capabilities).toEqual(CHANNEL_MESSAGING_CAPABILITIES);
    });

    it('keeps webhook dispatch exfiltration-capable', () => {
      const normalized = normalizeAgentToolSecurityDefinition({
        toolName: 'webhooks.dispatch',
        surface: 'webhook',
        capabilities: WEBHOOK_DISPATCH_CAPABILITIES,
        defaultRisk: 'dangerous',
        requiresConfirmation: true,
        description: 'Configured webhook delivery and testing surfaces.',
      });

      expect(normalized.canExfiltrateData).toBe(true);
    });
  });
});
