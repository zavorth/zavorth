import fs from 'fs';
import os from 'os';
import path from 'path';
import { CapabilityProbeEvidenceStore } from '../../../../../src/domain/providers/infrastructure/llm/CapabilityProbeEvidenceStore.js';

describe('CapabilityProbeEvidenceStore', () => {
  let clock: { value: number };
  const now = () => new Date(clock.value);

  beforeEach(() => {
    clock = { value: Date.parse('2026-06-01T00:00:00.000Z') };
    CapabilityProbeEvidenceStore.resetForTests();
  });

  afterEach(() => {
    CapabilityProbeEvidenceStore.resetForTests();
  });

  it('records probe evidence and serves it back for the same route key', () => {
    const store = new CapabilityProbeEvidenceStore({ stateFilePath: null, now });
    store.record({
      providerId: 'OpenRouter',
      modelId: 'DeepSeek-V3',
      protocol: 'openai_compatible',
      capability: 'chat',
      value: true,
    });
    const evidence = store.evidenceFor('openrouter', 'deepseek-v3', 'openai_compatible');
    expect(evidence).toEqual([{
      capability: 'chat',
      value: true,
      source: 'probe',
      confidence: 0.95,
      observedAt: '2026-06-01T00:00:00.000Z',
      expiresAt: new Date(clock.value + 24 * 60 * 60 * 1000).toISOString(),
    }]);
  });

  it('drops expired evidence past the TTL', () => {
    const store = new CapabilityProbeEvidenceStore({ stateFilePath: null, now });
    store.record({
      providerId: 'p',
      modelId: 'm',
      protocol: 'bespoke',
      capability: 'chat',
      value: true,
      ttlMs: 1000,
    });
    clock.value += 1001;
    expect(store.evidenceFor('p', 'm', 'bespoke')).toEqual([]);
  });

  it('survives a restart through the persisted file', () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'probe-store-')), 'probes.json');
    new CapabilityProbeEvidenceStore({ stateFilePath: file, now }).record({
      providerId: 'p',
      modelId: 'm',
      protocol: 'openai_compatible',
      capability: 'chat',
      value: true,
    });
    const reopened = new CapabilityProbeEvidenceStore({ stateFilePath: file, now });
    expect(reopened.evidenceFor('p', 'm', 'openai_compatible')).toHaveLength(1);
  });
});
