import React, { useCallback, useEffect, useState } from 'react';
import { useTranslator } from '@zavorth/ui';
import type {
  MeetingProviderId,
  MeetingProviderSetupResult,
  MeetingSetupCheck,
} from '@zavorth/gateway-client-core';
import { setupMeetingProvider } from '@/core/settings/DomainRuntimeConsumers';

const MEETING_PROVIDERS: ReadonlyArray<{ id: MeetingProviderId; label: string }> = [
  { id: 'google-meet', label: 'Google Meet' },
  { id: 'zoom-meetings', label: 'Zoom Meetings' },
  { id: 'teams-meetings', label: 'Microsoft Teams' },
  { id: 'slack-huddles', label: 'Slack Huddles' },
];

function setupGuidance(
  check: MeetingSetupCheck,
  t: ReturnType<typeof useTranslator>,
): string {
  switch (check.id) {
    case 'runtime':
      return t('cockpit.meeting.setup.guidance.runtime');
    case 'browser':
      return t('cockpit.meeting.setup.guidance.browser');
    case 'login':
      return t('cockpit.meeting.setup.guidance.login');
    case 'microphone':
      return t('cockpit.meeting.setup.guidance.microphone');
    case 'transcription':
      return t('cockpit.meeting.setup.guidance.transcription');
    case 'realtime':
    case 'audio_bridge':
      return t('cockpit.meeting.setup.guidance.realtime');
  }
}

export const MeetingProviderSetupPanel: React.FC = () => {
  const t = useTranslator();
  const [results, setResults] = useState<Partial<Record<MeetingProviderId, MeetingProviderSetupResult>>>({});
  const [errors, setErrors] = useState<Partial<Record<MeetingProviderId, boolean>>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const runSetup = useCallback(async (
    providerId: MeetingProviderId,
    action: 'status' | 'open-login' | 'test',
  ) => {
    const busyKey = `${providerId}:${action}`;
    setBusy(busyKey);
    try {
      const result = await setupMeetingProvider({ providerId, action, mode: 'agent' });
      if (!result) {
        setErrors((current) => ({ ...current, [providerId]: true }));
        return;
      }
      setResults((current) => ({ ...current, [providerId]: result }));
      setErrors((current) => ({ ...current, [providerId]: false }));
    } finally {
      setBusy((current) => current === busyKey ? null : current);
    }
  }, []);

  useEffect(() => {
    for (const provider of MEETING_PROVIDERS) {
      void runSetup(provider.id, 'status');
    }
  }, [runSetup]);

  return (
    <section
      data-testid="cockpit-meeting-setup"
      aria-label={t('cockpit.meeting.setup.title')}
      className="space-y-2 rounded border border-[var(--zv-alias-border-subtle)] p-2.5"
    >
      <div>
        <div className="font-medium text-[var(--zv-alias-text-primary)]">
          {t('cockpit.meeting.setup.title')}
        </div>
        <p className="mt-0.5 text-[11px] text-[var(--zv-alias-text-muted)]">
          {t('cockpit.meeting.setup.description')}
        </p>
      </div>
      <div className="grid gap-2 md:grid-cols-2">
        {MEETING_PROVIDERS.map((provider) => {
          const result = results[provider.id];
          const pendingCheck = result?.checks.find((check) => check.state !== 'ready');
          const status = !result
            ? t('cockpit.meeting.setup.unverified')
            : !result.installationReady
              ? t('cockpit.meeting.setup.installationUnavailable')
              : result.userReady
                ? t('cockpit.meeting.setup.userReady')
                : result.checks.some((check) => check.state === 'configuration_required')
                  ? t('cockpit.meeting.setup.configurationRequired')
                  : t('cockpit.meeting.setup.unverified');
          return (
            <article
              key={provider.id}
              data-testid={`cockpit-meeting-setup-${provider.id}`}
              className="space-y-1.5 rounded border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-sunken)] p-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-[var(--zv-alias-text-primary)]">{provider.label}</span>
                <span className="text-[10px] text-[var(--zv-alias-text-muted)]">{status}</span>
              </div>
              <div aria-live="polite" className="min-h-4 text-[11px] text-[var(--zv-alias-text-muted)]">
                {errors[provider.id]
                  ? t('cockpit.meeting.setup.failed')
                  : pendingCheck
                    ? setupGuidance(pendingCheck, t)
                    : result
                      ? t('cockpit.meeting.setup.verified')
                      : t('cockpit.meeting.setup.checking')}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  data-testid={`cockpit-meeting-setup-test-${provider.id}`}
                  disabled={busy !== null}
                  onClick={() => void runSetup(provider.id, 'test')}
                  className="px-2 py-0.5 rounded border border-[var(--zv-alias-border-subtle)] hover:bg-[var(--zv-alias-surface-hover)] disabled:opacity-50 cursor-pointer"
                >
                  {busy === `${provider.id}:test`
                    ? t('cockpit.meeting.setup.testing')
                    : t('cockpit.meeting.setup.test')}
                </button>
                <button
                  type="button"
                  data-testid={`cockpit-meeting-setup-login-${provider.id}`}
                  disabled={busy !== null || result?.installationReady === false}
                  onClick={() => void runSetup(provider.id, 'open-login')}
                  className="px-2 py-0.5 rounded border border-[var(--zv-alias-border-subtle)] hover:bg-[var(--zv-alias-surface-hover)] disabled:opacity-50 cursor-pointer"
                >
                  {t('cockpit.meeting.setup.openLogin')}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
};
