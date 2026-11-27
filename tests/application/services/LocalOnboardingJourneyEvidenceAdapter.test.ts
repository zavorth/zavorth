import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LocalOnboardingJourneyEvidenceAdapter } from '../../../src/application/services/LocalOnboardingJourneyEvidenceAdapter.js';
import type { ProviderDoctorReport } from '../../../src/domain/providers/application/services/ProviderDoctorService.js';
import type { FirstRunPersonalizationStatus } from '../../../src/application/services/FirstRunPersonalizationService.js';
import type { IntegrationDoctorSnapshot } from '../../../src/contracts/core/IntegrationHubContract.js';

describe('LocalOnboardingJourneyEvidenceAdapter', () => {
  let projectRoot: string;

  beforeEach(() => {
    projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-onboarding-evidence-'));
  });

  afterEach(() => {
    fs.rmSync(projectRoot, { recursive: true, force: true });
  });

  it('requires the active provider and model to be ready', () => {
    const adapter = new LocalOnboardingJourneyEvidenceAdapter({
      projectRoot,
      providerDoctor: {
        inspect: () => providerReport({
          activeProviderName: 'local-ready',
          activeModelName: 'model-ready',
          readyProviders: [{ id: 'local-ready', effectiveProviderName: 'local-ready' }],
        }),
      },
      personalization: { getStatus: () => personalizationStatus(false) },
    });

    const evidence = adapter.inspect({ subjectId: 'local-user', workspaceId: 'default' });

    expect(evidence.provider.ready).toBe(true);
    expect(evidence.provider.activeProvider).toBe('local-ready');
    expect(evidence.provider.activeModel).toBe('model-ready');
    expect(evidence.security.ready).toBe(false);
    expect(evidence.personalization.ready).toBe(false);
  });

  it('does not promote an inactive ready provider or unavailable evidence to ready', () => {
    const inactive = new LocalOnboardingJourneyEvidenceAdapter({
      projectRoot,
      providerDoctor: {
        inspect: () => providerReport({
          activeProviderName: 'selected-provider',
          activeModelName: 'selected-model',
          readyProviders: [{ id: 'other-provider', effectiveProviderName: 'other-provider' }],
        }),
      },
      personalization: { getStatus: () => personalizationStatus(false) },
    });
    const unavailable = new LocalOnboardingJourneyEvidenceAdapter({
      projectRoot,
      providerDoctor: {
        inspect: () => {
          throw new Error('provider registry unavailable');
        },
      },
      personalization: { getStatus: () => personalizationStatus(true) },
    });

    const scope = { subjectId: 'local-user', workspaceId: 'default' } as const;
    expect(inactive.inspect(scope).provider.ready).toBe(false);
    const evidence = unavailable.inspect(scope);
    expect(evidence.provider.ready).toBe(false);
    expect(evidence.provider.blocked).toBe(true);
    expect(evidence.personalization.ready).toBe(true);
  });

  it('never applies host-global evidence to another subject or workspace', () => {
    const providerDoctor = {
      inspect: jest.fn(() => providerReport({
        activeProviderName: 'host-provider',
        activeModelName: 'host-model',
        readyProviders: [{ id: 'host-provider', effectiveProviderName: 'host-provider' }],
      })),
    };
    const personalization = {
      getStatus: jest.fn(() => personalizationStatus(true)),
    };
    const adapter = new LocalOnboardingJourneyEvidenceAdapter({
      projectRoot,
      providerDoctor,
      personalization,
    });

    for (const scope of [
      { subjectId: 'another-subject', workspaceId: 'default' },
      { subjectId: 'local-user', workspaceId: 'another-workspace' },
    ]) {
      const evidence = adapter.inspect(scope);
      expect(evidence.provider.ready).toBe(false);
      expect(evidence.security.ready).toBe(false);
      expect(evidence.personalization.ready).toBe(false);
      expect(evidence.provider.blocked).not.toBe(true);
      expect(evidence.security.blocked).not.toBe(true);
      expect(evidence.personalization.blocked).not.toBe(true);
    }
    expect(providerDoctor.inspect).not.toHaveBeenCalled();
    expect(personalization.getStatus).not.toHaveBeenCalled();
  });

  it('keeps channel configuration, runtime readiness, probe health and attention distinct', () => {
    const channelHealth = {
      buildDoctorSnapshot: jest.fn((integrationId: string): IntegrationDoctorSnapshot => {
        if (integrationId === 'telegram') {
          return channelDoctor(integrationId, {
            configured: true,
            bindingStatus: 'ready',
            probeStatus: 'ok',
          });
        }
        if (integrationId === 'discord') {
          return channelDoctor(integrationId, {
            configured: true,
            bindingStatus: 'partial',
            status: 'warn',
          });
        }
        throw new Error('channel evidence unavailable');
      }),
    };
    const adapter = new LocalOnboardingJourneyEvidenceAdapter({
      projectRoot,
      providerDoctor: {
        inspect: () => providerReport({
          activeProviderName: 'local-ready',
          activeModelName: 'model-ready',
          readyProviders: [{ id: 'local-ready', effectiveProviderName: 'local-ready' }],
        }),
      },
      personalization: { getStatus: () => personalizationStatus(true) },
      channelHealth,
    });

    const evidence = adapter.inspect({ subjectId: 'local-user', workspaceId: 'default' });

    expect(evidence.channels?.configuredChannelIds).toContain('telegram');
    expect(evidence.channels?.readyChannelIds).toContain('telegram');
    expect(evidence.channels?.healthyChannelIds).toContain('telegram');
    expect(evidence.channels?.attentionChannelIds).not.toContain('telegram');
    expect(evidence.channels?.configuredChannelIds).toContain('discord');
    expect(evidence.channels?.readyChannelIds).not.toContain('discord');
    expect(evidence.channels?.healthyChannelIds).not.toContain('discord');
    expect(evidence.channels?.attentionChannelIds).toContain('discord');
    expect(evidence.channels?.attentionChannelIds).toContain('slack');
    expect(evidence.channels?.evidenceRefs).toEqual(expect.arrayContaining([
      'channel-configured:telegram',
      'channel-ready:telegram',
      'channel-probe:telegram',
      'channel-evidence-unavailable:slack',
    ]));
  });
});

