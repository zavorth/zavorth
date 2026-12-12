import React, { useEffect, useMemo, useState } from 'react';
import {
  IconArrowUpRight,
  IconLayoutSidebarRight,
  IconWorld,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import type { MediaLightboxItem } from '@zavorth/ui/features/chat';
import { MathExpression } from '@zavorth/ui/features/chat';
import type { DesktopWidgetSpec } from '@/core/prism/contracts';
import { setDesktopWidgetState } from '@/core/prism/widgetsStore';
import {
  evaluatePrismFormula,
  parsePrismBlockTree,
  type PrismBlockNode,
} from '@/core/prism/prismBlockSchema';
import { translateAnyGenerativeUiToPrismTree } from '@/core/prism/prismAdapterRegistry';
import { allocateWholePercentages } from '@/core/prism/streamingStabilizer';
import {
  getSiteOrigin,
  openFileExternally,
  openFileInSidePanel,
  openMediaLightbox,
  openUrlExternally,
  openUrlInEmbeddedBrowser,
  useFaviconUrl,
} from '@/core/workspace/surfaceNavigationStore';
import { FileTypeIcon } from '../FileTypeIcon';

export interface PrismBlockRendererProps {
  readonly widget: DesktopWidgetSpec;
  readonly onSendIntent: (prompt: string) => void;
  readonly onOpenLightbox?: ((item: MediaLightboxItem) => void) | undefined;
}

const BADGE_TONE_CLASSES: Readonly<Record<'neutral' | 'accent' | 'success' | 'warning' | 'danger', string>> = {
  neutral: 'border-zv-line bg-zv-sunken text-zv-secondary',
  accent: 'border-zv-accent/30 bg-zv-accent/10 text-zv-accent',
  success: 'border-zv-success/30 bg-zv-success-soft text-zv-success',
  warning: 'border-zv-warning/30 bg-zv-warning-soft text-zv-warning',
  danger: 'border-zv-danger/30 bg-zv-danger-soft text-zv-danger',
};

const PrismSourcePill: React.FC<{
  readonly title: string;
  readonly url: string;
  readonly snippet?: string;
  readonly domain?: string;
}> = ({ title, url, snippet, domain }) => {
  const faviconUrl = useFaviconUrl(url);
  const origin = getSiteOrigin(url);
  const hostLabel = domain || (origin ? origin.replace(/^https?:\/\/(www\.)?/, '') : url);

  return (
    <button
      type="button"
      onClick={() => openUrlInEmbeddedBrowser(url)}
      title={url}
      className="group/src flex flex-col gap-1 rounded-xl border border-zv-line/55 bg-zv-canvas/60 px-3 py-2.5 text-left transition-colors hover:border-zv-line-strong hover:bg-zv-hover/50 cursor-pointer min-w-0"
    >
      <div className="flex items-center gap-1.5 min-w-0">
        {faviconUrl ? (
          <img src={faviconUrl} alt="" className="size-3.5 shrink-0 rounded-sm object-contain" />
        ) : (
          <IconWorld size={12} className="shrink-0 text-zv-muted" />
        )}
        <span className="truncate text-[10.5px] font-medium text-zv-muted">{hostLabel}</span>
        <IconArrowUpRight
          size={11}
          className="ml-auto shrink-0 text-zv-muted opacity-0 group-hover/src:opacity-100 transition-opacity"
        />
      </div>
      <div className="truncate text-[12px] font-medium text-zv-primary">{title}</div>
      {snippet && (
        <div className="line-clamp-2 text-[11px] leading-snug text-zv-muted">{snippet}</div>
      )}
    </button>
  );
};

const PrismLinkBlock: React.FC<{
  readonly label: string;
  readonly url: string;
  readonly description?: string;
  readonly external?: boolean;
}> = ({ label, url, external }) => {
  const faviconUrl = useFaviconUrl(url);
  const origin = getSiteOrigin(url);
  const hostLabel = origin ? origin.replace(/^https?:\/\//, '') : url;

  const handleOpen = (): void => {
    if (external) {
      void openUrlExternally(url);
      return;
    }
    openUrlInEmbeddedBrowser(url);
  };

  return (
    <button
      type="button"
      onClick={handleOpen}
      data-testid="prism-link-chip"
      className="group/link inline-flex max-w-full items-center gap-2 rounded-lg border border-zv-line bg-zv-sunken/50 px-2.5 py-1.5 text-left transition-colors hover:border-zv-line-strong hover:bg-zv-hover/70 cursor-pointer"
    >
      {faviconUrl ? (
        <img src={faviconUrl} alt="" className="size-3.5 rounded-xs shrink-0 object-contain" />
      ) : (
        <IconWorld size={13} className="text-zv-muted shrink-0" />
      )}
      <span className="truncate text-[12.5px] font-medium text-zv-primary group-hover/link:text-zv-accent transition-colors">
        {label}
      </span>
      <span className="truncate text-[11px] text-zv-muted shrink-0">{hostLabel}</span>
      <IconArrowUpRight size={12} className="text-zv-muted group-hover/link:text-zv-primary shrink-0" />
    </button>
  );
};

const PrismImageBlock: React.FC<{
  readonly src: string;
  readonly alt?: string;
  readonly title?: string;
  readonly sourceUrl?: string;
  readonly sourceTitle?: string;
  readonly onOpenLightbox?: ((item: MediaLightboxItem) => void) | undefined;
}> = ({ src, alt, title, sourceUrl, sourceTitle, onOpenLightbox }) => {
  const t = useTranslator();
  const faviconUrl = useFaviconUrl(sourceUrl);
  const origin = getSiteOrigin(sourceUrl);
  const displayOrigin = origin ? origin.replace(/^https?:\/\//, '') : undefined;

  const handleOpen = (): void => {
    const item: MediaLightboxItem = {
      src,
      alt: alt ?? title,
      name: title ?? alt,
      sourceUrl,
      sourceTitle: sourceTitle ?? displayOrigin,
      faviconUrl: faviconUrl ?? undefined,
    };
    if (onOpenLightbox) {
      onOpenLightbox(item);
    } else {
      openMediaLightbox(item);
    }
  };

  return (
    <button
      type="button"
      onClick={handleOpen}
      title={t('chat.media.openPreview')}
      className="group/img overflow-hidden rounded-xl border border-zv-line/80 bg-zv-sunken/30 cursor-zoom-in text-left"
    >
      <img
        src={src}
        alt={alt ?? title ?? ''}
        className="max-h-64 w-auto max-w-full object-contain transition-opacity duration-150 group-hover/img:opacity-95"
      />
    </button>
  );
};

const COMPACT_METRIC_SUFFIXES = new Set([
  '%', '°', '°c', '°f', 'ms', 's', 'm', 'h', 'd', 'x',
  'k', 'm', 'b', 'g', 'px', 'rem', 'em', 'vh', 'vw',
  'kb', 'mb', 'gb', 'tb', 'hz', 'khz', 'mhz', 'ghz',
]);

function formatMetricSuffix(suffix?: string): string {
  if (!suffix) return '';
  if (/^\s/.test(suffix)) return suffix;
  const trimmed = suffix.trim();
  if (!trimmed) return '';
  if (COMPACT_METRIC_SUFFIXES.has(trimmed.toLowerCase())) {
    return trimmed;
  }
  return ` ${trimmed}`;
}

function formatComputedMetric(
  value: number,
  prefix?: string,
  suffix?: string,
  decimals?: number,
): string {
  const digits = decimals !== undefined ? Math.max(0, Math.min(4, Math.floor(decimals))) : 2;
  const formatted = value.toLocaleString(undefined, {
    minimumFractionDigits: Number.isInteger(value) && decimals === undefined ? 0 : digits,
    maximumFractionDigits: digits,
  });
  return `${prefix ?? ''}${formatted}${formatMetricSuffix(suffix)}`;
}

function interpolateIntent(
  template: string,
  state: Readonly<Record<string, string | number>>,
): string {
  return template.replace(/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g, (_match, key: string) => {
    const val = state[key];
    return val !== undefined ? String(val) : '';
  });
}

function readPersistedBlockState(raw: unknown): Record<string, string | number> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  const persisted: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === 'string' || typeof value === 'number') {
      persisted[key] = value;
    }
  }
  return persisted;
}

