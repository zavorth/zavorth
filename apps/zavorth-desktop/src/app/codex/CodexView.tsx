/**
 * Codex Primary View
 *
 * Coordinates the Codex workspace surface:
 * - Loads authoritative workspaces, sources, artifacts, messages, and models from the Gateway.
 * - Switches between Codex creation, empty state, and active Codex detail view.
 */

import React, { useEffect } from 'react';
import { useStore } from '@nanostores/react';
import { IconAlertTriangle, IconArrowLeft, IconBook, IconPlus, IconRefresh } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import {
  $activeCodexId,
  $artifactsByCodex,
  $codexError,
  $codexRouteMode,
  $codices,
  $isCodexBusy,
  $sourcesByCodex,
  clearCodexError,
  loadCodexDetailFromGateway,
  loadCodicesFromGateway,
  openCreateCodexView,
  selectCodex,
} from '@/store/codex';
import { getRendererGatewayClient } from '@/core/gateway/RendererGatewayClient';
import { CodexCreateView } from './CodexCreateView';
import { CodexDetailView } from './CodexDetailView';
import './codex.css';

export interface CodexViewProps {
  readonly onNavigateBack?: () => void;
}

export function CodexView({ onNavigateBack }: CodexViewProps) {
  const t = useTranslator();
  const codices = useStore($codices);
  const activeCodexId = useStore($activeCodexId);
  const routeMode = useStore($codexRouteMode);
  const sourcesMap = useStore($sourcesByCodex);
  const artifactsMap = useStore($artifactsByCodex);
  const isBusy = useStore($isCodexBusy);
  const codexError = useStore($codexError);

  useEffect(() => {
    if (!getRendererGatewayClient()) return;
    void loadCodicesFromGateway().catch(() => {
      // $codexError displays the failure loudly to the user
    });
  }, []);

  const activeCodex = codices.find((c) => c.id === activeCodexId) ?? codices[0];

  useEffect(() => {
    if (!activeCodex?.id || !getRendererGatewayClient()) return;
    const hasSources = Object.prototype.hasOwnProperty.call(sourcesMap, activeCodex.id);
    if (!hasSources) {
      void loadCodexDetailFromGateway(activeCodex.id).catch(() => {
        // $codexError displays the failure loudly to the user
      });
    }
  }, [activeCodex?.id, sourcesMap]);

  const activeSources = activeCodex ? (sourcesMap[activeCodex.id] ?? []) : [];
  const activeArtifacts = activeCodex ? (artifactsMap[activeCodex.id] ?? []) : [];

  if (routeMode === 'create') {
    return (
      <div className="codex-surface flex h-full min-h-0 flex-1 flex-col overflow-hidden">
        <CodexCreateView
          onCreated={(newId) => {
            selectCodex(newId);
          }}
          onCancel={activeCodex ? () => selectCodex(activeCodex.id) : onNavigateBack}
        />
      </div>
    );
  }

  if (!activeCodex) {
    return (
      <div className="codex-surface flex h-full min-h-0 flex-1 flex-col items-center justify-center bg-(--ui-background) px-6 py-12 select-none">
        {onNavigateBack && (
          <div className="absolute top-4 left-5">
            <button
              type="button"
              onClick={onNavigateBack}
              className="flex items-center gap-1.5 rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-3 py-1.5 text-xs font-medium text-(--ui-text-secondary) transition-colors hover:bg-(--ui-control-hover-background) hover:text-foreground"
            >
              <IconArrowLeft className="size-3.5" stroke={2} />
              <span>{t('codex.view.backToChat')}</span>
            </button>
          </div>
        )}

        <div className="flex w-full max-w-md flex-col items-center text-center gap-4">
          <div className="flex size-14 items-center justify-center rounded-2xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) text-foreground">
            <IconBook className="size-7" stroke={1.6} />
          </div>

          <div className="flex flex-col gap-1.5">
            <h2 className="text-lg font-semibold text-foreground">{t('codex.view.emptyTitle')}</h2>
            <p className="text-xs leading-relaxed text-(--ui-text-secondary)">
              {t('codex.view.emptySubtitle')}
            </p>
          </div>

          {codexError && (
            <div
              role="alert"
              className="flex w-full items-start justify-between gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-left text-xs text-destructive"
            >
              <div className="flex items-start gap-2">
                <IconAlertTriangle className="mt-0.5 size-4 shrink-0" stroke={2} />
                <span>{codexError}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  clearCodexError();
                  void loadCodicesFromGateway().catch(() => {});
                }}
                className="shrink-0 rounded-lg border border-destructive/30 px-2 py-0.5 text-[11px] font-medium hover:bg-destructive/15"
              >
                <span className="flex items-center gap-1">
                  <IconRefresh className="size-3" stroke={2} />
                  {t('action.retry')}
                </span>
              </button>
            </div>
          )}

          <button
            type="button"
            disabled={isBusy}
            onClick={() => openCreateCodexView()}
            className="flex items-center gap-2 rounded-xl bg-foreground px-5 py-2.5 text-xs font-semibold text-background shadow-xs transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            <IconPlus className="size-4" stroke={2.2} />
            <span>{isBusy ? t('common.loading') : t('codex.view.createFirst')}</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="codex-surface flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      <CodexDetailView
        codex={activeCodex}
        sources={activeSources}
        artifacts={activeArtifacts}
        onOpenNewCodex={() => openCreateCodexView()}
        onNavigateBack={onNavigateBack}
      />
    </div>
  );
}
