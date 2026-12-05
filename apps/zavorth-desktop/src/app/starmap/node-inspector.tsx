import { useEffect, useState } from 'react';
import { useTranslator } from '@zavorth/ui';
import { IconCheck, IconCopy, IconFocus2, IconLink, IconX } from '@tabler/icons-react';
import { getLearningNode } from '@/core/starmap/StarmapBus';
import type { StarmapNode } from '@/core/starmap/StarmapContracts';
import { formatDate } from './text';
import type { MemoryCard } from './types';

interface NodeInspectorProps {
  readonly memoryCard?: MemoryCard | null;
  readonly neighbors: readonly StarmapNode[];
  readonly node: StarmapNode | null;
  readonly onCenterNode: (node: StarmapNode) => void;
  readonly onClose: () => void;
  readonly onSelectNode: (id: string) => void;
}

export function NodeInspector({
  memoryCard,
  neighbors,
  node,
  onCenterNode,
  onClose,
  onSelectNode,
}: NodeInspectorProps) {
  const t = useTranslator();
  const [copied, setCopied] = useState(false);
  const [nodeContent, setNodeContent] = useState<string>('');
  const [loadingContent, setLoadingContent] = useState(false);

  useEffect(() => {
    if (!node) {
      setNodeContent('');
      setLoadingContent(false);
      return;
    }

    if (node.kind === 'memory' && memoryCard?.body) {
      setNodeContent(memoryCard.body);
      setLoadingContent(false);
      return;
    }

    let cancelled = false;
    setLoadingContent(true);
    setNodeContent('');

    void getLearningNode(node.id)
      .then((detail) => {
        if (!cancelled) {
          setNodeContent(detail.content || '');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setNodeContent('');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingContent(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [memoryCard?.body, node]);

  if (!node) {
    return null;
  }

  const isMemory = node.kind === 'memory';
  const dateStr = formatDate(node.timestamp);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(node.label);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <aside
      aria-label={t('starmap.title')}
      data-testid="starmap-node-inspector"
      className="pointer-events-auto absolute bottom-3 right-3 top-3 z-30 flex w-80 sm:w-[340px] flex-col rounded-2xl border border-zv-line bg-zv-canvas/95 shadow-xl backdrop-blur-xl overflow-hidden transition-all duration-200 ease-out"
    >
      <div className="flex flex-col gap-2.5 border-b border-zv-line/70 px-5 py-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-zv-surface border border-zv-line/80 text-[11px] font-medium text-zv-secondary truncate">
              {isMemory ? t('starmap.inspector.memoryKind') : t('starmap.inspector.skillKind')}
            </span>
            {!isMemory && node.category && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-zv-surface/60 text-[11px] font-medium text-zv-muted capitalize truncate">
                {node.category}
              </span>
            )}
          </div>
          <button
            aria-label={t('action.close')}
            className="cursor-pointer rounded-lg p-1 text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors shrink-0"
            onClick={onClose}
            title={t('action.close')}
            type="button"
          >
            <IconX size={15} />
          </button>
        </div>

        <h2 className="text-[15px] font-semibold leading-snug tracking-tight text-zv-primary select-text">
          {node.label}
        </h2>

        <div className="flex flex-wrap items-center gap-2 text-xs text-zv-muted">
          <span>{dateStr}</span>
          <span>·</span>
          <span className="tabular-nums">
            {node.useCount > 0 ? `${node.useCount} ${t('starmap.inspector.refs')}` : `1 ${t('starmap.inspector.refs')}`}
          </span>
          <span>·</span>
          <span className="capitalize text-zv-secondary">{node.state}</span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
        <div className="space-y-1.5">
          <p className="text-[11px] font-medium text-zv-muted">
            {t('starmap.inspector.summary')}
          </p>
          <div className="text-[12.5px] text-zv-secondary leading-relaxed select-text">
            {loadingContent ? (
              <span className="text-xs text-zv-muted">{t('common.loading')}</span>
            ) : nodeContent.trim() ? (
              <p className="whitespace-pre-wrap leading-relaxed">{nodeContent}</p>
            ) : (
              <p className="text-xs text-zv-muted">{t('starmap.inspector.noContent')}</p>
            )}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px] font-medium text-zv-muted">
            <span className="inline-flex items-center gap-1">
              <IconLink size={12} />
              <span>
                {t('starmap.inspector.connections')} ({neighbors.length})
              </span>
            </span>
          </div>

          {neighbors.length > 0 ? (
            <div className="flex flex-col gap-1">
              {neighbors.map((neighbor) => (
                <button
                  className="group flex w-full cursor-pointer items-center justify-between py-2 px-2.5 text-left rounded-xl border border-transparent hover:border-zv-line/70 hover:bg-zv-surface/70 transition-all"
                  key={neighbor.id}
                  onClick={() => {
                    onSelectNode(neighbor.id);
                    onCenterNode(neighbor);
                  }}
                  type="button"
                >
                  <span className="truncate text-xs font-medium text-zv-primary">
                    {neighbor.label}
                  </span>
                  <span className="shrink-0 ml-2.5 text-[11px] text-zv-muted capitalize">
                    {neighbor.category}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <p className="text-xs text-zv-muted py-1">{t('starmap.inspector.noLinks')}</p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 border-t border-zv-line/70 px-4 py-3 bg-zv-surface/35">
        <button
          className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-zv-line bg-zv-canvas px-3 py-1.5 text-xs font-medium text-zv-primary hover:bg-zv-hover transition-colors"
          onClick={() => onCenterNode(node)}
          type="button"
        >
          <IconFocus2 size={14} className="text-zv-muted" />
          <span>{t('starmap.inspector.center')}</span>
        </button>
        <button
          className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-zv-line bg-zv-canvas px-3 py-1.5 text-xs font-medium text-zv-primary hover:bg-zv-hover transition-colors"
          onClick={handleCopy}
          type="button"
        >
          {copied ? <IconCheck size={14} className="text-zv-success" /> : <IconCopy size={14} className="text-zv-muted" />}
          <span>{copied ? t('starmap.inspector.copied') : t('starmap.inspector.copy')}</span>
        </button>
      </div>
    </aside>
  );
}
