import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { OnboardingApplicationService } from '../../../src/domain/onboarding/application/services/OnboardingApplicationService.js';
import {
  OnboardingIdempotencyConflictError,
  OnboardingRevisionConflictError,
} from '../../../src/domain/onboarding/domain/errors/OnboardingErrors.js';
import type {
  OnboardingJourneyEvidence,
  OnboardingUnifiedActionInput,
} from '../../../src/domain/onboarding/contracts/OnboardingJourneyContracts.js';
import { SUPPORTED_LOCALES } from '../../../src/i18n/localization/localeContracts.js';

const NOW = new Date('2026-11-21T12:00:00.000Z');

describe('OnboardingApplicationService unified journey', () => {
  let projectRoot: string;

  beforeEach(() => {
    projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-unified-onboarding-'));
  });

  afterEach(() => {
    fs.rmSync(projectRoot, { recursive: true, force: true });
  });

  it('resumes typed progress without treating channels as a blocker', () => {
    const service = createService(projectRoot);
    const initial = service.getUnifiedSnapshot();

    expect(initial.revision).toBe(0);
    expect(step(initial, 'installation').status).toBe('done');
    expect(step(initial, 'profile').status).toBe('pending');
    expect(step(initial, 'channels').status).toBe('deferred');

    const selected = service.executeUnifiedAction({
      action: 'select_profile',
      actionId: 'select-profile-1',
      expectedRevision: 0,
      profileId: 'developer',
    });
    const deferred = service.executeUnifiedAction({
      action: 'defer_step',
      actionId: 'defer-provider-1',
      expectedRevision: 1,
      stepId: 'provider',
    });
    const draft = service.executeUnifiedAction({
      action: 'save_draft',
      actionId: 'save-personalization-1',
      expectedRevision: 2,
      draft: {
        step: 'personalization',
        answers: {
          agentName: 'Aegis',
          userName: 'Rafa',
          primaryLanguage: 'pt-BR',
          preferredTone: 'direct',
        },
      },
    });

    expect(selected.replayed).toBe(false);
    expect(step(selected.snapshot, 'profile').status).toBe('done');
    expect(step(deferred.snapshot, 'provider').status).toBe('deferred');
    expect(step(draft.snapshot, 'personalization').status).toBe('in_progress');
    expect(draft.snapshot.drafts.personalization?.answers.primaryLanguage).toBe('pt-BR');
    expect(draft.snapshot.availableActions).toContain('save_draft');
  });

  it('replays by action id before checking a stale revision', () => {
    const service = createService(projectRoot);
    const command = {
      action: 'select_profile',
      actionId: 'same-action',
      expectedRevision: 0,
      profileId: 'creator',
    } as const;

    const applied = service.executeUnifiedAction(command);
    service.executeUnifiedAction({
      action: 'start',
      actionId: 'other-action',
      expectedRevision: 1,
      surface: 'web',
      locale: 'es',
    });
    const replayed = service.executeUnifiedAction(command);

    expect(applied.snapshot.revision).toBe(1);
    expect(replayed.replayed).toBe(true);
    expect(replayed.snapshot.revision).toBe(2);
    expect(replayed.receipt.resultingRevision).toBe(1);
    expect(step(replayed.snapshot, 'profile').status).toBe('done');
    expect(() => service.executeUnifiedAction({ ...command, profileId: 'power' })).toThrow(
      OnboardingIdempotencyConflictError,
    );
  });

  it('rejects stale revisions and invalid defer or skip targets', () => {
    const service = createService(projectRoot);
    service.executeUnifiedAction({
      action: 'start',
      actionId: 'start-1',
      expectedRevision: 0,
      surface: 'cli',
      locale: 'en',
    });

    expect(() => service.executeUnifiedAction({
      action: 'select_profile',
      actionId: 'stale-profile',
      expectedRevision: 0,
      profileId: 'personal',
    })).toThrow(OnboardingRevisionConflictError);
    expect(() => service.executeUnifiedAction({
      action: 'defer_step',
      actionId: 'defer-profile',
      expectedRevision: 1,
      stepId: 'profile',
    })).toThrow(/cannot be deferred/i);
    expect(() => service.executeUnifiedAction({
      action: 'skip_step',
      actionId: 'skip-provider',
      expectedRevision: 1,
      stepId: 'provider',
    })).toThrow(/cannot be skipped/i);
  });

  it('derives readiness from evidence rather than legacy completion or links', async () => {
    const evidence = createEvidence();
    const service = createService(projectRoot, () => evidence);
    service.linkProvider({
      provider: {
        providerId: 'legacy-linked-hint',
        modelId: 'legacy-model-hint',
        configuredAt: NOW.toISOString(),
        source: 'imported',
      },
    });
    service.complete({ profileId: 'personal' });

    const legacyOnly = service.getUnifiedSnapshot();
    expect(service.getSnapshot().completed).toBe(true);
    expect(service.getSnapshot().linkedProvider?.providerId).toBe('legacy-linked-hint');
    expect(step(legacyOnly, 'personalization').status).not.toBe('done');
    expect(step(legacyOnly, 'provider').status).not.toBe('done');
    expect(legacyOnly.status).not.toBe('ready');

    evidence.provider.ready = true;
    evidence.security.ready = true;
    evidence.personalization.ready = true;
    await service.executeUnifiedActionAsync({
      action: 'record_first_mission',
      actionId: 'mission-receipt-1',
      expectedRevision: 2,
      missionId: 'dev-repo-review',
      receiptId: 'receipt:mission:1',
    });

    const ready = service.getUnifiedSnapshot();
    expect(step(ready, 'provider').status).toBe('done');
    expect(step(ready, 'security').status).toBe('done');
    expect(step(ready, 'personalization').status).toBe('done');
    expect(step(ready, 'first-mission').status).toBe('done');
    expect(ready.status).toBe('ready');
  });

  it('treats channel skip as optional opt-out without completing provider setup', () => {
    const service = createService(projectRoot);
    const result = service.executeUnifiedAction({
      action: 'skip_step',
      actionId: 'skip-channels-1',
      expectedRevision: 0,
      stepId: 'channels',
    });

    expect(step(result.snapshot, 'channels').status).toBe('skipped');
    expect(step(result.snapshot, 'provider').status).toBe('pending');
    expect(result.snapshot.status).toBe('in_progress');
  });

  it('accepts every supported locale through state and typed actions', () => {
    const service = createService(projectRoot);
    expect(SUPPORTED_LOCALES).toHaveLength(37);

    for (const locale of SUPPORTED_LOCALES) {
      const result = service.executeUnifiedAction({
        action: 'start',
        actionId: `locale-${locale}`,
        expectedRevision: 0,
        subjectId: `subject-${locale}`,
        locale,
      });
      expect(result.snapshot.locale).toBe(locale);
    }
  });

  it('persists the maximum channel draft with compact bounded evidence', () => {
    const service = createService(projectRoot);
    const channelIds = [
      'telegram', 'discord', 'whatsapp', 'instagram', 'slack', 'signal', 'imessage', 'teams',
      'email', 'matrix', 'feishu', 'google-chat', 'irc', 'zalo', 'wecom', 'weixin',
      'yuanbao', 'sms', 'home-assistant', 'voice-call', 'google-meet', 'line', 'twitch', 'qq',
      'nextcloud-talk', 'mattermost', 'synology-chat', 'clickclack', 'nostr', 'a2a', 'ntfy', 'x',
    ];

    const result = service.executeUnifiedAction({
      action: 'save_draft',
      actionId: 'all-channels',
      expectedRevision: 0,
      draft: { step: 'channels', channelIds },
    });

    expect(result.snapshot.drafts.channels?.channelIds).toHaveLength(32);
    expect(result.receipt.evidenceRefs.length).toBeLessThanOrEqual(16);
    expect(result.snapshot.revision).toBe(1);
  });

  it('completes selected channels only from configured evidence without attention', () => {
    const evidence = createEvidence();
    evidence.channels = {
      configuredChannelIds: ['telegram'],
      readyChannelIds: ['telegram'],
      healthyChannelIds: [],
      attentionChannelIds: [],
      evidenceRefs: ['channel-configured:telegram', 'channel-ready:telegram'],
    };
    const service = createService(projectRoot, () => evidence);
    const configured = service.executeUnifiedAction({
      action: 'save_draft',
      actionId: 'channel-evidence-ready',
      expectedRevision: 0,
      draft: { step: 'channels', channelIds: ['telegram'] },
    });

    expect(step(configured.snapshot, 'channels').status).toBe('done');
    expect(configured.snapshot.channels.healthyChannelIds).toEqual([]);

    evidence.channels.attentionChannelIds = ['telegram'];
    const attention = service.getUnifiedSnapshot();
    expect(step(attention, 'channels').status).not.toBe('done');
    expect(attention.channels.attentionChannelIds).toEqual(['telegram']);
  });

  it('rejects credential-shaped material at every persisted text boundary', () => {
    const service = createService(projectRoot);
    const secret = 'sk-proj-abcdefghijklmnopqrstuvwxyz123456';
    const commands: OnboardingUnifiedActionInput[] = [
      {
        action: 'start', actionId: secret, expectedRevision: 0,
      },
      {
        action: 'start', actionId: 'secret-scope', expectedRevision: 0, subjectId: secret,
      },
      {
        action: 'save_draft', actionId: 'secret-model', expectedRevision: 0,
        draft: { step: 'provider', providerId: 'openai', modelId: secret },
      },
      {
        action: 'save_draft', actionId: 'secret-answer', expectedRevision: 0,
        draft: { step: 'personalization', answers: { userName: secret } },
      },
      {
        action: 'record_first_mission', actionId: 'secret-receipt', expectedRevision: 0,
        missionId: 'dev-repo-review', receiptId: secret,
      },
    ];

    for (const command of commands) {
      expect(() => service.executeUnifiedAction(command)).toThrow(/credential|secret/i);
    }
    expect(service.getUnifiedSnapshot().revision).toBe(0);
  });

  it('accepts only provider identifiers from the searchable catalog', () => {
    const service = createService(projectRoot);
    const selected = service.executeUnifiedAction({
      action: 'save_draft',
      actionId: 'known-provider',
      expectedRevision: 0,
      draft: { step: 'provider', providerId: 'openai', modelId: 'gpt-5' },
    });
    expect(selected.snapshot.drafts.provider).toEqual({ providerId: 'openai', modelId: 'gpt-5' });

    expect(() => service.executeUnifiedAction({
      action: 'save_draft',
      actionId: 'unknown-provider',
      expectedRevision: 1,
      draft: { step: 'provider', providerId: 'not-in-the-provider-catalog' },
    })).toThrow(/unknown provider/i);
  });

  it('canonicalizes locale aliases and rejects unsupported locales', () => {
    const service = createService(projectRoot);
    const english = service.executeUnifiedAction({
      action: 'start', actionId: 'locale-alias-en', expectedRevision: 0, locale: 'EN',
    });
    const portuguese = service.executeUnifiedAction({
      action: 'start', actionId: 'locale-alias-pt', expectedRevision: 1, locale: 'pt-BR',
    });

    expect(english.snapshot.locale).toBe('en');
    expect(portuguese.snapshot.locale).toBe('pt');
    expect(service.getSnapshot().language).toBe('pt');
    expect(() => service.executeUnifiedAction({
      action: 'start', actionId: 'locale-invalid', expectedRevision: 2, locale: 'not-a-locale',
    })).toThrow(/locale/i);
  });

  it('allows unified profile changes after legacy completion and preserves replay across reset', () => {
    const service = createService(projectRoot);
    service.complete({ profileId: 'personal' });
    const command = {
      action: 'select_profile',
      actionId: 'change-after-legacy',
      expectedRevision: 1,
      profileId: 'power',
    } as const;
    service.executeUnifiedAction(command);
    service.executeUnifiedAction({
      action: 'reset',
      actionId: 'reset-1',
      expectedRevision: 2,
    });

    const replayed = service.executeUnifiedAction(command);
    expect(replayed.replayed).toBe(true);
    expect(step(replayed.snapshot, 'profile').status).toBe('pending');
    expect(replayed.snapshot.revision).toBe(3);
  });
});

