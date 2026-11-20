import React, { useState, useEffect, useCallback } from 'react';
import { useStore } from '@nanostores/react';
import { Icon, useTranslator } from '@zavorth/ui';
import { activeWorkspaceStore } from '@/core/session/SessionBus';
import { desktopBridge } from '@/core/bridge/DesktopBridge';
import { getRendererGatewayClient } from '@/core/gateway/RendererGatewayClient';
import {
  IPC_CHANNELS,
  type ReadFileResult,
  type WorkspaceReadFilePayload,
} from '../../../../../electron/bridge/IpcContracts.js';

export interface InstructionsMemoryFile {
  readonly name: string;
  readonly path: string;
  readonly bytes: number;
  readonly estimatedTokens: number;
  readonly content?: string;
}

export interface InstructionsInspectResult {
  readonly compiledPrompt?: string;
  readonly toolsCount?: number;
  readonly memoryFiles?: readonly {
    readonly name: string;
    readonly path: string;
    readonly bytes?: number;
    readonly content?: string;
  }[];
}

interface GatewayRpcClient {
  call<P, R>(method: string, params: P): Promise<R>;
}

export const InstructionsPanel: React.FC = () => {
  const t = useTranslator();
  const activeWorkspace = useStore(activeWorkspaceStore);

  const [compiledPrompt, setCompiledPrompt] = useState<string | null>(null);
  const [toolsCount, setToolsCount] = useState<number>(0);
  const [memoryFiles, setMemoryFiles] = useState<readonly InstructionsMemoryFile[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);

  const loadInstructions = useCallback(async () => {
    setLoading(true);
    setError(null);

    let foundPrompt: string | null = null;
    let foundTools = 0;
    const discoveredFiles: InstructionsMemoryFile[] = [];

    // 1. Try gateway RPC (instructions.inspect)
    try {
      const client = getRendererGatewayClient();
      if (client && typeof (client as unknown as GatewayRpcClient).call === 'function') {
        const result = await (client as unknown as GatewayRpcClient).call<
          Record<string, never>,
          InstructionsInspectResult
        >('instructions.inspect', {});

        if (result) {
          if (result.compiledPrompt) foundPrompt = result.compiledPrompt;
          if (typeof result.toolsCount === 'number') foundTools = result.toolsCount;
          if (Array.isArray(result.memoryFiles)) {
            for (const file of result.memoryFiles) {
              const bytes = file.bytes ?? (file.content ? new TextEncoder().encode(file.content).length : 0);
              discoveredFiles.push({
                name: file.name,
                path: file.path,
                bytes,
                estimatedTokens: Math.max(1, Math.ceil(bytes / 4)),
                content: file.content,
              });
            }
          }
        }
      }
    } catch (rpcErr) {
      console.warn('[InstructionsPanel] Gateway instructions.inspect call failed:', rpcErr);
    }

    // 2. Fallback read of workspace root AGENTS.md / MEMORY.md via desktop IPC when in Electron
    if (discoveredFiles.length === 0 && desktopBridge.isElectron && activeWorkspace?.path) {
      const candidates = ['AGENTS.md', 'MEMORY.md'];
      for (const fileName of candidates) {
        try {
          const filePath = `${activeWorkspace.path}/${fileName}`;
          const res = await desktopBridge.sendIpc<ReadFileResult, WorkspaceReadFilePayload>(
            IPC_CHANNELS.WORKSPACE_READ_FILE,
            { filePath, rootPath: activeWorkspace.path },
          );

          if (res && res.content) {
            const bytes = res.size || new TextEncoder().encode(res.content).length;
            discoveredFiles.push({
              name: fileName,
              path: res.path || filePath,
              bytes,
              estimatedTokens: Math.max(1, Math.ceil(bytes / 4)),
              content: res.content,
            });
          }
        } catch {
          // File does not exist or cannot be read; ignore silently
        }
      }
    }

    setCompiledPrompt(foundPrompt);
    setToolsCount(foundTools);
    setMemoryFiles(discoveredFiles);

    if (!foundPrompt && discoveredFiles.length === 0) {
      setError('Instructions telemetry is offline or no rule files discovered in workspace');
    }

    setLoading(false);
  }, [activeWorkspace?.path]);

  useEffect(() => {
    void loadInstructions();
  }, [loadInstructions]);

  return (
    <div
      className="flex flex-col h-full p-6 bg-[var(--zv-alias-surface-canvas)] text-[var(--zv-alias-text-primary)] font-sans overflow-y-auto"
      data-testid="instructions-panel"
    >
      {/* Top Header & Refresh */}
      <div className="flex items-center justify-between pb-4 mb-6 border-b border-black/10 dark:border-white/[0.07]">
        <div className="flex items-center gap-3">
          <Icon name="chrome.file-text" size={20} className="text-[var(--zv-alias-text-muted)]" />
          <div>
            <h1 className="text-base font-semibold tracking-tight">{t('instructions.tabTitle')}</h1>
            <p className="text-xs text-[var(--zv-alias-text-muted)]">
              {activeWorkspace?.name || activeWorkspace?.path || 'Global Workspace'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Tools Count Badge */}
          <span
            className="text-xs font-mono px-2.5 py-1 rounded-full bg-[var(--zv-alias-surface-raised)] border border-black/10 dark:border-white/10 text-[var(--zv-alias-text-muted)]"
            data-testid="tools-count-badge"
          >
            {t('instructions.toolsCount', { count: toolsCount })}
          </span>

          {/* Refresh Action */}
          <button
            type="button"
            onClick={() => void loadInstructions()}
            disabled={loading}
            className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-[var(--zv-alias-surface-raised)] hover:bg-black/5 dark:hover:bg-white/10 border border-black/10 dark:border-white/10 disabled:opacity-50 transition-colors focus:outline-none"
            data-testid="instructions-refresh-btn"
          >
            <Icon name="chrome.refresh" size={14} className={loading ? 'animate-spin' : ''} />
            <span>{t('instructions.refresh')}</span>
          </button>
        </div>
      </div>

      {error && (
        <div
          className="mb-6 p-3 rounded-xl bg-[var(--zv-alias-surface-raised)] border border-black/10 dark:border-white/10 text-xs text-[var(--zv-alias-text-muted)] flex items-center gap-2"
          role="note"
        >
          <Icon name="chrome.info-circle" size={15} />
          <span>{error}</span>
        </div>
      )}

      {/* Main Grid: Compiled Prompt + Context Files */}
      <div className="flex flex-col gap-6">
        {/* Context & Memory Files */}
        <section className="flex flex-col gap-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--zv-alias-text-muted)]">
            {t('instructions.memoryFiles')}
          </h2>

          {memoryFiles.length === 0 ? (
            <div className="p-4 rounded-xl bg-[var(--zv-alias-surface-raised)] border border-black/5 dark:border-white/5 text-xs text-[var(--zv-alias-text-muted)]">
              No context or memory documents (AGENTS.md, MEMORY.md) active in this workspace
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {memoryFiles.map((file) => (
                <div
                  key={file.name}
                  onClick={() =>
                    setSelectedFileName(selectedFileName === file.name ? null : file.name)
                  }
                  className="p-3.5 rounded-xl bg-[var(--zv-alias-surface-raised)] border border-black/10 dark:border-white/10 hover:border-black/20 dark:hover:border-white/20 transition-all cursor-pointer"
                  data-testid={`instruction-file-${file.name}`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-mono font-semibold text-[var(--zv-alias-text-primary)]">
                      {file.name}
                    </span>
                    <span className="text-[11px] font-mono text-[var(--zv-alias-text-muted)]">
                      {t('instructions.tokensEstimate', {
                        tokens: file.estimatedTokens,
                        bytes: file.bytes,
                      })}
                    </span>
                  </div>

                  <p className="text-[11px] font-mono text-[var(--zv-alias-text-muted)] truncate">
                    {file.path}
                  </p>

                  {selectedFileName === file.name && file.content && (
                    <pre className="mt-3 p-2.5 rounded bg-[var(--zv-alias-surface-canvas)] border border-black/5 dark:border-white/5 text-[11px] font-mono text-[var(--zv-alias-text-muted)] max-h-48 overflow-y-auto whitespace-pre-wrap">
                      {file.content}
                    </pre>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Compiled System Prompt */}
        <section className="flex flex-col gap-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--zv-alias-text-muted)]">
            {t('instructions.compiledPrompt')}
          </h2>

          <div
            className="p-4 rounded-xl bg-[var(--zv-alias-surface-raised)] border border-black/10 dark:border-white/10 font-mono text-xs overflow-hidden"
            data-testid="compiled-prompt-section"
          >
            {compiledPrompt ? (
              <pre className="p-3 rounded-lg bg-[var(--zv-alias-surface-canvas)] border border-black/5 dark:border-white/5 text-[11px] font-mono text-[var(--zv-alias-text-primary)] max-h-64 overflow-y-auto whitespace-pre-wrap">
                {compiledPrompt}
              </pre>
            ) : (
              <p className="text-xs text-[var(--zv-alias-text-muted)] italic py-2">
                No compiled prompt currently cached from gateway runtime.
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
