import React, { useCallback, useEffect, useState } from 'react';
import {
  IconBook,
  IconCalendarEvent,
  IconCheck,
  IconCode,
  IconHeadset,
  IconInfoCircle,
  IconPencil,
  IconPlugConnected,
  IconPlus,
  IconRobot,
  IconSparkles,
  IconWand,
  IconX,
} from '@tabler/icons-react';
import { useTranslator, type BotSummary, type MessageKey } from '@zavorth/ui';
import { rendererLogger } from '../../../core/logging/rendererLogger.js';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';
import { saveBot } from '@/core/session/SessionBus';
import { openSurface } from '@/core/shell/SurfaceBus';

interface TemplateCatalogEntry {
  readonly id: string;
  readonly category: string;
  readonly channel: string;
  readonly nameKey: string;
  readonly summaryKey: string;
  readonly color: string;
  readonly shape: string;
  readonly contents: {
    readonly skills: readonly string[];
    readonly integrations: readonly string[];
    readonly automations: readonly string[];
    readonly hasInstructions: boolean;
  };
}

interface TemplateDetail {
  readonly id: string;
  readonly category: string;
  readonly color: string;
  readonly shape: string;
  readonly contents: {
    readonly instructions: string;
    readonly skills: readonly { readonly slug: string; readonly name: string; readonly description: string }[];
    readonly integrations: readonly { readonly id: string; readonly transport: string }[];
    readonly automations: readonly { readonly name: string; readonly cron: string }[];
  };
}

interface TemplateReviewPlan {
  readonly operation: string;
  readonly templateId: string;
  readonly planIntegrity: string;
  readonly creates: readonly { readonly kind: string; readonly id: string }[];
  readonly requirements: readonly { readonly kind: string; readonly owner: string; readonly key: string }[];
  readonly risks: readonly { readonly integrationId: string; readonly riskLevel: string; readonly blocked: boolean; readonly summary: string }[];
}

interface TemplateApplyResult {
  readonly ok: boolean;
  readonly agentId: string | null;
  readonly status: string;
  readonly readiness: { readonly ready: boolean; readonly requirements: readonly { readonly kind: string; readonly owner: string; readonly key: string }[] };
  readonly receipts: readonly { readonly kind: string; readonly id: string; readonly status: string; readonly detail?: string }[];
  readonly botDefinition?: { readonly id: string; readonly name: string; readonly instructions: string; readonly color: string; readonly shape: string };
  readonly error?: string;
}

function renderTemplateIcon(entry: Pick<TemplateCatalogEntry, 'id' | 'category'>): React.ReactNode {
  const key = `${entry.category}:${entry.id}`.toLowerCase();
  if (key.includes('support') || key.includes('suporte')) {
    return <IconHeadset size={17} stroke={1.6} aria-hidden="true" />;
  }
  if (key.includes('engineering') || key.includes('dev')) {
    return <IconCode size={17} stroke={1.6} aria-hidden="true" />;
  }
  if (key.includes('creative') || key.includes('criador') || key.includes('conteudo')) {
    return <IconPencil size={17} stroke={1.6} aria-hidden="true" />;
  }
  if (key.includes('learning') || key.includes('estudos') || key.includes('study')) {
    return <IconBook size={17} stroke={1.6} aria-hidden="true" />;
  }
  return <IconSparkles size={17} stroke={1.6} aria-hidden="true" />;
}

