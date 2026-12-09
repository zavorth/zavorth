import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  IconCheck,
  IconExternalLink,
  IconPlus,
  IconRefresh,
  IconX,
} from '@tabler/icons-react';
import { BrandIcon, useTranslator, type MessageKey } from '@zavorth/ui';
import type {
  MeetingProviderId,
  MeetingProviderSetupResult,
  MeetingSessionSummary,
  MeetingSetupCheck,
} from '@zavorth/gateway-client-core';
import {
  fetchMeetingTranscript,
  listMeetingBotSessions,
  setupMeetingProvider,
} from '@/core/settings/DomainRuntimeConsumers';

export interface MeetingConnectorsSectionProps {
  readonly searchQuery?: string;
}

interface MeetingProviderCatalogItem {
  readonly id: MeetingProviderId;
  readonly label: string;
  readonly brandIcon: string;
  readonly descriptionKey: MessageKey;
  readonly version: string;
}

const MEETING_PROVIDERS: readonly MeetingProviderCatalogItem[] = [
  {
    id: 'google-meet',
    label: 'Google Meet',
    brandIcon: 'google-meet',
    descriptionKey: 'marketplace.meetings.googleMeetDesc',
    version: '2.4.0',
  },
  {
    id: 'zoom-meetings',
    label: 'Zoom Meetings',
    brandIcon: 'zoom-meetings',
    descriptionKey: 'marketplace.meetings.zoomDesc',
    version: '2.4.0',
  },
  {
    id: 'teams-meetings',
    label: 'Microsoft Teams',
    brandIcon: 'teams',
    descriptionKey: 'marketplace.meetings.teamsDesc',
    version: '2.4.0',
  },
  {
    id: 'slack-huddles',
    label: 'Slack Huddles',
    brandIcon: 'slack',
    descriptionKey: 'marketplace.meetings.slackDesc',
    version: '2.4.0',
  },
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

export const MeetingConnectorsSection: React.FC<MeetingConnectorsSectionProps> = ({
  searchQuery = '',
}) => {
  const t = useTranslator();
  const [results, setResults] = useState<Partial<Record<MeetingProviderId, MeetingProviderSetupResult>>>({});
  const [errors, setErrors] = useState<Partial<Record<MeetingProviderId, boolean>>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [selectedProvider, setSelectedProvider] = useState<MeetingProviderCatalogItem | null>(null);
  const [archivedSessions, setArchivedSessions] = useState<readonly MeetingSessionSummary[]>([]);
  const [selectedTranscript, setSelectedTranscript] = useState<string | null>(null);

  const runSetup = useCallback(async (
    providerId: MeetingProviderId,
    action: 'status' | 'open-login' | 'test',
  ) => {
    const key = `${providerId}:${action}`;
    setBusyKey(key);
    try {
      const result = await setupMeetingProvider({ providerId, action });
      if (!result) {
        setErrors((current) => ({ ...current, [providerId]: true }));
        return;
      }
      setResults((current) => ({ ...current, [providerId]: result }));
      setErrors((current) => ({ ...current, [providerId]: false }));
    } finally {
      setBusyKey((current) => (current === key ? null : current));
    }
  }, []);

  useEffect(() => {
    for (const provider of MEETING_PROVIDERS) {
      void runSetup(provider.id, 'status');
    }
  }, [runSetup]);

  useEffect(() => {
    if (!selectedProvider) return;
    setSelectedTranscript(null);
    void listMeetingBotSessions()
      .then((items) => setArchivedSessions(items))
      .catch(() => setArchivedSessions([]));
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectedProvider(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedProvider]);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredProviders = useMemo(() => {
    if (!normalizedQuery) return MEETING_PROVIDERS;
    return MEETING_PROVIDERS.filter(
      (provider) =>
        provider.label.toLowerCase().includes(normalizedQuery) ||
        provider.id.toLowerCase().includes(normalizedQuery) ||
        t(provider.descriptionKey).toLowerCase().includes(normalizedQuery) ||
        'meeting'.includes(normalizedQuery) ||
        'reuni'.includes(normalizedQuery),
    );
  }, [normalizedQuery, t]);

  if (normalizedQuery && filteredProviders.length === 0) {
    return null;
  }

  const authorDisplay = t('providers.byAuthor', { author: 'Zavorth' });
  const selectedResult = selectedProvider ? results[selectedProvider.id] : undefined;
  const selectedError = selectedProvider ? Boolean(errors[selectedProvider.id]) : false;
  const selectedPendingCheck = selectedResult?.checks.find((check) => check.state !== 'ready');
  const selectedUnavailable = selectedResult?.installationReady === false;
  const selectedReady = Boolean(selectedResult?.installationReady && selectedResult?.userReady);

  return (
    <section
      data-testid="cockpit-meeting-ops"
      aria-label={t('marketplace.meetings.title')}
      className="flex flex-col gap-3 pt-2"
    >
      {/* Matching Marketplace Section Header */}
      <div className="flex items-baseline justify-between mt-2 mb-1 gap-3">
        <div className="flex items-baseline gap-2">
          <h2 className="m-0 text-lg font-bold tracking-tight text-zv-primary">
            {t('marketplace.meetings.title')}
          </h2>
          <span className="text-sm text-zv-muted font-normal">
            ({filteredProviders.length})
          </span>
        </div>
        <span className="text-[11.5px] text-zv-muted hidden sm:inline">
          {t('marketplace.meetings.chatHint')}
        </span>
      </div>

      {/* Identical 2-Column Marketplace Connector Grid */}
      <div
        data-testid="cockpit-meeting-setup"
        className="grid grid-cols-1 md:grid-cols-2 gap-4"
      >
        {filteredProviders.map((provider, index) => {
          const result = results[provider.id];
          const isReady = Boolean(result?.installationReady && result?.userReady);
          const isBusy = busyKey?.startsWith(`${provider.id}:`) ?? false;

          return (
            <div
              key={provider.id}
              data-testid={`cockpit-meeting-setup-${provider.id}`}
              onClick={() => setSelectedProvider(provider)}
              style={{ '--zv-stagger-index': Math.min(index, 12) } as React.CSSProperties}
              className="group relative flex items-center justify-between p-5 rounded-2xl bg-zv-surface hover:bg-zv-hover border border-zv-line/35 hover:border-zv-line/70 hover:shadow-sm transition-all duration-200 cursor-pointer zv-card-elevated zv-animate-card-stagger hover:-translate-y-0.5 active:scale-[0.99] gap-4"
            >
              <div className="flex items-center gap-3.5 min-w-0 flex-1">
                <div className="shrink-0 transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-2">
                  <BrandIcon name={provider.brandIcon} size={42} />
                </div>
                <div className="min-w-0 flex flex-col flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-sm text-zv-primary truncate">
                      {provider.label}
                    </span>
                    {isReady && (
                      <span className="w-1.5 h-1.5 rounded-full bg-zv-success-solid shrink-0 zv-animate-pulse-soft" />
                    )}
                  </div>
                  <p className="m-0 text-xs text-zv-secondary line-clamp-2 mt-0.5 leading-relaxed">
                    {t(provider.descriptionKey)}
                  </p>
                  <div className="flex items-center gap-2 mt-1.5 text-[11px] text-zv-muted">
                    <span>{authorDisplay}</span>
                    <span>• v{provider.version}</span>
                  </div>
                </div>
              </div>

              <div className="shrink-0 flex items-center">
                <button
                  type="button"
                  data-testid={`cockpit-meeting-connect-${provider.id}`}
                  disabled={isBusy}
                  onClick={(event) => {
                    event.stopPropagation();
                    setSelectedProvider(provider);
                  }}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-all duration-150 active:scale-95 cursor-pointer flex items-center gap-1.5 ${
                    isReady
                      ? 'bg-zv-success-soft text-zv-success hover:opacity-90'
                      : 'bg-zv-canvas hover:bg-zv-primary hover:text-zv-canvas text-zv-primary border border-zv-line/40 hover:border-transparent shadow-xs'
                  } disabled:opacity-50`}
                >
                  {isReady ? (
                    <>
                      <IconCheck size={13} stroke={2.2} />
                      <span>{t('marketplace.connected')}</span>
                    </>
                  ) : (
                    <>
                      <IconPlus size={13} stroke={2.2} />
                      <span>{t('marketplace.connect')}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Connect / Configure Modal (Test & Login live cleanly here) */}
      {selectedProvider && (
        <div
          data-testid={`cockpit-meeting-modal-${selectedProvider.id}`}
          onClick={() => setSelectedProvider(null)}
          className="fixed inset-0 z-50 bg-zv-scrim backdrop-blur-sm flex items-center justify-center p-4 zv-animate-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={selectedProvider.label}
        >
          <div
            onClick={(event) => event.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-zv-canvas border border-zv-line shadow-2xl overflow-hidden zv-animate-modal-surface"
          >
            <div className="px-5 py-4 border-b border-zv-line flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <BrandIcon name={selectedProvider.brandIcon} size={38} />
                <div className="min-w-0">
                  <h3 className="m-0 text-sm font-semibold text-zv-primary truncate">
                    {selectedProvider.label}
                  </h3>
                  <span className="text-[11px] text-zv-muted">
                    {!selectedResult
                      ? t('cockpit.meeting.setup.unverified')
                      : selectedUnavailable
                        ? t('cockpit.meeting.setup.installationUnavailable')
                        : selectedReady
                          ? t('cockpit.meeting.setup.userReady')
                          : t('cockpit.meeting.setup.configurationRequired')}
                  </span>
                </div>
              </div>
              <button
                type="button"
                data-testid="cockpit-meeting-modal-close"
                onClick={() => setSelectedProvider(null)}
                aria-label={t('action.close')}
                className="p-1.5 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
              >
                <IconX size={15} stroke={1.8} />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <p className="m-0 text-xs leading-relaxed text-zv-secondary">
                {t(selectedProvider.descriptionKey)}
              </p>

              <div
                aria-live="polite"
                data-testid="cockpit-meeting-modal-status"
                className={`rounded-xl border px-3.5 py-3 text-xs leading-relaxed ${
                  selectedReady
                    ? 'border-zv-success/40 bg-zv-success-soft/50 text-zv-success'
                    : selectedError || selectedUnavailable
                      ? 'border-zv-danger/30 bg-zv-danger-soft/40 text-zv-danger'
                      : 'border-zv-line bg-zv-surface/70 text-zv-secondary'
                }`}
              >
                {selectedError
                  ? t('cockpit.meeting.setup.failed')
                  : selectedPendingCheck
                    ? setupGuidance(selectedPendingCheck, t)
                    : selectedResult
                      ? t('cockpit.meeting.setup.verified')
                      : t('cockpit.meeting.setup.checking')}
              </div>

              <div className="rounded-xl bg-zv-sunken/70 border border-zv-line/60 px-3.5 py-2.5 text-[11.5px] text-zv-muted leading-relaxed">
                {t('marketplace.meetings.chatHint')}
              </div>

              {archivedSessions.length > 0 && (
                <div
                  className="rounded-xl border border-zv-line/60 bg-zv-sunken/50 p-3 space-y-2"
                  data-testid="meeting-archive-list"
                >
                  <div className="text-[11.5px] font-medium text-zv-primary">
                    {t('marketplace.meetings.archiveTitle', { count: archivedSessions.length })}
                  </div>
                  <div className="max-h-32 overflow-y-auto space-y-1.5">
                    {archivedSessions.slice(0, 6).map((sess) => (
                      <button
                        key={sess.sessionId}
                        type="button"
                        onClick={() => {
                          void fetchMeetingTranscript(sess.sessionId).then((res) => {
                            const text = Array.isArray(res?.lines)
                              ? res.lines.map((line) => (line.speaker ? `${line.speaker}: ${line.text}` : line.text)).join('\n')
                              : t('marketplace.meetings.noTranscript');
                            setSelectedTranscript(text);
                          });
                        }}
                        className="w-full flex items-center justify-between gap-2 rounded-lg border border-zv-line/50 bg-zv-surface/70 hover:bg-zv-hover px-2.5 py-1.5 text-left text-[11.5px] cursor-pointer"
                      >
                        <span className="font-medium text-zv-primary truncate">
                          {sess.title || sess.sessionId}
                        </span>
                        <span className="font-mono text-[10.5px] text-zv-muted shrink-0">
                          {sess.status}
                        </span>
                      </button>
                    ))}
                  </div>
                  {selectedTranscript && (
                    <pre className="m-0 max-h-28 overflow-y-auto rounded-lg bg-zv-canvas p-2 text-[11px] font-mono text-zv-secondary whitespace-pre-wrap">
                      {selectedTranscript}
                    </pre>
                  )}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  data-testid={`cockpit-meeting-setup-test-${selectedProvider.id}`}
                  disabled={busyKey !== null}
                  onClick={() => void runSetup(selectedProvider.id, 'test')}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-zv-line bg-zv-canvas px-4 text-xs font-medium text-zv-secondary hover:bg-zv-hover hover:text-zv-primary disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <IconRefresh
                    size={13}
                    stroke={1.8}
                    className={busyKey === `${selectedProvider.id}:test` ? 'animate-spin' : ''}
                  />
                  <span>
                    {busyKey === `${selectedProvider.id}:test`
                      ? t('cockpit.meeting.setup.testing')
                      : t('cockpit.meeting.setup.test')}
                  </span>
                </button>
                <button
                  type="button"
                  data-testid={`cockpit-meeting-setup-login-${selectedProvider.id}`}
                  disabled={busyKey !== null || selectedUnavailable}
                  onClick={() => void runSetup(selectedProvider.id, 'open-login')}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-zv-primary px-4 text-xs font-semibold text-zv-canvas hover:opacity-90 disabled:opacity-45 transition-opacity cursor-pointer"
                >
                  <span>{t('cockpit.meeting.setup.openLogin')}</span>
                  <IconExternalLink size={13} stroke={1.8} />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