function channelDoctor(
  integrationId: string,
  input: {
    configured: boolean;
    bindingStatus: 'ready' | 'partial';
    status?: 'ok' | 'warn';
    probeStatus?: 'ok';
  },
): IntegrationDoctorSnapshot {
  return {
    generatedAt: '2026-11-23T12:00:00.000Z',
    integrationId,
    label: integrationId,
    nickname: null,
    status: input.status || 'ok',
    binding: {
      kind: 'service',
      key: integrationId,
      status: input.bindingStatus,
      summary: 'Test binding evidence.',
    },
    configured: input.configured,
    selectedMode: 'api',
    enabledCapabilities: ['chat'],
    probe: input.probeStatus ? {
      generatedAt: '2026-11-23T12:00:00.000Z',
      integrationId,
      label: integrationId,
      status: input.probeStatus,
      transport: 'runtime',
      summary: 'Test probe evidence.',
      detail: 'Test probe evidence.',
      checkedTarget: null,
      httpStatus: null,
      latencyMs: null,
    } : null,
    findings: [],
    nextAction: {
      label: 'Inspect',
      command: 'integrations:doctor',
      reason: 'Test evidence.',
    },
  };
}

function providerReport(input: {
  activeProviderName: string;
  activeModelName: string;
  readyProviders: Array<{ id: string; effectiveProviderName: string }>;
}): ProviderDoctorReport {
  return {
    activeProviderName: input.activeProviderName,
    activeModelName: input.activeModelName,
    preferredZavorthBridgeModel: null,
    providers: input.readyProviders,
    readyProviders: input.readyProviders,
    pendingConfigProviders: [],
    probeProviders: [],
    profiles: [],
    recommendations: [],
  } as ProviderDoctorReport;
}

function personalizationStatus(ready: boolean): FirstRunPersonalizationStatus {
  return {
    pending: !ready,
    reasons: [],
    files: {
      identity: 'IDENTITY.md',
      soul: 'SOUL.md',
      user: 'USER.md',
      bootstrap: 'BOOTSTRAP.md',
      domain: 'DOMAIN.md',
      learningStyle: 'LEARNING-STYLE.md',
      errorHandling: 'ERROR-HANDLING.md',
      outputFormat: 'OUTPUT-FORMAT.md',
      timeAutomation: 'TIME-AUTOMATION.md',
    },
    bootstrapExists: false,
    missingUserFields: ready ? [] : ['Name'],
    identityName: ready ? 'Aegis' : null,
  };
}