function createService(
  projectRoot: string,
  evidenceFactory: () => OnboardingJourneyEvidence = createEvidence,
): OnboardingApplicationService {
  const evidence = evidenceFactory();
  return new OnboardingApplicationService({
    projectRoot,
    now: () => NOW,
    evidence: { inspect: () => evidence },
    operations: {
      execute: async (command) => ({
        evidenceRefs: ['mission-verification:verified'],
        ...(command.action === 'record_first_mission'
          ? {
              firstMissionReceipt: {
                missionId: command.missionId,
                receiptId: command.receiptId,
              },
            }
          : {}),
      }),
    },
  });
}

function createEvidence(): OnboardingJourneyEvidence {
  return {
    provider: {
      ready: false,
      status: 'missing_auth',
      activeProvider: null,
      activeModel: null,
      readyProviderCount: 0,
      evidenceRefs: [],
    },
    security: {
      ready: false,
      activePreset: null,
      evidenceRefs: [],
    },
    personalization: {
      ready: false,
      identityName: null,
      missingFields: ['Name', 'Primary language'],
      evidenceRefs: [],
    },
  };
}

function step(
  snapshot: ReturnType<OnboardingApplicationService['getUnifiedSnapshot']>,
  id: string,
) {
  const result = snapshot.steps.find((entry) => entry.id === id);
  if (!result) throw new Error(`Missing journey step ${id}`);
  return result;
}