function humanizeIdentifier(rawId: string): string {
  const cleaned = rawId
    .replace(/^template[-_]/i, '')
    .replace(/[-_]+/g, ' ')
    .trim();
  if (!cleaned) return rawId;
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function formatCronHuman(cron: string, locale: string): string {
  const parts = cron.trim().split(/\s+/);
  if (parts.length !== 5) return cron;
  const [min, hour, dom, mon, dow] = parts;
  if (dom !== '*' || mon !== '*') return cron;
  const hh = hour.padStart(2, '0');
  const mm = min.padStart(2, '0');
  if (dow === '*') return `${hh}:${mm}`;
  const weekdayName = (dayIndex: number): string =>
    new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(new Date(2024, 0, 7 + dayIndex));
  if (dow === '1-5') return `${weekdayName(1)}–${weekdayName(5)}, ${hh}:${mm}`;
  const dayIndex = Number(dow);
  if (!Number.isInteger(dayIndex) || dayIndex < 0 || dayIndex > 6) return cron;
  return `${weekdayName(dayIndex)}, ${hh}:${mm}`;
}

// Prefer main-process IPC bridge in Electron (no CORS), fall back to HTTP in browser contexts.
async function templatesRequest<T>(
  channel: string,
  httpPath: string,
  init?: RequestInit,
  bridgePayload?: unknown,
): Promise<{ ok: boolean; data: T | null }> {
  const api = typeof window !== 'undefined'
    ? (window as unknown as {
        zavorthDesktop?: { ipcInvoke?: (c: string, ...args: unknown[]) => Promise<unknown> };
      }).zavorthDesktop
    : undefined;
  if (api?.ipcInvoke) {
    try {
      const body = (await api.ipcInvoke(channel, bridgePayload)) as ({ ok?: boolean } & T) | null;
      if (body && typeof body === 'object') {
        return { ok: body.ok !== false, data: body };
      }
    } catch (error) { rendererLogger.debug('Fall through to direct HTTP.', error); }
  }
  const res = await fetchGatewayHttpJson<T>(httpPath, init);
  return { ok: res.ok, data: res.data };
}

export const TemplateCatalogSection: React.FC = () => {
  const t = useTranslator();
  const [entries, setEntries] = useState<readonly TemplateCatalogEntry[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [selected, setSelected] = useState<TemplateCatalogEntry | null>(null);
  const [detail, setDetail] = useState<TemplateDetail | null>(null);
  const [plan, setPlan] = useState<TemplateReviewPlan | null>(null);
  const [loadingModal, setLoadingModal] = useState(false);
  const [showInstructions, setShowInstructions] = useState(false);
  const [agentName, setAgentName] = useState('');
  const [confirmRisk, setConfirmRisk] = useState(false);
  const [applying, setApplying] = useState(false);
  const [result, setResult] = useState<TemplateApplyResult | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [includedSkills, setIncludedSkills] = useState<ReadonlySet<string>>(new Set());
  const [includedIntegrations, setIncludedIntegrations] = useState<ReadonlySet<string>>(new Set());
  const [includedAutomations, setIncludedAutomations] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    let cancelled = false;
    void templatesRequest<{ readonly entries?: readonly TemplateCatalogEntry[] }>(
      'zavorth:templates:catalog',
      '/api/templates/catalog',
    )
      .then((res) => {
        if (cancelled) return;
        if (res.ok && Array.isArray(res.data?.entries)) {
          setEntries(res.data.entries);
        } else {
          setLoadError(true);
        }
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const close = useCallback(() => {
    setSelected(null);
    setDetail(null);
    setPlan(null);
    setResult(null);
    setShowInstructions(false);
    setActionError(null);
  }, []);

  useEffect(() => {
    if (!selected) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        close();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selected, close]);

  const openTemplate = useCallback(async (entry: TemplateCatalogEntry) => {
    setSelected(entry);
    setDetail(null);
    setPlan(null);
    setResult(null);
    setShowInstructions(false);
    setActionError(null);
    setConfirmRisk(false);
    setAgentName(t(entry.nameKey as MessageKey));
    setIncludedSkills(new Set(entry.contents.skills));
    setIncludedIntegrations(new Set(entry.contents.integrations));
    setIncludedAutomations(new Set(entry.contents.automations));
    setLoadingModal(true);

    try {
      const [detailRes, planRes] = await Promise.all([
        templatesRequest<{ readonly template?: TemplateDetail; readonly detail?: TemplateDetail }>(
          'zavorth:templates:detail',
          `/api/templates/detail?id=${encodeURIComponent(entry.id)}`,
          undefined,
          { id: entry.id },
        ).catch(() => null),
        templatesRequest<{ readonly plan?: TemplateReviewPlan }>(
          'zavorth:templates:plan',
          '/api/templates/add/plan',
          {
            method: 'POST',
            body: JSON.stringify({ id: entry.id }),
          },
          { id: entry.id },
        ).catch(() => null),
      ]);

      const resolvedDetail = detailRes?.data?.template ?? detailRes?.data?.detail ?? null;
      if (detailRes?.ok && resolvedDetail) {
        setDetail(resolvedDetail);
      }
      if (planRes?.ok && planRes.data?.plan) {
        setPlan(planRes.data.plan);
      }
    } finally {
      setLoadingModal(false);
    }
  }, [t]);

  const selectionOf = useCallback(
    (skills: ReadonlySet<string>, integrations: ReadonlySet<string>, automations: ReadonlySet<string>) => ({
      skills: [...skills],
      integrations: [...integrations],
      automations: [...automations],
    }),
    [],
  );

  const toggleIncluded = useCallback(
    async (kind: 'skills' | 'integrations' | 'automations', itemId: string) => {
      if (!selected) return;
      const nextSkills = new Set(includedSkills);
      const nextIntegrations = new Set(includedIntegrations);
      const nextAutomations = new Set(includedAutomations);
      const targets = { skills: nextSkills, integrations: nextIntegrations, automations: nextAutomations };
      const target = targets[kind];
      if (target.has(itemId)) target.delete(itemId);
      else target.add(itemId);
      setIncludedSkills(nextSkills);
      setIncludedIntegrations(nextIntegrations);
      setIncludedAutomations(nextAutomations);
      const selection = selectionOf(nextSkills, nextIntegrations, nextAutomations);
      const planRes = await templatesRequest<{ readonly plan?: TemplateReviewPlan }>(
        'zavorth:templates:plan',
        '/api/templates/add/plan',
        { method: 'POST', body: JSON.stringify({ id: selected.id, selection }) },
        { id: selected.id, selection },
      ).catch(() => null);
      if (planRes?.ok && planRes.data?.plan) {
        setPlan(planRes.data.plan);
      }
    },
    [selected, includedSkills, includedIntegrations, includedAutomations, selectionOf],
  );

  const apply = useCallback(async () => {
    if (!selected || !plan || applying) return;
    setApplying(true);
    setActionError(null);
    try {
      const applyPayload = {
        id: selected.id,
        agentName: agentName.trim() || undefined,
        planIntegrity: plan.planIntegrity,
        confirmRisk,
        selection: selectionOf(includedSkills, includedIntegrations, includedAutomations),
      };
      const res = await templatesRequest<{ readonly result?: TemplateApplyResult }>(
        'zavorth:templates:apply',
        '/api/templates/add/apply',
        {
          method: 'POST',
          body: JSON.stringify(applyPayload),
        },
        applyPayload,
      );
      const applied = res.data?.result;
      if (!applied) {
        setActionError(t('templates.section.loadError'));
        return;
      }
      setResult(applied);
      if (applied.botDefinition) {
        const bot: BotSummary = {
          id: applied.botDefinition.id,
          name: applied.botDefinition.name,
          role: t(selected.summaryKey as MessageKey),
          mandate: t(selected.summaryKey as MessageKey),
          avatar: 'sparkles',
          composition: 'specialist',
          isolationMode: 'direct',
          presence: 'active',
          color: applied.botDefinition.color,
          shape: applied.botDefinition.shape,
          agentsMd: applied.botDefinition.instructions,
        };
        saveBot(bot);
      }
    } catch {
      setActionError(t('templates.section.loadError'));
    } finally {
      setApplying(false);
    }
  }, [selected, plan, applying, agentName, confirmRisk, includedSkills, includedIntegrations, includedAutomations, selectionOf, t]);

  const receiptLabel = (status: string): string => {
    switch (status) {
      case 'added': return t('templates.section.receiptAdded');
      case 'updated': return t('templates.section.receiptUpdated');
      case 'blocked': return t('templates.section.receiptBlocked');
      default: return t('templates.section.receiptFailed');
    }
  };

  if (entries.length === 0 && !loadError) return null;

  return (
    <section className="flex flex-col gap-3 pt-2" data-testid="template-catalog-section">
      <div className="flex items-center justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex items-baseline gap-2">
            <h2 className="m-0 text-[15px] font-semibold tracking-tight text-zv-primary">
              {t('templates.section.title')}
            </h2>
            <span className="text-[12px] text-zv-muted font-normal">({entries.length})</span>
          </div>
          <p className="m-0 text-[12px] text-zv-muted">{t('templates.section.description')}</p>
        </div>
      </div>

      {loadError && <p className="text-xs text-zv-danger" role="alert">{t('templates.section.loadError')}</p>}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {entries.map((entry) => {
          const summaryMeta = [
            entry.contents.skills.length > 0
              ? `${entry.contents.skills.length} ${t('templates.section.skillsLabel').toLowerCase()}`
              : null,
            entry.contents.integrations.length > 0
              ? `${entry.contents.integrations.length} ${t('templates.section.integrationsLabel').toLowerCase()}`
              : null,
            entry.contents.automations.length > 0
              ? `${entry.contents.automations.length} ${t('templates.section.automationsLabel').toLowerCase()}`
              : null,
          ]
            .filter(Boolean)
            .join(' · ');

          return (
            <div
              key={entry.id}
              data-testid={`template-card-${entry.id}`}
              className="group flex items-start justify-between gap-3.5 rounded-2xl border border-zv-line/65 bg-zv-surface/55 p-4 hover:border-zv-line-strong hover:bg-zv-surface/85 transition-colors"
            >
              <div className="flex items-start gap-3 min-w-0">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-zv-line/60 bg-zv-sunken/70 text-zv-secondary group-hover:text-zv-primary transition-colors">
                  {renderTemplateIcon(entry)}
                </span>
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-zv-primary truncate">
                    {t(entry.nameKey as MessageKey)}
                  </div>
                  <p className="mt-1 mb-0 text-[12px] leading-relaxed text-zv-muted line-clamp-2">
                    {t(entry.summaryKey as MessageKey)}
                  </p>
                  {summaryMeta && (
                    <div className="mt-2 text-[11px] text-zv-muted/85">
                      {summaryMeta}
                    </div>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => void openTemplate(entry)}
                className="shrink-0 inline-flex items-center gap-1 rounded-full border border-zv-line/70 bg-zv-canvas/80 px-3 py-1.5 text-[11.5px] font-medium text-zv-primary hover:border-zv-line-strong hover:bg-zv-hover transition-colors cursor-pointer"
              >
                <IconPlus size={12} stroke={2} aria-hidden="true" />
                <span>{t('templates.section.apply')}</span>
              </button>
            </div>
          );
        })}
      </div>

      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={t(selected.nameKey as MessageKey)}
          data-testid={`template-detail-${selected.id}`}
          onClick={close}
        >
          <div
            className="w-full max-w-lg max-h-[86vh] flex flex-col rounded-2xl border border-zv-line/75 bg-zv-surface shadow-zv-lg overflow-hidden"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-4">
              <div className="flex items-start gap-3 min-w-0">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zv-line/65 bg-zv-sunken/80 text-zv-primary">
                  {renderTemplateIcon(selected)}
                </span>
                <div className="min-w-0">
                  <h3 className="m-0 text-[15px] font-semibold text-zv-primary tracking-tight">
                    {t(selected.nameKey as MessageKey)}
                  </h3>
                  <p className="mt-0.5 mb-0 text-[12px] leading-relaxed text-zv-muted">
                    {t(selected.summaryKey as MessageKey)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={close}
                aria-label={t('action.close')}
                data-testid="template-detail-close"
                className="rounded-lg p-1.5 text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
              >
                <IconX size={16} />
              </button>
            </div>

            <div className="overflow-y-auto px-6 pb-5 space-y-4 text-[12.5px] text-zv-primary">
              {!result && (
                <label className="block space-y-1.5">
                  <span className="text-[11.5px] font-medium text-zv-secondary">
                    {t('templates.section.agentNameLabel')}
                  </span>
                  <input
                    value={agentName}
                    onChange={(e) => setAgentName(e.target.value)}
                    className="w-full rounded-xl border border-zv-line/75 bg-zv-canvas px-3.5 py-2 text-[13px] text-zv-primary focus:border-zv-accent focus:outline-none transition-colors"
                  />
                </label>
              )}

              {loadingModal && !detail && !plan && (
                <div className="rounded-xl border border-zv-line/50 bg-zv-canvas/60 px-4 py-6 text-center text-[12px] text-zv-muted">
                  {t('common.loading')}
                </div>
              )}

              {!result && (detail || plan) && (
                <div className="rounded-xl border border-zv-line/60 bg-zv-canvas/65 divide-y divide-zv-line/40">
                  <div className="flex items-start gap-3 p-3.5">
                    <IconRobot size={15} className="mt-0.5 text-zv-muted shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="text-[12.5px] font-medium text-zv-primary">
                        {agentName.trim() || t(selected.nameKey as MessageKey)}
                      </div>
                      <div className="text-[11.5px] text-zv-muted mt-0.5">
                        {t('templates.section.instructionsLabel')}
                      </div>
                      {detail?.contents.instructions && (
                        <button
                          type="button"
                          onClick={() => setShowInstructions((prev) => !prev)}
                          className="mt-1.5 text-[11px] font-medium text-zv-secondary hover:text-zv-primary underline underline-offset-2 cursor-pointer"
                        >
                          {showInstructions ? t('action.close') : t('templates.section.instructionsLabel')}
                        </button>
                      )}
                      {showInstructions && detail?.contents.instructions && (
                        <pre className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap rounded-lg border border-zv-line/60 bg-zv-surface p-2.5 text-[11px] leading-relaxed text-zv-muted">
                          {detail.contents.instructions}
                        </pre>
                      )}
                    </div>
                  </div>

                  {(detail?.contents.skills.length ?? selected.contents.skills.length) > 0 && (
                    <div className="flex items-start gap-3 p-3.5">
                      <IconWand size={15} className="mt-0.5 text-zv-muted shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="text-[12px] font-medium text-zv-primary">
                          {t('templates.section.skillsLabel')}
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {(detail
                            ? detail.contents.skills.map((skill) => ({ id: skill.slug, label: skill.name, title: skill.description as string | undefined }))
                            : selected.contents.skills.map((slug) => ({ id: slug, label: humanizeIdentifier(slug), title: undefined as string | undefined }))
                          ).map((skill) => {
                            const included = includedSkills.has(skill.id);
                            return (
                              <button
                                key={skill.id}
                                type="button"
                                aria-pressed={included}
                                title={skill.title}
                                onClick={() => void toggleIncluded('skills', skill.id)}
                                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11.5px] transition-colors cursor-pointer ${
                                  included
                                    ? 'border-zv-line/60 bg-zv-surface text-zv-secondary hover:bg-zv-hover'
                                    : 'border-zv-line/40 bg-zv-surface/40 text-zv-muted opacity-55 line-through'
                                }`}
                              >
                                {included && <IconCheck size={11} stroke={2.2} aria-hidden="true" />}
                                <span>{skill.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}

                  {(detail?.contents.integrations.length ?? selected.contents.integrations.length) > 0 && (
                    <div className="flex items-start gap-3 p-3.5">
                      <IconPlugConnected size={15} className="mt-0.5 text-zv-muted shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="text-[12px] font-medium text-zv-primary">
                          {t('templates.section.integrationsLabel')}
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {(detail
                            ? detail.contents.integrations.map((i) => i.id)
                            : selected.contents.integrations
                          ).map((id) => {
                            const included = includedIntegrations.has(id);
                            return (
                              <button
                                key={id}
                                type="button"
                                aria-pressed={included}
                                onClick={() => void toggleIncluded('integrations', id)}
                                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11.5px] transition-colors cursor-pointer ${
                                  included
                                    ? 'border-zv-line/60 bg-zv-surface text-zv-secondary hover:bg-zv-hover'
                                    : 'border-zv-line/40 bg-zv-surface/40 text-zv-muted opacity-55 line-through'
                                }`}
                              >
                                {included && <IconCheck size={11} stroke={2.2} aria-hidden="true" />}
                                <span>{humanizeIdentifier(id)}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}

                  {(detail?.contents.automations.length ?? selected.contents.automations.length) > 0 && (
                    <div className="flex items-start gap-3 p-3.5">
                      <IconCalendarEvent size={15} className="mt-0.5 text-zv-muted shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="text-[12px] font-medium text-zv-primary">
                          {t('templates.section.automationsLabel')}
                        </div>
                        <div className="mt-1 space-y-1">
                          {detail
                            ? detail.contents.automations.map((auto) => {
                                const included = includedAutomations.has(auto.name);
                                return (
                                  <label
                                    key={auto.name}
                                    className={`flex items-center justify-between gap-2 text-[11.5px] cursor-pointer transition-opacity ${included ? 'text-zv-muted' : 'text-zv-muted opacity-55'}`}
                                  >
                                    <span className="flex items-center gap-2">
                                      <input
                                        type="checkbox"
                                        checked={included}
                                        onChange={() => void toggleIncluded('automations', auto.name)}
                                        className="mt-0.5"
                                      />
                                      <span className={included ? 'text-zv-secondary' : 'line-through'}>{auto.name}</span>
                                    </span>
                                    <span className="text-[11px]">{formatCronHuman(auto.cron, t.locale)}</span>
                                  </label>
                                );
                              })
                            : selected.contents.automations.map((name) => {
                                const included = includedAutomations.has(name);
                                return (
                                  <label key={name} className={`flex items-center gap-2 text-[11.5px] cursor-pointer transition-opacity ${included ? 'text-zv-secondary' : 'text-zv-muted opacity-55 line-through'}`}>
                                    <input
                                      type="checkbox"
                                      checked={included}
                                      onChange={() => void toggleIncluded('automations', name)}
                                      className="mt-0.5"
                                    />
                                    <span>{name}</span>
                                  </label>
                                );
                              })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {!result && plan && plan.requirements.length > 0 && (
                <div className="flex items-start gap-2.5 rounded-xl border border-zv-line/65 bg-zv-sunken/50 px-3.5 py-3 text-[11.5px] text-zv-secondary">
                  <IconInfoCircle size={15} className="mt-0.5 text-zv-muted shrink-0" />
                  <div className="space-y-1">
                    {plan.requirements.map((req) => (
                      <div key={`${req.owner}:${req.key}`}>
                        <span className="font-medium text-zv-primary">
                          {humanizeIdentifier(req.owner)}
                        </span>
                        <span className="text-zv-muted">
                          {' '}· {req.key}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {!result && plan && plan.risks.filter((r) => r.blocked).length > 0 && (
                <label className="flex items-start gap-2.5 rounded-xl border border-zv-line/65 bg-zv-canvas px-3.5 py-3 text-[12px] text-zv-secondary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmRisk}
                    onChange={(e) => setConfirmRisk(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>{t('templates.section.confirmRisk')}</span>
                </label>
              )}

              {result && (
                <div className="rounded-xl border border-zv-success/35 bg-zv-success/10 p-4 space-y-3">
                  <div className="flex items-center gap-2 text-[13px] font-semibold text-zv-primary">
                    <IconCheck size={16} className="text-zv-success" />
                    <span>{t('templates.section.appliedTitle')}</span>
                  </div>
                  <div className="space-y-1 text-[12px] text-zv-secondary">
                    {result.receipts.map((r) => (
                      <div key={`${r.kind}:${r.id}`} className="flex items-center justify-between gap-2">
                        <span>{humanizeIdentifier(r.id)}</span>
                        <span className="text-[11px] text-zv-muted">{receiptLabel(r.status)}</span>
                      </div>
                    ))}
                  </div>
                  {result.agentId && (
                    <button
                      type="button"
                      onClick={() => openSurface('bots')}
                      className="rounded-lg bg-zv-primary px-3.5 py-1.5 text-[12px] font-medium text-zv-canvas hover:opacity-90 transition-opacity cursor-pointer"
                    >
                      {t('templates.section.openBots')}
                    </button>
                  )}
                </div>
              )}

              {actionError && <p className="text-xs text-zv-danger" role="alert">{actionError}</p>}
            </div>

            {!result && (
              <div className="flex items-center justify-end gap-2 border-t border-zv-line/45 bg-zv-canvas/40 px-6 py-3.5">
                <button
                  type="button"
                  onClick={close}
                  className="rounded-lg border border-zv-line/70 bg-transparent px-3.5 py-1.5 text-[12px] font-medium text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
                >
                  {t('action.cancel')}
                </button>
                <button
                  type="button"
                  disabled={applying || !plan}
                  onClick={() => void apply()}
                  className="rounded-lg bg-zv-primary px-4 py-1.5 text-[12px] font-medium text-zv-canvas hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-45"
                >
                  {applying ? t('templates.section.applying') : t('templates.section.apply')}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
