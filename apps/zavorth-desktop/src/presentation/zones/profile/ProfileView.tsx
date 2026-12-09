import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconArrowLeft,
  IconCheck,
  IconEdit,
  IconLock,
  IconPuzzle,
  IconShare2,
  IconUpload,
  IconWorld,
  IconX,
} from '@tabler/icons-react';
import { ProceduralAvatar, useTranslator } from '@zavorth/ui';
import {
  $usageCostsDashboard,
  formatCompactNumber,
  loadUsageAndCostsDashboard,
  transformHeatmapForView,
  type HeatmapDayCell,
  type HeatmapLevel,
  type HeatmapViewFilter,
} from '@/core/usage/UsageAnalyticsBus';
import {
  $userProfile,
  PROFILE_ACCENT_SWATCHES,
  PROFILE_AVATAR_SHAPES,
  PROFILE_LAYOUT_STYLES,
  syncUserProfileFromHost,
  updateUserProfile,
  type UserProfileState,
} from '@/core/profile/UserProfileStore';
import { botsStore } from '@/core/session/SessionBus';
import { openSurface } from '@/core/shell/SurfaceBus';
import { LearningAndTipsSection } from './LearningAndTipsSection';

export interface ProfileViewProps {
  readonly onNavigateBack?: () => void;
  readonly className?: string;
}

