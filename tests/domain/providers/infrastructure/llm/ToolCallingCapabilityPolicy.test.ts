import {
  ToolCallingCapabilityPolicy,
  type ObservedToolCallingEvidence,
} from '../../../../../src/domain/providers/infrastructure/llm/ToolCallingCapabilityPolicy.js';
import { ModelToolCallingCapabilityTracker } from '../../../../../src/domain/providers/infrastructure/llm/ModelToolCallingCapabilityTracker.js';
import type { ModelDefinition } from '../../../../../src/domain/providers/catalog/DynamicModelCatalogService.js';

function modelWith(overrides: Partial<ModelDefinition> = {}): ModelDefinition {
  return { id: 'm', name: 'M', providerId: 'p', providerName: 'P', ...overrides };
}

function observed(track: ObservedToolCallingEvidence['track'], ttlMs: number): (p: string, m: string) => ObservedToolCallingEvidence {
  const now = Date.now();
  return () => ({ track, observedAtMs: now, expiresAtMs: now + ttlMs });
}

describe('ToolCallingCapabilityPolicy (Phase 3)', () => {
  describe('with injected observed evidence', () => {
    it('prefers fresh observed behavior over catalog', () => {
      const policy = new ToolCallingCapabilityPolicy({
        observed: observed('emulated', 60_000),
      });
      const assessment = policy.assess({
        providerId: 'p',
        modelId: 'm',
        protocol: 'openai_compatible',
        catalogModel: modelWith({ tool_call: true }),
      });
      expect(assessment.mode).toBe('emulated');
      expect(assessment.tools).toBe(true);
      const toolEvidence = assessment.evidence.find((e) => e.capability === 'tools');
      expect(toolEvidence?.source).toBe('observed');
      expect(toolEvidence?.confidence).toBeCloseTo(0.95);
      expect(toolEvidence?.expiresAt).toBeTruthy();
    });

    it('falls back to catalog when observed evidence expired (TTL)', () => {
      const policy = new ToolCallingCapabilityPolicy({
        observed: observed('emulated', -1000),
      });
      const assessment = policy.assess({
        providerId: 'p',
        modelId: 'm',
        protocol: 'openai_compatible',
        catalogModel: modelWith({ tool_call: true }),
      });
      expect(assessment.mode).toBe('native');
      expect(assessment.evidence.find((e) => e.capability === 'tools')?.source).toBe('catalog');
    });

    it('stays unknown (never invents capability) with no evidence at all', () => {
      const policy = new ToolCallingCapabilityPolicy({
        observed: () => null,
      });
      const assessment = policy.assess({ providerId: 'p', modelId: 'm', protocol: 'bespoke' });
      expect(assessment.mode).toBe('unknown');
      expect(assessment.tools).toBe(false);
      expect(assessment.evidence.find((e) => e.capability === 'tools')?.source).toBe('adapter');
    });
  });

  describe('backed by the real capability tracker (learning + TTL)', () => {
    beforeEach(() => {
      ModelToolCallingCapabilityTracker.resetForTests();
      delete process.env.ZAVORTH_TOOL_CALLING_MODE;
      ModelToolCallingCapabilityTracker.getInstance({ stateFilePath: null, ttlMs: 5_000 });
    });

    afterEach(() => {
      ModelToolCallingCapabilityTracker.resetForTests();
    });

    it('reflects a learned emulated behavior on the next assessment', () => {
      const tracker = ModelToolCallingCapabilityTracker.getInstance();
      for (let i = 0; i < 3; i += 1) {
        tracker.record({ providerName: 'p', modelName: 'm', hadNativeToolCalls: false, hadEmulatedToolCalls: true });
      }
      const policy = new ToolCallingCapabilityPolicy();
      const assessment = policy.assess({ providerId: 'p', modelId: 'm', protocol: 'openai_compatible' });
      expect(assessment.mode).toBe('emulated');
      const evidence = assessment.evidence.find((e) => e.capability === 'toolCallingMode');
      expect(evidence?.source).toBe('observed');
      expect(Date.parse(String(evidence?.expiresAt))).toBeGreaterThan(Date.parse(String(evidence?.observedAt)));
    });

    it('drops learned behavior once past the tracker TTL window', () => {
      const tracker = ModelToolCallingCapabilityTracker.getInstance();
      for (let i = 0; i < 3; i += 1) {
        tracker.record({ providerName: 'p', modelName: 'm', hadNativeToolCalls: false, hadEmulatedToolCalls: true });
      }
      const future = new Date(Date.now() + 60 * 60 * 1000);
      const policy = new ToolCallingCapabilityPolicy({ now: () => future });
      const assessment = policy.assess({ providerId: 'p', modelId: 'm', protocol: 'openai_compatible' });
      expect(assessment.mode).toBe('unknown');
      expect(assessment.tools).toBe(false);
    });
  });
});
