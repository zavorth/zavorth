import { describe, expect, it } from 'vitest';

import {
  createRuntimeVoiceDictationConsent,
  type VoiceDictationConsentRuntime,
} from './voice-dictation-consent';

type FakeRuntime = {
  runtime: VoiceDictationConsentRuntime;
  accepted: string[];
};

function fakeRuntime(): FakeRuntime {
  const accepted: string[] = [];
  const records = new Map<string, { status: string; acceptedAt: string | null; revokedAt: string | null }>();

  return {
    accepted,
    runtime: {
      scopes: ['voice-capture-local', 'voice-paste-external', 'voice-mute-other-apps'],
      service: {
        getStatus: (_userId: string, scope: string) => {
          const record = records.get(scope);
          return (
            record ?? { status: 'pending', acceptedAt: null, revokedAt: null }
          );
        },
        accept: ({ userId, scope }: { userId: string; scope: string }) => {
          accepted.push(`${userId}:${scope}`);
          records.set(scope, {
            status: 'accepted',
            acceptedAt: '2026-11-07T00:00:00.000Z',
            revokedAt: null,
          });
        },
      },
    },
  };
}

describe('createRuntimeVoiceDictationConsent', () => {
  it('reports every capability the runtime knows', () => {
    const fake = fakeRuntime();
    const consent = createRuntimeVoiceDictationConsent({
      operator: 'cli-operator',
      loadRuntime: () => fake.runtime,
    });

    const readiness = consent.read();

    expect(readiness.capabilities.map((capability) => capability.scope)).toEqual([
      'voice-capture-local',
      'voice-paste-external',
      'voice-mute-other-apps',
    ]);
    expect(readiness.capabilities.every((capability) => capability.status === 'pending')).toBe(true);
  });

  it('grants one capability without touching the others', () => {
    const fake = fakeRuntime();
    const consent = createRuntimeVoiceDictationConsent({
      operator: 'cli-operator',
      loadRuntime: () => fake.runtime,
    });

    const readiness = consent.grant('voice-paste-external');

    expect(fake.accepted).toEqual(['cli-operator:voice-paste-external']);
    const byScope = new Map(
      readiness.capabilities.map((capability) => [capability.scope, capability.status]),
    );
    expect(byScope.get('voice-paste-external')).toBe('accepted');
    expect(byScope.get('voice-capture-local')).toBe('pending');
  });

  it('refuses a capability the runtime does not know', () => {
    const fake = fakeRuntime();
    const consent = createRuntimeVoiceDictationConsent({
      operator: 'cli-operator',
      loadRuntime: () => fake.runtime,
    });

    expect(() => consent.grant('voice-everything')).toThrow(/Unknown voice consent scope/);
    expect(fake.accepted).toHaveLength(0);
  });

  it('keeps the moment of the grant', () => {
    const fake = fakeRuntime();
    const consent = createRuntimeVoiceDictationConsent({
      operator: 'cli-operator',
      loadRuntime: () => fake.runtime,
    });

    const readiness = consent.grant('voice-capture-local');

    expect(readiness.capabilities[0]?.updatedAt).toBe('2026-11-07T00:00:00.000Z');
  });
});