function sameBlockState(
  left: Readonly<Record<string, string | number>>,
  right: Readonly<Record<string, string | number>>,
): boolean {
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  if (leftKeys.length !== rightKeys.length) return false;
  return leftKeys.every((key) => left[key] === right[key]);
}

export const PrismBlockRenderer: React.FC<PrismBlockRendererProps> = ({
  widget,
  onSendIntent,
  onOpenLightbox,
}) => {
  const t = useTranslator();
  const doc = useMemo(() => {
    const native = parsePrismBlockTree(widget.report);
    if (native.blocks.length > 0) return native;
    return translateAnyGenerativeUiToPrismTree(widget.report)?.document ?? native;
  }, [widget.report]);
  const [activeTabs, setActiveTabs] = useState<Record<number, string>>({});
  const [openModals, setOpenModals] = useState<Record<number, boolean>>({});
  const [state, setState] = useState<Record<string, string | number>>(() => ({
    ...doc.initialState,
    ...readPersistedBlockState(widget.state),
  }));

  useEffect(() => {
    const next = {
      ...doc.initialState,
      ...readPersistedBlockState(widget.state),
    };
    setState((previous) => (sameBlockState(previous, next) ? previous : next));
  }, [doc.initialState, widget.state]);

  const updateField = (key: string, value: string | number): void => {
    setState((prev) => {
      const next = { ...prev, [key]: value };
      setDesktopWidgetState(widget.id, { [key]: value });
      return next;
    });
  };

  const renderNode = (node: PrismBlockNode, idx: number): React.ReactNode => {
    switch (node.type) {
      case 'heading':
        return (
          <div key={idx} className="flex flex-col gap-0.5 pr-8">
            <div className="text-[14px] font-semibold text-zv-primary tracking-tight">
              {node.text}
            </div>
            {node.subtitle && (
              <div className="text-[12px] text-zv-muted">{node.subtitle}</div>
            )}
          </div>
        );

      case 'text':
        return (
          <p
            key={idx}
            className={`text-[12.5px] leading-relaxed ${
              node.tone === 'muted' ? 'text-zv-muted' : 'text-zv-secondary'
            }`}
          >
            {node.content}
          </p>
        );

      case 'divider':
        return <hr key={idx} className="border-0 border-t border-zv-line-subtle/70 my-1" />;

      case 'stack':
        return (
          <div
            key={idx}
            className={`flex gap-3 ${
              node.direction === 'horizontal' ? 'flex-row flex-wrap items-center' : 'flex-col'
            }`}
          >
            {node.children.map((child, cIdx) => renderNode(child, cIdx))}
          </div>
        );

      case 'grid':
        return (
          <div
            key={idx}
            className={`grid gap-3 ${
              node.columns === 3 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2'
            }`}
          >
            {node.children.map((child, cIdx) => renderNode(child, cIdx))}
          </div>
        );

      case 'metric': {
        let displayValue = '—';
        if (node.formula) {
          const computed = evaluatePrismFormula(node.formula, state);
          if (computed !== null) {
            displayValue = formatComputedMetric(computed, node.prefix, node.suffix, node.decimals);
          }
        } else if (node.value !== undefined) {
          displayValue = `${node.prefix ?? ''}${String(node.value)}${formatMetricSuffix(node.suffix)}`;
        }
        return (
          <div
            key={idx}
            className="flex flex-col gap-0.5 rounded-xl border border-zv-line-subtle/70 px-3.5 py-2.5"
          >
            <span className="text-[11px] text-zv-muted">{node.label}</span>
            <span className="font-mono text-xl font-semibold text-zv-primary tabular-nums">
              {displayValue}
            </span>
          </div>
        );
      }

      case 'input': {
        const rawVal = state[node.stateKey] ?? '';
        return (
          <label key={idx} className="flex flex-col gap-1">
            <span className="text-[11.5px] font-medium text-zv-secondary">{node.label}</span>
            <input
              type={node.inputType ?? 'text'}
              value={String(rawVal)}
              placeholder={node.placeholder}
              onChange={(e) => {
                const nextVal =
                  node.inputType === 'number'
                    ? e.target.value === ''
                      ? ''
                      : Number(e.target.value)
                    : e.target.value;
                updateField(node.stateKey, nextVal);
              }}
              className="w-full rounded-lg border border-zv-line bg-zv-sunken/40 px-3 py-1.5 text-[13px] text-zv-primary placeholder:text-zv-muted focus:border-zv-primary/60 focus:outline-none"
            />
          </label>
        );
      }

      case 'slider': {
        const current = Number(state[node.stateKey] ?? node.defaultValue ?? node.min);
        const safeCurrent = Number.isFinite(current) ? current : node.min;
        return (
          <div key={idx} className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[12px]">
              <span className="text-zv-secondary">{node.label}</span>
              <span className="font-mono font-medium text-zv-primary tabular-nums">
                {safeCurrent}
                {node.unit ? ` ${node.unit}` : ''}
              </span>
            </div>
            <input
              type="range"
              min={node.min}
              max={node.max}
              step={node.step ?? 1}
              value={safeCurrent}
              onChange={(e) => updateField(node.stateKey, Number(e.target.value))}
              className="w-full accent-zv-primary cursor-pointer"
            />
          </div>
        );
      }

      case 'radio-group': {
        const selected = String(state[node.stateKey] ?? '');
        return (
          <div key={idx} className="flex flex-col gap-2">
            <div className="text-[13px] font-medium text-zv-primary">{node.label}</div>
            <div
              className={
                node.layout === 'stack'
                  ? 'flex flex-col gap-2'
                  : 'flex flex-wrap items-center gap-5'
              }
            >
              {node.options.map((opt) => {
                const isChecked = selected === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateField(node.stateKey, opt.id)}
                    className="inline-flex items-center gap-2 text-[13px] text-zv-secondary hover:text-zv-primary cursor-pointer"
                  >
                    <span
                      className={`flex size-4 items-center justify-center rounded-full border transition-colors ${
                        isChecked
                          ? 'border-zv-primary bg-zv-primary'
                          : 'border-zv-line-strong bg-transparent'
                      }`}
                    >
                      {isChecked && <span className="size-1.5 rounded-full bg-zv-canvas" />}
                    </span>
                    <span className={isChecked ? 'text-zv-primary font-medium' : ''}>
                      {opt.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      }

      case 'button':
        return (
          <div key={idx} className="flex justify-end pt-1">
            <button
              type="button"
              onClick={() => {
                const prompt = node.intentPrompt
                  ? interpolateIntent(node.intentPrompt, state)
                  : `${node.label}: ${JSON.stringify(state)}`;
                onSendIntent(prompt);
              }}
              className={`rounded-lg px-3.5 py-1.5 text-[12px] font-medium transition-colors cursor-pointer ${
                node.variant === 'secondary'
                  ? 'border border-zv-line bg-transparent text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
                  : 'bg-zv-primary text-zv-canvas hover:opacity-90'
              }`}
            >
              {node.label}
            </button>
          </div>
        );

      case 'badge':
        return (
          <div key={idx} className="inline-flex">
            <span
              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-medium ${BADGE_TONE_CLASSES[node.tone ?? 'neutral']}`}
            >
              {node.text}
            </span>
          </div>
        );

      case 'link':
        return (
          <PrismLinkBlock
            key={idx}
            label={node.label}
            url={node.url}
            description={node.description}
            external={node.external}
          />
        );

      case 'file-item':
        return (
          <div
            key={idx}
            data-testid="prism-file-item"
            className="flex flex-col gap-1.5 py-1"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-2.5">
                <span className="mt-0.5 shrink-0">
                  <FileTypeIcon fileName={node.fileName ?? node.filePath} size={17} />
                </span>
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-semibold text-zv-primary">
                    {node.title}
                  </div>
                  {node.subtitle && (
                    <div className="text-[11.5px] text-zv-muted leading-snug">
                      {node.subtitle}
                    </div>
                  )}
                </div>
              </div>
              {node.badge && (
                <span className="shrink-0 rounded-full border border-zv-success/30 bg-zv-success-soft px-2 py-0.5 text-[10px] font-medium text-zv-success">
                  {node.badge}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3.5 pl-[27px] text-[12px]">
              <button
                type="button"
                data-testid="prism-file-open-external"
                onClick={() => {
                  void openFileExternally(node.filePath);
                }}
                className="inline-flex items-center gap-1 font-medium text-zv-primary underline decoration-zv-line-strong underline-offset-4 hover:text-zv-accent transition-colors cursor-pointer"
              >
                <span>{node.externalLabel ?? t('action.open')}</span>
                <IconArrowUpRight size={12} />
              </button>
              <button
                type="button"
                data-testid="prism-file-open-panel"
                onClick={() => openFileInSidePanel(node.filePath)}
                className="inline-flex items-center gap-1 text-[11.5px] text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
              >
                <IconLayoutSidebarRight size={12} />
                <span>{node.openLabel ?? t('chat.media.openInFiles')}</span>
              </button>
            </div>
          </div>
        );

      case 'image':
        return (
          <PrismImageBlock
            key={idx}
            src={node.src}
            alt={node.alt}
            title={node.title}
            sourceUrl={node.sourceUrl}
            sourceTitle={node.sourceTitle}
            onOpenLightbox={onOpenLightbox}
          />
        );

      case 'media-row': {
        const origin = getSiteOrigin(node.sourceUrl);
        const displayOrigin = origin ? origin.replace(/^https?:\/\//, '') : undefined;
        const item: MediaLightboxItem = {
          src: node.src,
          alt: node.alt ?? node.title,
          name: node.title,
          sourceUrl: node.sourceUrl,
          sourceTitle: node.sourceTitle ?? displayOrigin,
        };
        return (
          <div key={idx} data-testid="prism-media-row" className="flex flex-col gap-2.5 py-0.5">
            <div className="flex items-start gap-3.5">
              <button
                type="button"
                onClick={() => (onOpenLightbox ? onOpenLightbox(item) : openMediaLightbox(item))}
                title={t('chat.media.openPreview')}
                className="h-[76px] w-[58px] shrink-0 overflow-hidden rounded-xl border border-zv-line-subtle/60 bg-zv-sunken/40 cursor-zoom-in"
              >
                <img
                  src={node.src}
                  alt={node.alt ?? node.title}
                  loading="lazy"
                  className="size-full object-cover block"
                />
              </button>
              <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                <div className="text-[13.5px] font-semibold text-zv-primary leading-snug">
                  {node.title}
                </div>
                {node.badge && (
                  <div>
                    <span
                      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                        BADGE_TONE_CLASSES[node.badgeTone ?? 'neutral']
                      }`}
                    >
                      {node.badge}
                    </span>
                  </div>
                )}
                {node.subtitle && (
                  <div className="text-[12.5px] text-zv-secondary leading-relaxed">
                    {node.subtitle}
                  </div>
                )}
              </div>
            </div>
            {node.note && (
              <div className="text-[12.5px] text-zv-secondary leading-relaxed">
                {node.note}
              </div>
            )}
          </div>
        );
      }

      case 'tabs': {
        const selectedTabId = activeTabs[idx] ?? node.defaultTabId ?? node.tabs[0]?.id;
        const activeTab = node.tabs.find((tab) => tab.id === selectedTabId) ?? node.tabs[0];
        return (
          <div key={idx} className="flex flex-col gap-2.5" data-testid="prism-block-tabs">
            <div className="flex flex-wrap items-center gap-1 border-b border-zv-line-subtle pb-1.5" role="tablist">
              {node.tabs.map((tab) => {
                const isSelected = tab.id === activeTab?.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setActiveTabs((prev) => ({ ...prev, [idx]: tab.id }))}
                    className={`rounded-lg px-2.5 py-1 text-[12px] font-medium transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-zv-raised text-zv-primary border border-zv-line-subtle'
                        : 'text-zv-muted hover:text-zv-primary hover:bg-zv-hover'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-col gap-2.5" role="tabpanel">
              {activeTab?.children.map((child, cIdx) => renderNode(child, cIdx))}
            </div>
          </div>
        );
      }

      case 'modal': {
        const isOpen = openModals[idx] === true;
        return (
          <div key={idx} className="flex flex-col gap-2" data-testid="prism-block-modal">
            <button
              type="button"
              onClick={() => setOpenModals((prev) => ({ ...prev, [idx]: !isOpen }))}
              className="self-start rounded-lg border border-zv-line bg-zv-raised px-3 py-1.5 text-[12px] font-medium text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
            >
              {node.triggerLabel}
            </button>
            {isOpen && (
              <div
                role="dialog"
                aria-label={node.title}
                className="rounded-xl border border-zv-line bg-zv-overlay p-3.5 shadow-zv-lg flex flex-col gap-2.5"
              >
                <div className="flex items-center justify-between gap-2 border-b border-zv-line-subtle pb-2">
                  <span className="text-[13px] font-semibold text-zv-primary">{node.title}</span>
                  <button
                    type="button"
                    onClick={() => setOpenModals((prev) => ({ ...prev, [idx]: false }))}
                    className="rounded-md px-2 py-0.5 text-[11px] text-zv-muted hover:text-zv-primary hover:bg-zv-hover cursor-pointer"
                  >
                    {t('action.close')}
                  </button>
                </div>
                <div className="flex flex-col gap-2.5">
                  {node.children.map((child, cIdx) => renderNode(child, cIdx))}
                </div>
              </div>
            )}
          </div>
        );
      }

      case 'date-input': {
        const value = String(state[node.stateKey] ?? node.defaultValue ?? '');
        return (
          <label key={idx} className="flex flex-col gap-1.5">
            <span className="text-[12px] font-medium text-zv-secondary">{node.label}</span>
            <input
              type="date"
              value={value}
              min={node.min}
              max={node.max}
              onChange={(event) => updateField(node.stateKey, event.target.value)}
              className="rounded-lg border border-zv-line bg-zv-sunken px-2.5 py-1.5 text-[12.5px] text-zv-primary focus:outline-none focus:border-zv-line-strong"
            />
          </label>
        );
      }

      case 'checkbox': {
        const checked = Boolean(Number(state[node.stateKey] ?? (node.defaultChecked ? 1 : 0)));
        return (
          <label key={idx} className="inline-flex items-center gap-2 text-[12.5px] text-zv-secondary cursor-pointer select-none">
            <input
              type="checkbox"
              checked={checked}
              onChange={(event) => updateField(node.stateKey, event.target.checked ? 1 : 0)}
              className="size-4 rounded border border-zv-line-strong accent-zv-accent cursor-pointer"
            />
            <span className={checked ? 'text-zv-primary font-medium' : ''}>{node.label}</span>
          </label>
        );
      }

      case 'breakdown': {
        const partValues = node.parts.map((part) => {
          const raw = state[`${node.stateKey}.${part.key}`];
          const num = Number(raw);
          return Number.isFinite(num) ? num : part.value;
        });
        const total = partValues.reduce((acc, v) => acc + v, 0);
        const percents = allocateWholePercentages(partValues);
        const updatePart = (partKey: string, nextValue: number): void => {
          const safeVal = Number.isFinite(nextValue) ? nextValue : 0;
          setState((prev) => {
            const next = { ...prev, [`${node.stateKey}.${partKey}`]: safeVal };
            const nextTotal = node.parts.reduce((acc, p) => {
              const v = p.key === partKey ? safeVal : Number(next[`${node.stateKey}.${p.key}`] ?? p.value);
              return acc + (Number.isFinite(v) ? v : 0);
            }, 0);
            next[node.stateKey] = nextTotal;
            setDesktopWidgetState(widget.id, next);
            return next;
          });
        };
        return (
          <div
            key={idx}
            data-testid="prism-block-breakdown"
            className="rounded-xl border border-zv-line-subtle bg-zv-sunken/50 p-3 flex flex-col gap-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-semibold text-zv-primary">
                {node.title ?? node.stateKey}
              </span>
              <span className="font-mono text-[12.5px] font-semibold text-zv-primary tabular-nums">
                {node.unit ? `${total} ${node.unit}` : total}
              </span>
            </div>
            <div className="flex flex-col gap-2.5">
              {node.parts.map((part, pIdx) => {
                const val = partValues[pIdx];
                const pct = percents[pIdx];
                return (
                  <div key={part.key} className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2 text-[11.5px]">
                      <span className="text-zv-secondary font-medium truncate">{part.label}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="rounded-full border border-zv-line-subtle bg-zv-raised px-1.5 py-0.5 font-mono text-[10px] text-zv-muted tabular-nums">
                          {`${pct}%`}
                        </span>
                        <input
                          type="number"
                          aria-label={part.label}
                          value={val}
                          min={part.min ?? 0}
                          max={part.max}
                          step={part.step ?? 1}
                          onChange={(e) => updatePart(part.key, Number(e.target.value))}
                          className="w-20 rounded-md border border-zv-line bg-zv-canvas px-2 py-0.5 text-right font-mono text-[11.5px] text-zv-primary tabular-nums"
                        />
                      </div>
                    </div>
                    <input
                      type="range"
                      aria-label={`${part.label} slider`}
                      value={val}
                      min={part.min ?? 0}
                      max={part.max ?? Math.max(100, val * 2)}
                      step={part.step ?? 1}
                      onChange={(e) => updatePart(part.key, Number(e.target.value))}
                      className="w-full accent-zv-accent cursor-pointer"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        );
      }

      case 'media-gallery': {
        const visible = node.items.slice(0, 3);
        const isBento = visible.length >= 3;
        const extra = node.items.length > 3 ? node.items.length - 3 : 0;
        const galleryItems: MediaLightboxItem[] = node.items.map((entry) => {
          const origin = getSiteOrigin(entry.sourceUrl);
          return {
            src: entry.src,
            alt: entry.alt ?? entry.title,
            name: entry.title ?? entry.alt,
            sourceUrl: entry.sourceUrl,
            sourceTitle: entry.sourceTitle ?? (origin ? origin.replace(/^https?:\/\//, '') : undefined),
          };
        });
        const gridClass = isBento
          ? 'grid-cols-[1.35fr_1fr] max-w-[540px]'
          : visible.length === 2
          ? 'grid-cols-2 max-w-[440px]'
          : 'grid-cols-1 max-w-[320px]';
        return (
          <div
            key={idx}
            data-testid="prism-media-gallery"
            className={`grid ${gridClass} gap-1.5 rounded-2xl overflow-hidden`}
          >
            {visible.map((entry, tileIdx) => {
              const item = galleryItems[tileIdx]!;
              const spanClass =
                isBento && tileIdx === 0
                  ? 'row-span-2 h-[208px]'
                  : isBento
                  ? 'h-[101px]'
                  : 'h-[148px]';
              return (
                <button
                  key={`${entry.src}-${tileIdx}`}
                  type="button"
                  onClick={() => {
                    const payload: MediaLightboxItem = { ...item, galleryItems };
                    if (onOpenLightbox) {
                      onOpenLightbox(payload);
                    } else {
                      openMediaLightbox(payload);
                    }
                  }}
                  title={t('chat.media.openPreview')}
                  className={`group/tile relative ${spanClass} w-full overflow-hidden rounded-xl border border-zv-line-subtle/60 bg-zv-sunken/40 cursor-zoom-in`}
                >
                  <img
                    src={entry.src}
                    alt={entry.alt ?? entry.title ?? ''}
                    loading="lazy"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                    className="size-full object-cover transition-transform duration-200 group-hover/tile:scale-[1.03] block"
                  />
                  {tileIdx === visible.length - 1 && extra > 0 && (
                    <span className="absolute bottom-2 right-2 rounded-full border border-zv-line-subtle bg-zv-surface/85 px-2 py-0.5 text-[11px] font-semibold text-zv-primary backdrop-blur-sm">
                      {`+${extra}`}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        );
      }

      case 'math': {
        const expr = node.expression.replace(/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g, (match, key: string) =>
          key in state ? String(state[key]) : match,
        );
        return (
          <div key={idx} className="flex flex-col gap-1" data-testid="native-prism-math">
            <MathExpression expression={expr} display={node.displayMode !== false} />
            {node.caption && (
              <span className="text-center text-[11px] text-zv-muted">{node.caption}</span>
            )}
          </div>
        );
      }

      case 'sources':
        return (
          <div key={idx} className="flex flex-col gap-2" data-testid="native-prism-sources">
            {node.label && (
              <span className="text-[11px] font-medium uppercase tracking-wider text-zv-muted">
                {node.label}
              </span>
            )}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {node.items.map((srcItem, sIdx) => (
                <PrismSourcePill
                  key={`${srcItem.url}-${sIdx}`}
                  title={srcItem.title}
                  url={srcItem.url}
                  snippet={srcItem.snippet}
                  domain={srcItem.domain}
                />
              ))}
            </div>
          </div>
        );

      case 'audio':
        return (
          <div
            key={idx}
            data-testid="native-prism-audio"
            className="flex flex-col gap-2 rounded-xl border border-zv-line/60 bg-zv-canvas/60 px-3.5 py-3"
          >
            {(node.title || node.caption) && (
              <div className="flex flex-col gap-0.5">
                {node.title && (
                  <span className="text-[12.5px] font-medium text-zv-primary">{node.title}</span>
                )}
                {node.caption && (
                  <span className="text-[11px] text-zv-muted">{node.caption}</span>
                )}
              </div>
            )}
            <audio controls src={node.src} className="h-9 w-full" preload="metadata" />
          </div>
        );

      case 'video':
        return (
          <div
            key={idx}
            data-testid="native-prism-video"
            className="flex flex-col gap-1.5 overflow-hidden rounded-xl border border-zv-line/60 bg-zv-canvas/60"
          >
            <video
              controls
              src={node.src}
              poster={node.poster}
              preload="metadata"
              className="max-h-80 w-full bg-black/80 object-contain"
            />
            {(node.title || node.caption) && (
              <div className="px-3.5 pb-2.5 pt-1 flex flex-col gap-0.5">
                {node.title && (
                  <span className="text-[12.5px] font-medium text-zv-primary">{node.title}</span>
                )}
                {node.caption && (
                  <span className="text-[11px] text-zv-muted">{node.caption}</span>
                )}
              </div>
            )}
          </div>
        );
    }
  };

  if (doc.blocks.length === 0) {
    return (
      <div className="p-4 text-center text-[12px] text-zv-muted" data-testid="native-prism-empty">
        {t('common.empty')}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3.5 p-4" data-testid="native-prism-ui-tree">
      {doc.blocks.map((block, idx) => renderNode(block, idx))}
    </div>
  );
};
