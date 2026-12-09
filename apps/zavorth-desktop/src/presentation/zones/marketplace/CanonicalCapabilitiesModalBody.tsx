import React, { useEffect, useState } from 'react';
import {
  IconActivity,
  IconLink,
  IconMicrophone,
  IconMusic,
  IconPhoto,
  IconPlayerStop,
  IconSparkles,
  IconVideo,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';

type LabTab = 'media' | 'links' | 'transcription' | 'trajectory';

export const CanonicalCapabilitiesModalBody: React.FC = () => {
  const t = useTranslator();
  const [tab, setTab] = useState<LabTab>('media');

  const [modality, setModality] = useState<'image' | 'video' | 'music'>('image');
  const [mediaPrompt, setMediaPrompt] = useState('');
  const [mediaFeedback, setMediaFeedback] = useState<string | null>(null);
  const [mediaOutputUrl, setMediaOutputUrl] = useState<string | null>(null);
  const [mediaAdapters, setMediaAdapters] = useState<
    ReadonlyArray<{
      readonly id: string;
      readonly label: string;
      readonly supportedModalities: readonly string[];
      readonly isLocal: boolean;
    }>
  >([]);
  const [mediaBusy, setMediaBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchGatewayHttpJson<{
      ok?: boolean;
      adapters?: ReadonlyArray<{
        readonly id: string;
        readonly label: string;
        readonly supportedModalities: readonly string[];
        readonly isLocal: boolean;
      }>;
    }>('/api/studio/media/adapters', { method: 'GET' }).then((res) => {
      if (active && res.ok && Array.isArray(res.data?.adapters)) {
        setMediaAdapters(res.data.adapters);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const [linkUrl, setLinkUrl] = useState('');
  const [linkResult, setLinkResult] = useState<{
    readonly title: string;
    readonly description: string;
  } | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);

  const [trajectoryCards, setTrajectoryCards] = useState<
    ReadonlyArray<{
      readonly sessionId: string;
      readonly title: string;
      readonly stepCount: number;
      readonly lastStatus: string;
    }>
  >([]);
  const [trajectoryLoaded, setTrajectoryLoaded] = useState(false);

  const [activeTxId, setActiveTxId] = useState<string | null>(null);
  const [txSource, setTxSource] = useState<'microphone' | 'live-talk' | 'meeting'>('microphone');
  const [txStatus, setTxStatus] = useState<string>(() => t('mediaStudio.txReady'));

  const handleGenerateMedia = async (): Promise<void> => {
    if (!mediaPrompt.trim()) return;
    setMediaBusy(true);
    setMediaFeedback(null);
    setMediaOutputUrl(null);
    try {
      const res = await fetchGatewayHttpJson<{
        ok?: boolean;
        artifact?: { notes?: string; outputUrl?: string | null };
        error?: string;
      }>('/api/studio/media/generate', {
        method: 'POST',
        body: JSON.stringify({ modality, prompt: mediaPrompt.trim() }),
      });
      if (res.data?.artifact?.outputUrl) {
        setMediaOutputUrl(res.data.artifact.outputUrl);
      }
      setMediaFeedback(
        res.data?.artifact?.notes ||
          res.data?.error ||
          (res.ok ? t('mediaStudio.queuedMsg') : t('mediaStudio.gatewayOffline')),
      );
    } finally {
      setMediaBusy(false);
    }
  };

  const handleInspectLink = async (): Promise<void> => {
    if (!linkUrl.trim()) return;
    setLinkBusy(true);
    setLinkError(null);
    setLinkResult(null);
    try {
      const res = await fetchGatewayHttpJson<{
        ok?: boolean;
        title?: string;
        description?: string;
        error?: string | null;
      }>('/api/retrieval/link-preview', {
        method: 'POST',
        body: JSON.stringify({ url: linkUrl.trim() }),
      });
      if (res.ok && res.data?.ok) {
        setLinkResult({
          title: res.data.title || linkUrl,
          description: res.data.description || t('mediaStudio.linkExtracted'),
        });
      } else {
        setLinkError(res.data?.error || t('mediaStudio.linkError'));
      }
    } finally {
      setLinkBusy(false);
    }
  };

  const handleLoadTrajectory = async (): Promise<void> => {
    const res = await fetchGatewayHttpJson<{
      ok?: boolean;
      sessionCards?: ReadonlyArray<{
        readonly sessionId: string;
        readonly title: string;
        readonly stepCount: number;
        readonly lastStatus: string;
      }>;
    }>('/api/observability/trajectory', { method: 'GET' });
    setTrajectoryCards(res.data?.sessionCards ?? []);
    setTrajectoryLoaded(true);
  };

  const handleToggleTranscription = async (): Promise<void> => {
    if (activeTxId) {
      await fetchGatewayHttpJson('/api/transcription/sessions', {
        method: 'POST',
        body: JSON.stringify({ action: 'stop', sessionId: activeTxId }),
      });
      setActiveTxId(null);
      setTxStatus(t('mediaStudio.txStopped'));
      return;
    }
    const res = await fetchGatewayHttpJson<{
      ok?: boolean;
      session?: { id?: string };
    }>('/api/transcription/sessions', {
      method: 'POST',
      body: JSON.stringify({ source: txSource, language: 'auto' }),
    });
    if (res.ok && res.data?.session?.id) {
      setActiveTxId(res.data.session.id);
      setTxStatus(t('mediaStudio.txActive'));
    } else {
      setTxStatus(t('mediaStudio.gatewayOffline'));
    }
  };

  return (
    <div className="space-y-5" data-testid="canonical-capabilities-modal">
      <div className="flex flex-wrap items-center gap-5 border-b border-zv-line/45">
        {(
          [
            { id: 'media', label: t('mediaStudio.tabMedia') },
            { id: 'links', label: t('mediaStudio.tabLinks') },
            { id: 'transcription', label: t('mediaStudio.tabTranscription') },
            { id: 'trajectory', label: t('mediaStudio.tabHistory') },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            data-testid={`canonical-lab-tab-${item.id}`}
            onClick={() => {
              setTab(item.id);
              if (item.id === 'trajectory' && !trajectoryLoaded) {
                void handleLoadTrajectory();
              }
            }}
            className={`pb-2.5 text-[13px] font-medium border-b-2 transition-colors cursor-pointer ${
              tab === item.id
                ? 'border-zv-accent text-zv-primary'
                : 'border-transparent text-zv-muted hover:text-zv-primary'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'media' && (
        <div className="space-y-4" data-testid="canonical-media-panel">
          <p className="m-0 text-[12.5px] text-zv-muted">{t('mediaStudio.mediaDesc')}</p>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'image', label: t('mediaStudio.image'), Icon: IconPhoto },
                { id: 'video', label: t('mediaStudio.video'), Icon: IconVideo },
                { id: 'music', label: t('mediaStudio.music'), Icon: IconMusic },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setModality(id)}
                className={`inline-flex h-9 items-center justify-center gap-2 rounded-lg text-[12.5px] font-medium border transition-colors cursor-pointer ${
                  modality === id
                    ? 'border-zv-accent bg-zv-accent/12 text-zv-primary'
                    : 'border-zv-line/55 bg-zv-sunken/30 text-zv-muted hover:text-zv-primary'
                }`}
              >
                <Icon size={15} stroke={1.8} />
                <span>{label}</span>
              </button>
            ))}
          </div>
          <textarea
            rows={3}
            value={mediaPrompt}
            onChange={(e) => setMediaPrompt(e.target.value)}
            placeholder={t('mediaStudio.promptPlaceholder')}
            className="w-full rounded-xl border border-zv-line/60 bg-zv-sunken/45 px-3.5 py-2.5 text-[13px] text-zv-primary placeholder:text-zv-muted focus:outline-none focus:border-zv-accent"
          />
          <div className="flex items-center justify-between gap-3">
            <span className="text-[11.5px] text-zv-muted truncate">
              {mediaAdapters.filter((a) => a.supportedModalities.includes(modality)).length > 0
                ? mediaAdapters
                    .filter((a) => a.supportedModalities.includes(modality))
                    .map((a) => a.label)
                    .join(' · ')
                : t('mediaStudio.cardBadge')}
            </span>
            <button
              type="button"
              disabled={mediaBusy || !mediaPrompt.trim()}
              onClick={() => void handleGenerateMedia()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-zv-primary text-zv-canvas hover:opacity-90 px-4 text-[12.5px] font-medium disabled:opacity-50 cursor-pointer shrink-0"
            >
              <IconSparkles size={14} stroke={1.8} />
              <span>{mediaBusy ? t('mediaStudio.generatingBtn') : t('mediaStudio.generateBtn')}</span>
            </button>
          </div>
          {mediaFeedback && <p className="m-0 text-[12px] text-zv-secondary">{mediaFeedback}</p>}
          {mediaOutputUrl && modality === 'image' && (
            <img
              src={mediaOutputUrl}
              alt={mediaPrompt}
              className="w-full max-h-64 object-contain rounded-xl border border-zv-line/50"
            />
          )}
        </div>
      )}

      {tab === 'links' && (
        <div className="space-y-4" data-testid="canonical-links-panel">
          <p className="m-0 text-[12.5px] text-zv-muted">{t('mediaStudio.linksDesc')}</p>
          <div className="flex items-center gap-2">
            <input
              type="url"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="https://..."
              className="flex-1 h-9 rounded-lg border border-zv-line/60 bg-zv-sunken/45 px-3 text-[12.5px] text-zv-primary placeholder:text-zv-muted focus:outline-none focus:border-zv-accent"
            />
            <button
              type="button"
              disabled={linkBusy || !linkUrl.trim()}
              onClick={() => void handleInspectLink()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-zv-primary text-zv-canvas hover:opacity-90 px-4 text-[12.5px] font-medium disabled:opacity-50 cursor-pointer"
            >
              <IconLink size={14} stroke={1.8} />
              <span>{linkBusy ? t('mediaStudio.readingLinkBtn') : t('mediaStudio.readLinkBtn')}</span>
            </button>
          </div>
          {linkResult && (
            <div className="rounded-xl border border-zv-line/50 bg-zv-sunken/35 p-3.5 space-y-1">
              <div className="text-[13px] font-medium text-zv-primary">{linkResult.title}</div>
              <p className="m-0 text-[12px] text-zv-muted">{linkResult.description}</p>
            </div>
          )}
          {linkError && <p className="m-0 text-[12px] text-zv-muted">{linkError}</p>}
        </div>
      )}

      {tab === 'transcription' && (
        <div className="space-y-4" data-testid="canonical-transcription-panel">
          <p className="m-0 text-[12.5px] text-zv-muted">{t('mediaStudio.txDesc')}</p>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'microphone', label: t('mediaStudio.txMic') },
                  { id: 'live-talk', label: 'Live Talk' },
                  { id: 'meeting', label: t('mediaStudio.txMeeting') },
                ] as const
              ).map((src) => (
                <button
                  key={src.id}
                  type="button"
                  onClick={() => setTxSource(src.id)}
                  className={`h-8 px-3 rounded-lg text-[12px] font-medium border transition-colors cursor-pointer ${
                    txSource === src.id
                      ? 'border-zv-accent bg-zv-accent/12 text-zv-primary'
                      : 'border-zv-line/55 bg-zv-sunken/30 text-zv-muted hover:text-zv-primary'
                  }`}
                >
                  {src.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => void handleToggleTranscription()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-zv-primary text-zv-canvas hover:opacity-90 px-4 text-[12.5px] font-medium cursor-pointer"
            >
              {activeTxId ? (
                <>
                  <IconPlayerStop size={14} stroke={1.8} />
                  <span>{t('mediaStudio.txStopBtn')}</span>
                </>
              ) : (
                <>
                  <IconMicrophone size={14} stroke={1.8} />
                  <span>{t('mediaStudio.txStartBtn')}</span>
                </>
              )}
            </button>
          </div>
          <p className="m-0 text-[12px] text-zv-muted">{txStatus}</p>
        </div>
      )}

      {tab === 'trajectory' && (
        <div className="space-y-4" data-testid="canonical-trajectory-panel">
          <div className="flex items-center justify-between gap-3">
            <p className="m-0 text-[12.5px] text-zv-muted">{t('mediaStudio.historyDesc')}</p>
            <button
              type="button"
              onClick={() => void handleLoadTrajectory()}
              className="h-8 rounded-lg border border-zv-line/60 px-3 text-[12px] text-zv-primary hover:bg-zv-hover cursor-pointer shrink-0"
            >
              {t('mediaStudio.historyRefresh')}
            </button>
          </div>
          {trajectoryCards.length === 0 ? (
            <p className="m-0 text-[12px] text-zv-muted py-3">{t('mediaStudio.historyEmpty')}</p>
          ) : (
            <div className="divide-y divide-zv-line/40 border-t border-zv-line/40">
              {trajectoryCards.map((card) => (
                <div key={card.sessionId} className="flex items-center justify-between py-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <IconActivity size={15} className="text-zv-secondary shrink-0" />
                    <span className="text-[12.5px] font-medium text-zv-primary truncate">
                      {card.title}
                    </span>
                  </div>
                  <span className="text-[11.5px] text-zv-muted">
                    {card.stepCount} {t('mediaStudio.historySteps')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