function heatCellClass(level: HeatmapLevel): string {
  switch (level) {
    case 4:
      return 'bg-zv-accent-solid';
    case 3:
      return 'bg-zv-accent-solid/75';
    case 2:
      return 'bg-zv-accent-solid/45';
    case 1:
      return 'bg-zv-accent-solid/22';
    case 0:
    default:
      return 'bg-zv-sunken/90';
  }
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  onNavigateBack,
  className = '',
}) => {
  const t = useTranslator();
  const profile = useStore($userProfile);
  const dashboard = useStore($usageCostsDashboard);
  const bots = useStore(botsStore);

  const [filter, setFilter] = useState<HeatmapViewFilter>('daily');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [draft, setDraft] = useState<UserProfileState>(profile);
  const [copiedShare, setCopiedShare] = useState(false);
  const [hoveredCell, setHoveredCell] = useState<{
    readonly cell: HeatmapDayCell;
    readonly x: number;
    readonly y: number;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void loadUsageAndCostsDashboard();
    void syncUserProfileFromHost();
  }, []);

  useEffect(() => {
    setDraft(profile);
  }, [profile]);

  const heatmap = useMemo(
    () => transformHeatmapForView(dashboard.activity.heatmap, filter),
    [dashboard.activity.heatmap, filter],
  );

  const activeShape =
    PROFILE_AVATAR_SHAPES.find((s) => s.id === profile.avatarShape) ?? PROFILE_AVATAR_SHAPES[0]!;
  const initials = (profile.displayName.trim()[0] ?? 'Z').toUpperCase();

  const handleSave = (): void => {
    updateUserProfile(draft);
    setDrawerOpen(false);
  };

  const handleTogglePrivacy = (): void => {
    updateUserProfile({ ...profile, isPrivate: !profile.isPrivate });
  };

  const handleShare = (): void => {
    const summary = `${profile.displayName} (${profile.handle}) · ${formatCompactNumber(
      dashboard.activity.metrics.totalTokens,
    )} tokens`;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(summary).catch(() => {});
    }
    setCopiedShare(true);
    window.setTimeout(() => setCopiedShare(false), 1800);
  };

  const handleMediaUpload = (event: React.ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0];
    if (!file) return;
    const isImage = file.type.startsWith('image/');
    const isVideo = file.type.startsWith('video/');
    if (!isImage && !isVideo) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setDraft((prev) => ({
          ...prev,
          avatarDataUrl: reader.result as string,
          avatarMediaKind: isVideo ? 'video' : 'image',
        }));
      }
    };
    reader.readAsDataURL(file);
  };

  const metrics = dashboard.activity.metrics;
  const insights = dashboard.activity.insights;

  const avatarNode = (
    <div
      className={`relative flex h-[76px] w-[76px] shrink-0 items-center justify-center overflow-hidden text-[28px] font-semibold text-white transition-all ${activeShape.className}`}
      style={profile.avatarDataUrl ? undefined : { backgroundColor: profile.avatarColor }}
    >
      {profile.avatarDataUrl && profile.avatarMediaKind === 'video' ? (
        <video
          src={profile.avatarDataUrl}
          autoPlay
          loop
          muted
          playsInline
          className="h-full w-full object-cover"
        />
      ) : profile.avatarDataUrl ? (
        <img src={profile.avatarDataUrl} alt={profile.displayName} className="h-full w-full object-cover" />
      ) : (
        <span>{initials}</span>
      )}
    </div>
  );

  return (
    <div
      data-testid="profile-view"
      className={`relative flex h-full w-full overflow-hidden bg-zv-canvas text-zv-primary ${className}`}
    >
      <div className="flex-1 overflow-y-auto px-6 py-5">
        <div className="mx-auto flex w-full max-w-[840px] flex-col gap-7 pb-12">
          <header className="flex items-center justify-between gap-3">
            {onNavigateBack ? (
              <button
                type="button"
                onClick={onNavigateBack}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-[12px] font-medium text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
              >
                <IconArrowLeft size={14} stroke={1.8} />
                <span>{t('action.back')}</span>
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid="profile-edit-trigger"
                onClick={() => setDrawerOpen(true)}
                className="inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
              >
                <IconEdit size={13} stroke={1.8} />
                <span>{t('bots.chat.edit')}</span>
              </button>
              <button
                type="button"
                onClick={handleTogglePrivacy}
                className="inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
              >
                {profile.isPrivate ? <IconLock size={13} stroke={1.8} /> : <IconWorld size={13} stroke={1.8} />}
                <span>{profile.isPrivate ? t('profile.visibility.private') : t('profile.visibility.public')}</span>
              </button>
              <button
                type="button"
                onClick={handleShare}
                className="inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
              >
                {copiedShare ? <IconCheck size={13} stroke={2} /> : <IconShare2 size={13} stroke={1.8} />}
                <span>{copiedShare ? t('profile.action.copied') : t('profile.action.share')}</span>
              </button>
            </div>
          </header>

          {profile.layoutStyle === 'compact' ? (
            <section className="flex items-center gap-4 px-1">
              {avatarNode}
              <div className="min-w-0 flex-1">
                <h1 className="m-0 truncate text-[21px] font-semibold tracking-tight text-zv-primary">
                  {profile.displayName}
                </h1>
                <div className="text-[12.5px] text-zv-muted">{profile.handle}</div>
                {profile.bio ? (
                  <p className="mt-1 text-[12.5px] leading-relaxed text-zv-secondary">{profile.bio}</p>
                ) : null}
              </div>
            </section>
          ) : profile.layoutStyle === 'editorial' ? (
            <section className="flex items-center justify-between gap-5 rounded-2xl border border-zv-line/80 bg-zv-surface/55 p-5">
              <div className="flex min-w-0 items-center gap-4">
                {avatarNode}
                <div className="min-w-0">
                  <h1 className="m-0 truncate text-[21px] font-semibold tracking-tight text-zv-primary">
                    {profile.displayName}
                  </h1>
                  <div className="text-[12.5px] text-zv-muted">{profile.handle}</div>
                  {profile.bio ? (
                    <p className="mt-1 max-w-[460px] text-[12.5px] leading-relaxed text-zv-secondary">
                      {profile.bio}
                    </p>
                  ) : null}
                </div>
              </div>
            </section>
          ) : (
            <section className="flex flex-col items-center gap-2.5 text-center">
              {avatarNode}
              <div className="flex flex-col items-center gap-0.5">
                <h1 className="m-0 text-[21px] font-semibold tracking-tight text-zv-primary">
                  {profile.displayName}
                </h1>
                <span className="text-[12.5px] text-zv-muted">{profile.handle}</span>
                {profile.bio ? (
                  <p className="mt-1 max-w-[440px] text-[12.5px] leading-relaxed text-zv-secondary">
                    {profile.bio}
                  </p>
                ) : null}
              </div>
            </section>
          )}

          {profile.visibility.showUsageStats ? (
            <section
              data-testid="profile-usage-stats"
              className="grid grid-cols-2 gap-4 border-y border-zv-line/65 py-4 sm:grid-cols-5"
            >
              {[
                { value: formatCompactNumber(metrics.totalTokens), label: t('blocoC.usage.metricTotalTokens') },
                { value: formatCompactNumber(metrics.peakDailyTokens), label: t('blocoC.usage.metricPeakDaily') },
                { value: metrics.longestSessionDuration || '—', label: t('blocoC.usage.metricLongestSession') },
                { value: `${metrics.maxStreakDays}d`, label: t('blocoC.usage.metricMaxStreak') },
                { value: `${metrics.currentStreakDays}d`, label: t('blocoC.usage.metricCurrentStreak') },
              ].map((stat) => (
                <div key={stat.label} className="flex flex-col items-center gap-0.5 text-center">
                  <span className="text-[15.5px] font-semibold tracking-tight text-zv-primary tabular-nums">
                    {stat.value}
                  </span>
                  <span className="text-[11px] text-zv-muted">{stat.label}</span>
                </div>
              ))}
            </section>
          ) : null}

          <section className="flex flex-col gap-2.5">
            <h2 className="m-0 text-[12.5px] font-semibold text-zv-primary">
              {t('onboarding.steps.profile.suggestedCapabilitiesLabel')}
            </h2>
            {bots.length > 0 ? (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {bots.slice(0, 3).map((bot) => (
                  <button
                    key={bot.id}
                    type="button"
                    onClick={() => openSurface('bots')}
                    className="flex items-center gap-3 rounded-xl border border-zv-line/75 bg-zv-surface/55 p-3 text-left transition-colors hover:bg-zv-hover/70 cursor-pointer"
                  >
                    <ProceduralAvatar name={bot.name} shape={bot.shape} color={bot.color} size={32} motion="idle" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[12.5px] font-medium text-zv-primary">{bot.name}</div>
                      <div className="truncate text-[11px] text-zv-muted">{bot.role || `@${bot.id}`}</div>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-zv-line/65 bg-zv-surface/40 px-6 py-7 text-center">
                <p className="m-0 text-[12.5px] text-zv-secondary">
                  {t('profile.agentsEmptyHint')}
                </p>
                <button
                  type="button"
                  onClick={() => openSurface('bots')}
                  className="inline-flex h-7 items-center rounded-lg border border-zv-line bg-zv-canvas px-3 text-[11.5px] font-medium text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
                >
                  {t('profile.exploreAgents')}
                </button>
              </div>
            )}
          </section>

          {profile.visibility.showActivityGraph ? (
            <section data-testid="profile-activity-heatmap" className="relative flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="m-0 text-[12.5px] font-semibold text-zv-primary">
                  {t('profile.tokenActivity')}
                </h2>
                <div className="inline-flex items-center gap-0.5 rounded-lg bg-zv-sunken/80 p-0.5 text-[11px]">
                  {(
                    [
                      { id: 'daily', label: t('blocoC.usage.filterDaily') },
                      { id: 'weekly', label: t('blocoC.usage.filterWeekly') },
                      { id: 'cumulative', label: t('blocoC.usage.filterCumulative') },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setFilter(item.id)}
                      className={`rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer ${
                        filter === item.id
                          ? 'bg-zv-canvas text-zv-primary shadow-xs'
                          : 'text-zv-muted hover:text-zv-primary'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-zv-line/65 bg-zv-surface/40 p-3.5">
                <div
                  className="grid w-full gap-[3px]"
                  style={{ gridTemplateColumns: `repeat(${Math.max(1, heatmap.weeks.length)}, minmax(0, 1fr))` }}
                >
                  {heatmap.weeks.map((week) => (
                    <div key={week.weekIndex} className="flex flex-col gap-[3px]">
                      {week.days.map((cell, dayIdx) => (
                        <div
                          key={cell.date || `${week.weekIndex}-${dayIdx}`}
                          onMouseEnter={(e) => {
                            const rect = e.currentTarget.getBoundingClientRect();
                            setHoveredCell({ cell, x: rect.left, y: rect.top });
                          }}
                          onMouseLeave={() => setHoveredCell(null)}
                          className={`aspect-square w-full rounded-[2px] transition-transform hover:scale-125 ${heatCellClass(
                            cell.level,
                          )}`}
                        />
                      ))}
                    </div>
                  ))}
                </div>
              </div>

              {hoveredCell ? (
                <div
                  className="pointer-events-none fixed z-50 rounded-lg border border-zv-line bg-zv-overlay px-2.5 py-1.5 text-[11px] shadow-zv-lg"
                  style={{ left: Math.max(12, hoveredCell.x - 40), top: Math.max(12, hoveredCell.y - 46) }}
                >
                  <div className="font-medium text-zv-primary">{hoveredCell.cell.date}</div>
                  <div className="text-zv-muted tabular-nums">
                    {formatCompactNumber(hoveredCell.cell.tokens)} {t('common.tokens')}
                  </div>
                </div>
              ) : null}
            </section>
          ) : null}

          {profile.visibility.showTopPlugins ? (
            <section className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <h2 className="m-0 text-[12.5px] font-semibold text-zv-primary">
                  {t('profile.topPlugins')}
                </h2>
                <button
                  type="button"
                  onClick={() => openSurface('marketplace')}
                  className="text-[11.5px] font-medium text-zv-muted hover:text-zv-primary cursor-pointer"
                >
                  {t('marketplace.hero.explore')}
                </button>
              </div>
              {dashboard.activity.topTools.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {dashboard.activity.topTools.slice(0, 8).map((tool) => (
                    <span
                      key={tool.name}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zv-line bg-zv-surface/60 px-2.5 py-1 text-[11.5px] text-zv-primary"
                    >
                      <IconPuzzle size={12.5} stroke={1.7} className="text-zv-muted" />
                      <span>{tool.name}</span>
                      <span className="font-mono text-[10.5px] text-zv-muted tabular-nums">{tool.count}</span>
                    </span>
                  ))}
                </div>
              ) : (
                <div className="flex items-center justify-center gap-2 rounded-xl border border-zv-line/65 bg-zv-surface/35 px-4 py-5 text-[12px] text-zv-muted">
                  <IconPuzzle size={14} stroke={1.7} />
                  <span>{t('profile.noPluginsYet')}</span>
                </div>
              )}
            </section>
          ) : null}

          {profile.visibility.showInsights ? (
            <section className="flex flex-col gap-2">
              <h2 className="m-0 text-[12.5px] font-semibold text-zv-primary">{t('profile.insightsHeading')}</h2>
              <div className="divide-y divide-zv-line/55 rounded-xl border border-zv-line/65 bg-zv-surface/40 px-4">
                {[
                  {
                    label: t('blocoC.usage.insightsFastMode'),
                    value: insights.fastModeUsed ? insights.fastModeSummary : t('blocoC.usage.insightsFastModeUnused'),
                  },
                  {
                    label: t('blocoC.usage.insightsReasoning'),
                    value: insights.mostUsedReasoning || t('profile.reasoningStandard'),
                  },
                  {
                    label: t('blocoC.usage.insightsSkillsExplored'),
                    value: insights.skillsExplored > 0 ? String(insights.skillsExplored) : t('blocoC.usage.insightsNone'),
                  },
                  {
                    label: t('blocoC.usage.insightsTotalSkills'),
                    value: insights.totalSkillsUsed > 0 ? String(insights.totalSkillsUsed) : t('blocoC.usage.insightsNone'),
                  },
                ].map((row) => (
                  <div key={row.label} className="flex items-center justify-between py-2.5 text-[12px]">
                    <span className="text-zv-muted">{row.label}</span>
                    <span className="font-medium text-zv-primary">{row.value}</span>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          <LearningAndTipsSection />
        </div>
      </div>

      {drawerOpen ? (
        <aside
          data-testid="profile-edit-drawer"
          className="flex h-full w-[340px] shrink-0 flex-col border-l border-zv-line bg-zv-canvas"
        >
          <header className="flex items-center justify-between border-b border-zv-line px-4 py-3">
            <h2 className="m-0 text-[13px] font-semibold text-zv-primary">
              Edit profile
            </h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setDraft(profile);
                  setDrawerOpen(false);
                }}
                className="h-7 rounded-lg px-2.5 text-[12px] font-medium text-zv-secondary hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
              >
                {t('action.cancel')}
              </button>
              <button
                type="button"
                data-testid="profile-save-button"
                onClick={handleSave}
                className="h-7 rounded-lg bg-zv-inverse-surface px-3 text-[12px] font-medium text-zv-inverse hover:bg-zv-inverse-surface-hover cursor-pointer"
              >
                {t('action.save')}
              </button>
            </div>
          </header>

          <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4">
            <div className="space-y-3">
              <span className="text-[11.5px] font-medium text-zv-secondary">
                Avatar media (Photo, GIF or Video)
              </span>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,image/gif,video/mp4,video/webm"
                onChange={handleMediaUpload}
                className="hidden"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-zv-line bg-zv-surface/60 px-2.5 text-[11.5px] font-medium text-zv-primary hover:bg-zv-hover cursor-pointer"
                >
                  <IconUpload size={13} stroke={1.8} />
                  <span>{t('profile.uploadMedia')}</span>
                </button>
                {draft.avatarDataUrl ? (
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({ ...prev, avatarDataUrl: null, avatarMediaKind: null }))
                    }
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zv-line text-zv-muted hover:text-zv-primary cursor-pointer"
                    title={t('profile.removeMedia')}
                  >
                    <IconX size={13} />
                  </button>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <span className="text-[11px] text-zv-muted">{t('profile.avatarColor')}</span>
                <div className="flex items-center gap-2">
                  {PROFILE_ACCENT_SWATCHES.map((hex) => {
                    const active = !draft.avatarDataUrl && draft.avatarColor.toLowerCase() === hex.toLowerCase();
                    return (
                      <button
                        key={hex}
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({ ...prev, avatarColor: hex, avatarDataUrl: null, avatarMediaKind: null }))
                        }
                        className={`h-6 w-6 rounded-full transition-transform hover:scale-110 cursor-pointer ${
                          active ? 'ring-2 ring-zv-primary ring-offset-2 ring-offset-zv-canvas' : ''
                        }`}
                        style={{ backgroundColor: hex }}
                        aria-label={hex}
                      />
                    );
                  })}
                  <label
                    title={t('profile.pickAnyColor')}
                    className="relative flex h-6 w-6 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-zv-line bg-zv-surface text-[10px] font-semibold text-zv-secondary hover:border-zv-line-strong"
                  >
                    <span>+</span>
                    <input
                      type="color"
                      data-testid="profile-custom-color-input"
                      value={draft.avatarColor}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          avatarColor: e.target.value,
                          avatarDataUrl: null,
                          avatarMediaKind: null,
                        }))
                      }
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    />
                  </label>
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-[11px] text-zv-muted">{t('profile.avatarShape')}</span>
                <div className="grid grid-cols-4 gap-1">
                  {PROFILE_AVATAR_SHAPES.map((shape) => {
                    const active = draft.avatarShape === shape.id;
                    return (
                      <button
                        key={shape.id}
                        type="button"
                        onClick={() => setDraft((prev) => ({ ...prev, avatarShape: shape.id }))}
                        className={`rounded-lg border px-1.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                          active
                            ? 'border-zv-line-strong bg-zv-hover text-zv-primary'
                            : 'border-zv-line/60 bg-zv-surface/40 text-zv-muted hover:text-zv-primary'
                        }`}
                      >
                        {t(`profile.shape.${shape.id}`)}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-[11px] text-zv-muted">{t('profile.profileLayout')}</span>
                <div className="grid grid-cols-3 gap-1">
                  {PROFILE_LAYOUT_STYLES.map((layout) => {
                    const active = draft.layoutStyle === layout.id;
                    return (
                      <button
                        key={layout.id}
                        type="button"
                        onClick={() => setDraft((prev) => ({ ...prev, layoutStyle: layout.id }))}
                        className={`rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                          active
                            ? 'border-zv-line-strong bg-zv-hover text-zv-primary'
                            : 'border-zv-line/60 bg-zv-surface/40 text-zv-muted hover:text-zv-primary'
                        }`}
                      >
                        {t(`profile.layout.${layout.id}`)}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="space-y-2.5 border-t border-zv-line/65 pt-4">
              <label className="block space-y-1">
                <span className="text-[11.5px] font-medium text-zv-secondary">
                  {t('profile.displayName')}
                </span>
                <input
                  type="text"
                  value={draft.displayName}
                  onChange={(e) => setDraft((prev) => ({ ...prev, displayName: e.target.value }))}
                  className="h-8 w-full rounded-lg border border-zv-line bg-zv-surface/40 px-2.5 text-[12.5px] text-zv-primary focus:border-zv-line-strong focus:outline-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11.5px] font-medium text-zv-secondary">{t('profile.handle')}</span>
                <input
                  type="text"
                  value={draft.handle}
                  onChange={(e) => setDraft((prev) => ({ ...prev, handle: e.target.value }))}
                  className="h-8 w-full rounded-lg border border-zv-line bg-zv-surface/40 px-2.5 text-[12.5px] text-zv-primary focus:border-zv-line-strong focus:outline-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11.5px] font-medium text-zv-secondary">
                  {t('profile.bioLabel')}
                </span>
                <textarea
                  rows={2}
                  value={draft.bio}
                  onChange={(e) => setDraft((prev) => ({ ...prev, bio: e.target.value }))}
                  placeholder={t('profile.bioPlaceholder')}
                  className="w-full resize-none rounded-lg border border-zv-line bg-zv-surface/40 px-2.5 py-1.5 text-[12.5px] text-zv-primary placeholder:text-zv-muted focus:border-zv-line-strong focus:outline-none"
                />
              </label>
            </div>

            <div className="space-y-2.5 border-t border-zv-line/65 pt-4">
              <div>
                <div className="text-[12px] font-semibold text-zv-primary">
                  {t('profile.whatOthersSee')}
                </div>
                <p className="m-0 mt-0.5 text-[11px] text-zv-muted">
                  {t('profile.whatOthersSeeDesc')}
                </p>
              </div>
              {(
                [
                  { key: 'showUsageStats', label: t('profile.toggle.usageStats') },
                  { key: 'showActivityGraph', label: t('profile.toggle.activityGraph') },
                  { key: 'showTopPlugins', label: t('profile.toggle.topPlugins') },
                  { key: 'showInsights', label: t('profile.toggle.insights') },
                ] as const
              ).map(({ key, label }) => {
                const enabled = draft.visibility[key];
                return (
                  <button
                    key={key}
                    type="button"
                    role="switch"
                    aria-checked={enabled}
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        visibility: { ...prev.visibility, [key]: !prev.visibility[key] },
                      }))
                    }
                    className="flex w-full items-center justify-between py-1 text-left cursor-pointer"
                  >
                    <span className="text-[12px] text-zv-primary">{label}</span>
                    <span
                      className={`inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                        enabled ? 'bg-zv-primary justify-end' : 'bg-zv-line-strong justify-start'
                      }`}
                    >
                      <span className="h-4 w-4 rounded-full bg-zv-canvas shadow-xs" />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>
      ) : null}
    </div>
  );
};
