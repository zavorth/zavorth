import React, { useMemo, useState } from 'react';
import {
  IconArrowUpRight,
  IconExternalLink,
  IconLayoutSidebarRight,
  IconMaximize,
  IconWorld,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import type { MediaLightboxItem } from '@zavorth/ui/features/chat';
import type { DesktopWidgetSpec } from '@/core/prism/contracts';
import { setDesktopWidgetState } from '@/core/prism/widgetsStore';
import {
  evaluatePrismFormula,
  parsePrismBlockTree,
  type PrismBlockNode,
} from '@/core/prism/prismBlockSchema';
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

const PrismLinkBlock: React.FC<{
  readonly label: string;
  readonly url: string;
  readonly description?: string;
  readonly external?: boolean;
}> = ({ label, url, description, external }) => {
  const t = useTranslator();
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
    <div className="group/link flex items-center justify-between gap-2.5 rounded-xl border border-zv-line bg-zv-sunken/60 px-3 py-2 transition-colors hover:border-zv-line-strong hover:bg-zv-hover/60">
      <button
        type="button"
        onClick={handleOpen}
        className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
      >
        <span className="flex size-6 shrink-0 items-center justify-center rounded-md border border-zv-line bg-zv-canvas">
          {faviconUrl ? (
            <img src={faviconUrl} alt="" className="size-3.5 rounded-xs object-contain" />
          ) : (
            <IconWorld size={13} className="text-zv-muted" />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[12.5px] font-medium text-zv-primary group-hover/link:text-zv-accent transition-colors">
            {label}
          </span>
          <span className="block truncate text-[11px] text-zv-muted">
            {description ? `${description} · ${hostLabel}` : hostLabel}
          </span>
        </span>
      </button>
      <button
        type="button"
        onClick={() => {
          void openUrlExternally(url);
        }}
        title={t('workspace.openInExternalBrowser')}
        aria-label={t('workspace.openInExternalBrowser')}
        className="flex size-7 shrink-0 items-center justify-center rounded-lg text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
      >
        <IconExternalLink size={13} />
      </button>
    </div>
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
    <div className="overflow-hidden rounded-xl border border-zv-line bg-zv-sunken/40">
      <button
        type="button"
        onClick={handleOpen}
        title={t('chat.media.openPreview')}
        className="group/img relative block w-full overflow-hidden cursor-pointer text-left"
      >
        <img
          src={src}
          alt={alt ?? title ?? 'Visual asset'}
          className="max-h-72 w-full object-cover transition-transform duration-200 group-hover/img:scale-[1.01]"
        />
        <span className="pointer-events-none absolute right-2 top-2 flex size-7 items-center justify-center rounded-lg bg-black/55 text-white opacity-0 backdrop-blur-sm transition-opacity group-hover/img:opacity-100">
          <IconMaximize size={13} />
        </span>
      </button>
      {(title || sourceUrl) && (
        <div className="flex items-center justify-between gap-2 border-t border-zv-line-subtle px-3 py-1.5 text-[11.5px]">
          <span className="truncate font-medium text-zv-secondary">
            {title ?? sourceTitle ?? displayOrigin}
          </span>
          {sourceUrl && (
            <button
              type="button"
              onClick={() => openUrlInEmbeddedBrowser(sourceUrl)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-zv-line bg-zv-canvas px-2 py-0.5 text-[11px] text-zv-secondary hover:border-zv-line-strong hover:text-zv-primary transition-colors cursor-pointer"
            >
              {faviconUrl ? (
                <img src={faviconUrl} alt="" className="size-3 rounded-xs object-contain" />
              ) : (
                <IconWorld size={11} className="text-zv-muted" />
              )}
              <span className="truncate max-w-[140px]">{displayOrigin}</span>
              <IconArrowUpRight size={11} />
            </button>
          )}
        </div>
      )}
    </div>
  );
};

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
  return `${prefix ?? ''}${formatted}${suffix ?? ''}`;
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

export const PrismBlockRenderer: React.FC<PrismBlockRendererProps> = ({
  widget,
  onSendIntent,
  onOpenLightbox,
}) => {
  const t = useTranslator();
  const doc = useMemo(() => parsePrismBlockTree(widget.report), [widget.report]);
  const [state, setState] = useState<Record<string, string | number>>(() => ({
    ...doc.initialState,
  }));

  const updateField = (key: string, value: string | number): void => {
    setState((prev) => {
      const next = { ...prev, [key]: value };
      setDesktopWidgetState(widget.id, next);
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
          displayValue = `${node.prefix ?? ''}${String(node.value)}${node.suffix ?? ''}`;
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
                      ? 0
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
            className="flex flex-col gap-2 rounded-xl border border-zv-line bg-zv-sunken/50 px-3.5 py-3"
          >
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex min-w-0 items-start gap-2.5">
                <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg border border-zv-line bg-zv-canvas">
                  <FileTypeIcon fileName={node.fileName ?? node.filePath} size={16} />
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
            <div className="flex flex-wrap items-center gap-3 pl-9 text-[12px]">
              <button
                type="button"
                data-testid="prism-file-open-panel"
                onClick={() => openFileInSidePanel(node.filePath)}
                className="inline-flex items-center gap-1 font-medium text-zv-primary underline decoration-zv-line-strong underline-offset-4 hover:text-zv-accent transition-colors cursor-pointer"
              >
                <IconLayoutSidebarRight size={12} />
                <span>{node.openLabel ?? t('chat.media.openInFiles')}</span>
              </button>
              <button
                type="button"
                data-testid="prism-file-open-external"
                onClick={() => {
                  void openFileExternally(node.filePath);
                }}
                className="inline-flex items-center gap-1 font-medium text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer"
              >
                <span>{node.externalLabel ?? t('action.open')}</span>
                <IconArrowUpRight size={12} />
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
    }
  };

  if (doc.blocks.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-col gap-3.5 p-4" data-testid="native-prism-ui-tree">
      {doc.blocks.map((block, idx) => renderNode(block, idx))}
    </div>
  );
};
