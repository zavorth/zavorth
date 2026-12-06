import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconArrowLeft,
  IconCheck,
  IconEdit,
  IconLock,
  IconPuzzle,
  IconShare2,
  IconSparkles,
  IconUpload,
  IconWorld,
  IconX,
} from '@tabler/icons-react';
import { ProceduralAvatar, useLocale } from '@zavorth/ui';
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
  PROFILE_AVATAR_PRESETS,
  PROFILE_AVATAR_SHAPES,
  syncUserProfileFromHost,
  updateUserProfile,
  type UserProfileState,
} from '@/core/profile/UserProfileStore';
import { botsStore } from '@/core/session/SessionBus';
import { openSurface } from '@/core/shell/SurfaceBus';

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
  const locale = useLocale();
  const isPt =
    locale.toLowerCase().startsWith('pt') ||
    (typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('pt'));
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

  const activePreset =
    PROFILE_AVATAR_PRESETS.find((p) => p.id === profile.avatarPreset) ?? PROFILE_AVATAR_PRESETS[0]!;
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
    )} tokens · ${dashboard.activity.metrics.currentStreakDays}d streak`;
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

  return (
    <div
      data-testid="profile-view"
      className={`relative flex h-full w-full overflow-hidden bg-zv-canvas text-zv-primary ${className}`}
    >
      <div className="flex-1 overflow-y-auto px-6 py-5">
        <div className="mx-auto flex w-full max-w-[880px] flex-col gap-7 pb-12">
          <header className="flex items-center justify-between gap-3">
            {onNavigateBack ? (
              <button
                type="button"
                onClick={onNavigateBack}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
              >
                <IconArrowLeft size={14} stroke={1.8} />
                <span>{isPt ? 'Voltar' : 'Back'}</span>
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="profile-edit-trigger"
                onClick={() => setDrawerOpen(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-zv-line bg-zv-surface/80 px-3 text-[12px] font-medium text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
              >
                <IconEdit size={13.5} stroke={1.8} />
                <span>{isPt ? 'Editar' : 'Edit'}</span>
              </button>
              <button
                type="button"
                onClick={handleTogglePrivacy}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-zv-line bg-zv-surface/80 px-3 text-[12px] font-medium text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
              >
                {profile.isPrivate ? <IconLock size={13.5} stroke={1.8} /> : <IconWorld size={13.5} stroke={1.8} />}
                <span>
                  {profile.isPrivate
                    ? isPt ? 'Privado' : 'Private'
                    : isPt ? 'Público' : 'Public'}
                </span>
              </button>
              <button
                type="button"
                onClick={handleShare}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-zv-line bg-zv-surface/80 px-3 text-[12px] font-medium text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
              >
                {copiedShare ? <IconCheck size={13.5} stroke={2} /> : <IconShare2 size={13.5} stroke={1.8} />}
                <span>
                  {copiedShare
                    ? isPt ? 'Copiado' : 'Copied'
                    : isPt ? 'Compartilhar' : 'Share'}
                </span>
              </button>
            </div>
          </header>

          <section className="flex flex-col items-center gap-2.5 text-center">
            <div
              className={`relative flex h-20 w-20 items-center justify-center overflow-hidden text-[30px] font-semibold text-white shadow-zv-md ring-2 ring-zv-line/60 ${activeShape.clipClass}`}
              style={
                profile.avatarDataUrl
                  ? undefined
                  : {
                      backgroundImage: `${activePreset.pattern}, ${activePreset.background}`,
                      backgroundSize: '12px 12px, cover',
                    }
              }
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
                <img
                  src={profile.avatarDataUrl}
                  alt={profile.displayName}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span>{initials}</span>
              )}
            </div>
            <div className="flex flex-col items-center gap-0.5">
              <h1 className="m-0 text-[22px] font-semibold tracking-tight text-zv-primary">
                {profile.displayName}
              </h1>
              <span className="text-[12.5px] text-zv-muted">{profile.handle}</span>
              {profile.bio ? (
                <p className="mt-1 max-w-[460px] text-[12.5px] leading-relaxed text-zv-secondary">
                  {profile.bio}
                </p>
              ) : null}
            </div>
          </section>

          {profile.visibility.showUsageStats ? (
            <section
              data-testid="profile-usage-stats"
              className="grid grid-cols-2 gap-4 border-y border-zv-line/70 py-5 sm:grid-cols-5"
            >
              {[
                { value: formatCompactNumber(metrics.totalTokens), label: isPt ? 'Total de tokens' : 'Total tokens' },
                { value: formatCompactNumber(metrics.peakDailyTokens), label: isPt ? 'Pico de tokens' : 'Peak daily tokens' },
                { value: metrics.longestSessionDuration || '—', label: isPt ? 'Tarefa mais longa' : 'Longest task' },
                { value: isPt ? `${metrics.maxStreakDays} dias` : `${metrics.maxStreakDays}d`, label: isPt ? 'Maior sequência' : 'Longest streak' },
                { value: isPt ? `${metrics.currentStreakDays} dias` : `${metrics.currentStreakDays}d`, label: isPt ? 'Sequência atual' : 'Current streak' },
              ].map((stat) => (
                <div key={stat.label} className="flex flex-col items-center gap-0.5 text-center">
                  <span className="text-[16px] font-semibold tracking-tight text-zv-primary tabular-nums">
                    {stat.value}
                  </span>
                  <span className="text-[11px] text-zv-muted">{stat.label}</span>
                </div>
              ))}
            </section>
          ) : null}

          <section className="flex flex-col gap-2.5">
            <h2 className="m-0 text-[13px] font-semibold text-zv-primary">
              {isPt ? 'Destaques' : 'Highlights'}
            </h2>
            {bots.length > 0 ? (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {bots.slice(0, 3).map((bot) => (
                  <button
                    key={bot.id}
                    type="button"
                    onClick={() => openSurface('bots')}
                    className="flex items-center gap-3 rounded-2xl border border-zv-line/80 bg-zv-surface/65 p-3 text-left transition-colors hover:bg-zv-hover/70 cursor-pointer"
                  >
                    <ProceduralAvatar name={bot.name} shape={bot.shape} color={bot.color} size={34} motion="idle" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[12.5px] font-medium text-zv-primary">{bot.name}</div>
                      <div className="truncate text-[11px] text-zv-muted">{bot.role || `@${bot.id}`}</div>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-zv-line/75 bg-zv-surface/55 px-6 py-7 text-center">
                <IconSparkles size={18} stroke={1.6} className="text-zv-muted" />
                <p className="m-0 text-[12.5px] font-medium text-zv-primary">
                  {isPt ? 'Destaque seus agentes e projetos favoritos' : 'Showcase your favorite agents and projects'}
                </p>
                <button
                  type="button"
                  onClick={() => openSurface('bots')}
                  className="mt-1 inline-flex h-7 items-center rounded-full border border-zv-line bg-zv-canvas px-3 text-[11.5px] font-medium text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
                >
                  {isPt ? 'Explorar agentes' : 'Explore agents'}
                </button>
              </div>
            )}
          </section>

          {profile.visibility.showActivityGraph ? (
            <section data-testid="profile-activity-heatmap" className="relative flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="m-0 text-[13px] font-semibold text-zv-primary">
                  {isPt ? 'Atividade de tokens' : 'Token activity'}
                </h2>
                <div className="inline-flex items-center gap-0.5 rounded-lg bg-zv-sunken/80 p-0.5 text-[11px]">
                  {(
                    [
                      { id: 'daily', label: isPt ? 'Diariamente' : 'Daily' },
                      { id: 'weekly', label: isPt ? 'Semanal' : 'Weekly' },
                      { id: 'cumulative', label: isPt ? 'Acumulado' : 'Cumulative' },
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

              <div className="rounded-2xl border border-zv-line/75 bg-zv-surface/55 p-4">
                <div
                  className="grid w-full gap-[3px]"
                  style={{ gridTemplateColumns: `repeat(${Math.max(1, heatmap.weeks.length)}, minmax(0, 1fr))` }}
                >
                  {heatmap.weeks.map((week) => (
                    <div key={week.weekIndex} className="flex flex-col gap-[3px]">
                      {week.days.map((cell) => (
                        <div
                          key={cell.date}
                          onMouseEnter={(e) => {
                            const rect = e.currentTarget.getBoundingClientRect();
                            setHoveredCell({ cell, x: rect.left, y: rect.top });
                          }}
                          onMouseLeave={() => setHoveredCell(null)}
                          className={`aspect-square w-full rounded-[2.5px] transition-transform hover:scale-125 ${heatCellClass(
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
                    {formatCompactNumber(hoveredCell.cell.tokens)} tokens
                  </div>
                </div>
              ) : null}
            </section>
          ) : null}

          {profile.visibility.showTopPlugins ? (
            <section className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <h2 className="m-0 text-[13px] font-semibold text-zv-primary">
                  {isPt ? 'Principais plugins' : 'Top plugins'}
                </h2>
                <button
                  type="button"
                  onClick={() => openSurface('marketplace')}
                  className="text-[11.5px] font-medium text-zv-accent hover:underline cursor-pointer"
                >
                  {isPt ? 'Explorar' : 'Explore'}
                </button>
              </div>
              {dashboard.activity.topTools.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {dashboard.activity.topTools.slice(0, 8).map((tool) => (
                    <span
                      key={tool.name}
                      className="inline-flex items-center gap-1.5 rounded-full border border-zv-line bg-zv-surface/80 px-3 py-1 text-[11.5px] text-zv-primary"
                    >
                      <IconPuzzle size={12.5} stroke={1.8} className="text-zv-muted" />
                      <span>{tool.name}</span>
                      <span className="font-mono text-[10.5px] text-zv-muted tabular-nums">
                        {tool.count}
                      </span>
                    </span>
                  ))}
                </div>
              ) : (
                <div className="flex items-center justify-center gap-2 rounded-2xl border border-zv-line/70 bg-zv-surface/45 px-4 py-5 text-[12px] text-zv-muted">
                  <IconPuzzle size={15} stroke={1.7} />
                  <span>{isPt ? 'Nenhum plugin usado ainda.' : 'No plugins used yet.'}</span>
                </div>
              )}
            </section>
          ) : null}

          {profile.visibility.showInsights ? (
            <section className="flex flex-col gap-2">
              <h2 className="m-0 text-[13px] font-semibold text-zv-primary">Insights</h2>
              <div className="divide-y divide-zv-line/60 rounded-2xl border border-zv-line/75 bg-zv-surface/55 px-4">
                {[
                  {
                    label: isPt ? 'Modo rápido' : 'Fast mode',
                    value: insights.fastModeUsed ? insights.fastModeSummary : isPt ? 'Não usado' : 'Not used',
                  },
                  {
                    label: isPt ? 'Raciocínio mais usado' : 'Most used reasoning',
                    value: insights.mostUsedReasoning || (isPt ? 'Padrão' : 'Standard'),
                  },
                  {
                    label: isPt ? 'Habilidades exploradas' : 'Skills explored',
                    value: insights.skillsExplored > 0 ? String(insights.skillsExplored) : isPt ? 'Nenhum' : 'None',
                  },
                  {
                    label: isPt ? 'Total de habilidades usadas' : 'Total skills used',
                    value: insights.totalSkillsUsed > 0 ? String(insights.totalSkillsUsed) : isPt ? 'Nenhum' : 'None',
                  },
                ].map((row) => (
                  <div key={row.label} className="flex items-center justify-between py-2.5 text-[12.5px]">
                    <span className="text-zv-muted">{row.label}</span>
                    <span className="font-medium text-zv-primary">{row.value}</span>
                  </div>
                ))}
              </div>
            </section>
          ) : null}
        </div>
      </div>

      {drawerOpen ? (
        <aside
          data-testid="profile-edit-drawer"
          className="flex h-full w-[350px] shrink-0 flex-col border-l border-zv-line bg-zv-surface/95 backdrop-blur-xl"
        >
          <header className="flex items-center justify-between border-b border-zv-line px-4 py-3">
            <h2 className="m-0 text-[13.5px] font-semibold text-zv-primary">
              {isPt ? 'Editar perfil' : 'Edit profile'}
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
                {isPt ? 'Cancelar' : 'Cancel'}
              </button>
              <button
                type="button"
                data-testid="profile-save-button"
                onClick={handleSave}
                className="h-7 rounded-lg bg-zv-inverse-surface px-3 text-[12px] font-medium text-zv-inverse hover:bg-zv-inverse-surface-hover cursor-pointer"
              >
                {isPt ? 'Salvar' : 'Save'}
              </button>
            </div>
          </header>

          <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4">
            <div className="space-y-3">
              <span className="text-[11.5px] font-semibold text-zv-secondary">
                {isPt ? 'Avatar (Foto, GIF ou Vídeo)' : 'Avatar (Photo, GIF or Video)'}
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
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-zv-line bg-zv-canvas px-2.5 text-[11.5px] font-medium text-zv-primary hover:bg-zv-hover cursor-pointer"
                >
                  <IconUpload size={13} stroke={1.8} />
                  <span>{isPt ? 'Enviar foto, GIF ou vídeo' : 'Upload photo, GIF or video'}</span>
                </button>
                {draft.avatarDataUrl ? (
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({ ...prev, avatarDataUrl: null, avatarMediaKind: null }))
                    }
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zv-line text-zv-muted hover:text-zv-primary cursor-pointer"
                    title={isPt ? 'Remover mídia' : 'Remove media'}
                  >
                    <IconX size={13} />
                  </button>
                ) : null}
              </div>

              <div className="flex items-center gap-2.5">
                {PROFILE_AVATAR_PRESETS.map((preset) => {
                  const selected = !draft.avatarDataUrl && draft.avatarPreset === preset.id;
                  const shapeObj =
                    PROFILE_AVATAR_SHAPES.find((s) => s.id === draft.avatarShape) ?? PROFILE_AVATAR_SHAPES[0]!;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          avatarPreset: preset.id,
                          avatarDataUrl: null,
                          avatarMediaKind: null,
                        }))
                      }
                      className={`flex h-10 w-10 items-center justify-center text-[13px] font-semibold text-white transition-transform hover:scale-105 cursor-pointer ${
                        shapeObj.clipClass
                      } ${selected ? 'ring-2 ring-zv-primary ring-offset-2 ring-offset-zv-surface' : ''}`}
                      style={{
                        backgroundImage: `${preset.pattern}, ${preset.background}`,
                        backgroundSize: '10px 10px, cover',
                      }}
                      title={preset.label}
                    >
                      {(draft.displayName.trim()[0] ?? 'Z').toUpperCase()}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5">
                {PROFILE_AVATAR_SHAPES.map((shape) => {
                  const active = draft.avatarShape === shape.id;
                  return (
                    <button
                      key={shape.id}
                      type="button"
                      onClick={() => setDraft((prev) => ({ ...prev, avatarShape: shape.id }))}
                      className={`flex-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                        active
                          ? 'border-zv-line-accent bg-zv-hover text-zv-primary'
                          : 'border-zv-line/70 bg-zv-canvas text-zv-muted hover:text-zv-primary'
                      }`}
                    >
                      {isPt ? shape.labelPt : shape.labelEn}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2.5">
              <label className="block space-y-1">
                <span className="text-[11.5px] font-medium text-zv-secondary">
                  {isPt ? 'Nome de exibição' : 'Display name'}
                </span>
                <input
                  type="text"
                  value={draft.displayName}
                  onChange={(e) => setDraft((prev) => ({ ...prev, displayName: e.target.value }))}
                  className="h-8 w-full rounded-lg border border-zv-line bg-zv-canvas px-2.5 text-[12.5px] text-zv-primary focus:border-zv-line-accent focus:outline-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11.5px] font-medium text-zv-secondary">Handle</span>
                <input
                  type="text"
                  value={draft.handle}
                  onChange={(e) => setDraft((prev) => ({ ...prev, handle: e.target.value }))}
                  className="h-8 w-full rounded-lg border border-zv-line bg-zv-canvas px-2.5 text-[12.5px] text-zv-primary focus:border-zv-line-accent focus:outline-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11.5px] font-medium text-zv-secondary">
                  {isPt ? 'Um pouco sobre você' : 'A little about you'}
                </span>
                <textarea
                  rows={2}
                  value={draft.bio}
                  onChange={(e) => setDraft((prev) => ({ ...prev, bio: e.target.value }))}
                  placeholder={isPt ? 'Descreva seu foco ou stack...' : 'Share your focus or stack...'}
                  className="w-full resize-none rounded-lg border border-zv-line bg-zv-canvas px-2.5 py-1.5 text-[12.5px] text-zv-primary placeholder:text-zv-muted focus:border-zv-line-accent focus:outline-none"
                />
              </label>
            </div>

            <div className="space-y-2.5 border-t border-zv-line pt-4">
              <div>
                <div className="text-[12px] font-semibold text-zv-primary">
                  {isPt ? 'O que outras pessoas veem' : 'What others see'}
                </div>
                <p className="m-0 mt-0.5 text-[11px] text-zv-muted">
                  {isPt
                    ? 'Escolha quais seções ficam visíveis no seu perfil.'
                    : 'Choose which sections are visible on your profile.'}
                </p>
              </div>
              {(
                [
                  { key: 'showUsageStats', label: isPt ? 'Mostrar estatísticas de uso' : 'Show usage stats' },
                  { key: 'showActivityGraph', label: isPt ? 'Mostrar gráfico de atividades' : 'Show activity graph' },
                  { key: 'showTopPlugins', label: isPt ? 'Mostrar principais plugins' : 'Show top plugins' },
                  { key: 'showInsights', label: isPt ? 'Mostrar insights' : 'Show insights' },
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
                        enabled ? 'bg-zv-accent-solid justify-end' : 'bg-zv-line-strong justify-start'
                      }`}
                    >
                      <span className="h-4 w-4 rounded-full bg-white shadow-xs" />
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
