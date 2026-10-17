'use client';

/**
 * WidgetCodeEditorTab — the Tab 1 code editor split pane of the Zavorth
 * Studio canvas, extracted verbatim from ZavorthControlCanvasPanel (FASE
 * 3). Client-pure presentation: zero node/service imports; values and
 * callbacks arrive exclusively via props. The panel (orchestrator) owns
 * ALL state — localCode/debouncedCode, execution status, split ratio,
 * CodeSyncGate and the runtime controller stay in the panel; this widget
 * renders them.
 *
 * Exports:
 * - WidgetTerminalTray: the Terminal Runner Tray + execution output.
 * - WidgetCodeEditorTab: split / preview-only / full editor surfaces.
 * - CanvasSafeCodePreview: internal headless preview resolver (moved with
 *   the tab; renders registry-decided modalities with the telemetry agent).
 */
import { useEffect, useState } from 'react';
import type * as React from 'react';
import { ZavorthControlCodeBlock } from '../ZavorthControlCodeBlock.js';
import { ZavorthControlTerminal } from '../ZavorthControlTerminal.js';
import { CanvasRuntimeUxOverlay } from '../../../../../../../domain/surface/canvas/presentation/components/CanvasRuntimeUxOverlay.js';
import type { CanvasPreviewRegistry } from '../../../../../../../domain/surface/canvas/infrastructure/preview/CanvasPreviewRegistry.js';
import type { CanvasPreviewArtifact, CanvasPreviewRenderResult } from '../../../../../../../domain/surface/canvas/infrastructure/preview/ICanvasPreviewAdapter.js';
import type { useCanvasRuntimeController } from '../../../../../../../domain/surface/canvas/presentation/hooks/useCanvasRuntimeController.js';
import type { resolveCanvasLocaleFromCatalog } from '../../../../../../../domain/surface/canvas/presentation/canvasLocaleCatalog.js';
import type {
  CanvasActiveDocument,
  CanvasPreviewStatus,
  CanvasViewMode,
} from './canvasPanelTypes.js';
import { CopyIcon } from './canvasStudioIcons.js';
import { normalizeSplitRatio } from './canvasPanelShared.js';
import { injectCanvasTelemetryAgent } from './canvasTelemetryAgent.js';

export interface WidgetTerminalTrayProps {
  executionStatus: 'idle' | 'running' | 'success' | 'failed';
  executionOutput: string | null;
  setExecutionOutput: (value: string | null) => void;
}

export interface WidgetCodeEditorTabProps {
  currentViewMode: CanvasViewMode;
  t: (key: string, fallback: string) => string;
  leftPaneWidthPct: string;
  rightPaneWidthPct: string;
  activeDoc: CanvasActiveDocument | null | undefined;
  codeLanguage: string;
  codeSyncState: 'saved' | 'syncing';
  readOnly: boolean;
  localCode: string;
  debouncedCode: string;
  diffFilename: string | undefined;
  previewUrl: string | null | undefined;
  executionStatus: 'idle' | 'running' | 'success' | 'failed';
  executionOutput: string | null;
  setExecutionOutput: (value: string | null) => void;
  handleExecute: () => void;
  handleCodeChange: (newCode: string) => void;
  handleMouseDown: () => void;
  handleResizerDoubleClick: () => void;
  splitRatio: number;
  setSplitRatio: (value: number) => void;
  onSplitRatioChange?: (ratio: number) => void;
  previewRegistry: CanvasPreviewRegistry;
  renderPreviewStatus?: (result: CanvasPreviewRenderResult) => React.ReactNode;
  handlePreviewStatusChange: (status: CanvasPreviewStatus) => void;
  runtimeController: ReturnType<typeof useCanvasRuntimeController>;
  canvasUxLocaleStrings: ReturnType<typeof resolveCanvasLocaleFromCatalog>;
}

export function WidgetTerminalTray({ executionStatus, executionOutput, setExecutionOutput }: WidgetTerminalTrayProps) {
  return (
                    <div className="zv-canvas-runner-tray" data-testid="zv-canvas-runner-tray">
                      <header className="zv-canvas-runner-header">
                        <div className="zv-canvas-runner-title-group">
                          <strong>Terminal Runner Tray</strong>
                          <span className={`zv-status-pill zv-status-pill--${executionStatus}`}>
                            {executionStatus.toUpperCase()}
                          </span>
                        </div>
                        {executionOutput ? (
                          <button
                            type="button"
                            className="zv-btn zv-btn--xs zv-btn--ghost"
                            onClick={() => setExecutionOutput(null)}
                          >
                            Clear Output
                          </button>
                        ) : null}
                      </header>

                         <div className="zv-canvas-runner-body" aria-live="polite">
                        {executionOutput ? (
                          <div className="flex flex-col gap-2">
                            <pre className={`zv-canvas-terminal-output zv-canvas-terminal-output--${executionStatus}`}>
                              <code>{executionOutput}</code>
                            </pre>
                            <ZavorthControlTerminal height={220} sessionId="canvas_runner_terminal" title="Host PTY Session" />
                          </div>
                        ) : (
                          <ZavorthControlTerminal height={240} sessionId="canvas_runner_terminal" title="Live Host PTY Shell" />
                        )}
                      </div>
                    </div>
  );
}
/**
 * Headless safe code preview: resolves the {language, code} artifact through
 * the panel's CanvasPreviewRegistry and renders the adapter-decided modality
 * — iframe srcDoc for static markup, the sandbox-runner diagnostics document
 * for everything the markup/markdown adapters do not claim. The telemetry
 * agent is injected into every srcDoc this component builds so preview
 * runtime errors and console traffic stream back to the host bridge.
 * 'markdown' keeps the host-owned rendering (the markdown tab renders live;
 * the editor pane keeps the read-only code block below). 'error' /
 * 'compiling' outcomes surface through the optional renderStatus slot — by
 * default nothing renders and the code block stays unchanged.
 */
function CanvasSafeCodePreview({
  code,
  language,
  previewUrl,
  registry,
  renderStatus,
  onStatusChange,
}: {
  code: string;
  language: string;
  previewUrl?: string | null;
  registry: CanvasPreviewRegistry;
  renderStatus?: (result: CanvasPreviewRenderResult) => React.ReactNode;
  onStatusChange?: (status: CanvasPreviewStatus) => void;
}) {
  const [renderResult, setRenderResult] = useState<CanvasPreviewRenderResult | null>(null);

  useEffect(() => {
    if (previewUrl) {
      // URL-served previews bypass the registry pipeline entirely.
      return;
    }
    let cancelled = false;
    const artifact: CanvasPreviewArtifact = { language, content: code };
    const adapter = registry.resolve(artifact);
    if (!adapter) {
      setRenderResult(null);
      return;
    }
    void adapter
      .render(artifact)
      .then((result) => {
        if (!cancelled) setRenderResult(result);
      })
      .catch(() => {
        // Adapters never throw by contract; a hostile one still must not
        // break the pane — fall back to the plain code block.
        if (!cancelled) setRenderResult(null);
      });
    return () => {
      cancelled = true;
    };
  }, [code, language, previewUrl, registry]);

  useEffect(() => {
    if (!renderResult) return;
    if (renderResult.status === 'ready') onStatusChange?.('ready');
    else if (renderResult.status === 'compiling') onStatusChange?.('compiling');
    else if (renderResult.status === 'error') onStatusChange?.('error');
    else onStatusChange?.('idle');
  }, [renderResult, onStatusChange]);

  if (previewUrl) {
    return <iframe className="zv-canvas-code-preview" title="HTML preview" sandbox="allow-scripts allow-same-origin" src={previewUrl} />;
  }
  if (renderResult && (renderResult.status === 'error' || renderResult.status === 'compiling')) {
    return renderStatus ? renderStatus(renderResult) : null;
  }
  if (!renderResult || renderResult.status !== 'ready') {
    return null;
  }
  if (renderResult.modality === 'iframe-srcdoc' || renderResult.modality === 'sandbox-runner') {
    const html = typeof renderResult.html === 'string' ? renderResult.html : '';
    return (
      <iframe
        className="zv-canvas-code-preview"
        title={renderResult.modality === 'sandbox-runner' ? 'Sandbox runner preview' : 'HTML preview'}
        sandbox="allow-scripts"
        srcDoc={injectCanvasTelemetryAgent(html)}
      />
    );
  }
  // 'markdown' modality: the markdown tab already renders markdown live and
  // the editor pane keeps the read-only code block rendered below this pane.
  return null;
}


export function WidgetCodeEditorTab({
  currentViewMode,
  t,
  leftPaneWidthPct,
  rightPaneWidthPct,
  activeDoc,
  codeLanguage,
  codeSyncState,
  readOnly,
  localCode,
  debouncedCode,
  diffFilename,
  previewUrl,
  executionStatus,
  executionOutput,
  setExecutionOutput,
  handleExecute,
  handleCodeChange,
  handleMouseDown,
  handleResizerDoubleClick,
  splitRatio,
  setSplitRatio,
  onSplitRatioChange,
  previewRegistry,
  renderPreviewStatus,
  handlePreviewStatusChange,
  runtimeController,
  canvasUxLocaleStrings,
}: WidgetCodeEditorTabProps) {
  return (
          <div id="zv-canvas-editor-panel" role="tabpanel" className="zv-canvas-view-container zv-canvas-editor-view" data-testid="zv-canvas-editor-view">
            {currentViewMode === 'split' ? (
              <div className="zv-canvas-split-container">
                {/* Left Pane: Code Editor */}
                <div className="zv-canvas-split-pane zv-canvas-split-pane--left" style={{ width: leftPaneWidthPct }}>
                  <div className="zv-canvas-editor-wrapper">
                    <div className="zv-canvas-editor-toolbar">
                      <div className="zv-canvas-editor-meta">
                        <span className="zv-badge zv-badge--sm">
                          {activeDoc?.language || codeLanguage || 'typescript'}
                        </span>
                        <span className="zv-canvas-file-info">
                          {activeDoc?.filename || diffFilename || 'active-file.ts'}
                        </span>
                        <span
                          data-testid="canvas-code-sync-status"
                          className="text-[11px] text-white/40 select-none"
                        >
                          {codeSyncState === 'syncing'
                            ? t('studio.editor.syncing', 'Syncing...')
                            : t('studio.editor.syncSaved', 'Saved')}
                        </span>
                        {readOnly || activeDoc?.readOnly ? (
                          <span className="zv-badge zv-badge--warning zv-badge--xs">READ-ONLY</span>
                        ) : null}
                      </div>

                      <div className="zv-canvas-editor-actions">
                        <button
                          type="button"
                          className="zv-btn zv-btn--xs zv-btn--ghost"
                          onClick={() => {
                            if (typeof navigator !== 'undefined' && navigator.clipboard) {
                              navigator.clipboard.writeText(localCode);
                            }
                          }}
                        >
                          <span className="zv-btn-icon"><CopyIcon /></span> Copy
                        </button>
                        <button
                          type="button"
                          className={`zv-btn zv-btn--xs ${
                            executionStatus === 'running'
                              ? 'zv-btn--warning'
                              : executionStatus === 'success'
                              ? 'zv-btn--success'
                              : executionStatus === 'failed'
                              ? 'zv-btn--danger'
                              : 'zv-btn--primary'
                          }`}
                           onClick={handleExecute}
                           aria-busy={executionStatus === 'running'}
                          disabled={executionStatus === 'running'}
                        >
                          {executionStatus === 'running' ? 'Running...' : 'Run in Terminal'}
                        </button>
                      </div>
                    </div>

                    <div className="zv-canvas-editor-input-area">
                      {/* Line numbers gutter */}
                      <div className="zv-canvas-gutter" aria-hidden="true">
                        {(localCode || '').split(/\r?\n/).map((_, i) => (
                          <span key={i} className="zv-canvas-gutter-line">
                            {i + 1}
                          </span>
                        ))}
                      </div>

                      <textarea
                        className="zv-canvas-textarea"
                        value={localCode}
                        onChange={(e) => handleCodeChange(e.target.value)}
                        readOnly={readOnly || activeDoc?.readOnly}
                        spellCheck={false}
                        aria-label="Code Editor"
                        data-testid="zv-canvas-code-input"
                      />
                    </div>
                  </div>
                </div>

                {/* Resizer Handle */}
                <div
                  className="zv-canvas-resizer"
                  data-testid="zv-canvas-resizer"
                   onMouseDown={handleMouseDown}
                   onDoubleClick={handleResizerDoubleClick}
                   tabIndex={0}
                   onKeyDown={(event) => {
                     if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' && event.key !== 'Home' && event.key !== 'End') return;
                     const next = event.key === 'Home' ? 0.2 : event.key === 'End' ? 0.8 : normalizeSplitRatio(splitRatio + (event.key === 'ArrowLeft' ? -0.05 : 0.05));
                     setSplitRatio(next);
                     onSplitRatioChange?.(next);
                   }}
                   role="separator"
                  aria-orientation="vertical"
                  aria-label="Resize Split View"
                  title="Drag to resize, double-click to center (50/50)"
                />

                {/* Right Pane: Code Preview / Terminal Output */}
                <div
                  className="zv-canvas-split-pane zv-canvas-split-pane--right"
                  style={{ width: rightPaneWidthPct, position: 'relative' }}
                >
                  <div className="zv-canvas-preview-wrapper">
                      <WidgetTerminalTray
                        executionStatus={executionStatus}
                        executionOutput={executionOutput}
                        setExecutionOutput={setExecutionOutput}
                      />

                    <div className="zv-canvas-live-code-block">
                      <CanvasSafeCodePreview
                        code={debouncedCode}
                        language={activeDoc?.language || codeLanguage}
                        previewUrl={previewUrl}
                        registry={previewRegistry}
                        renderStatus={renderPreviewStatus}
                        onStatusChange={handlePreviewStatusChange}
                      />
                      <ZavorthControlCodeBlock
                        code={debouncedCode}
                        language={activeDoc?.language || codeLanguage}
                        filename={activeDoc?.filename || diffFilename}
                        showLineNumbers={true}
                        allowExecution={false}
                      />
                    </div>
                  </div>
                  {/* Approved L-series runtime UX layer: ambient wave, stealth
                      error toast, and console drawer overlay the preview. */}
                  <CanvasRuntimeUxOverlay
                    controller={runtimeController}
                    localeStrings={canvasUxLocaleStrings}
                  />
                </div>
              </div>
            ) : currentViewMode === 'collapsed' ? (
              /* Preview-Only Pane (real): no editor, no terminal tray — the
                 preview owns the whole editor tab surface. */
              <div
                className="zv-canvas-split-pane zv-canvas-split-pane--right zv-canvas-preview-only-pane"
                style={{ width: '100%', position: 'relative' }}
                data-testid="zv-canvas-preview-only-pane"
              >
                <div className="zv-canvas-preview-wrapper">
                  <div className="zv-canvas-live-code-block">
                    <CanvasSafeCodePreview
                      code={debouncedCode}
                      language={activeDoc?.language || codeLanguage}
                      previewUrl={previewUrl}
                      registry={previewRegistry}
                      renderStatus={renderPreviewStatus}
                      onStatusChange={handlePreviewStatusChange}
                    />
                    <ZavorthControlCodeBlock
                      code={debouncedCode}
                      language={activeDoc?.language || codeLanguage}
                      filename={activeDoc?.filename || diffFilename}
                      showLineNumbers={true}
                      allowExecution={false}
                    />
                  </div>
                </div>
                <CanvasRuntimeUxOverlay
                  controller={runtimeController}
                  localeStrings={canvasUxLocaleStrings}
                />
              </div>
            ) : (
              /* Full Screen Editor */
              <div className="zv-canvas-editor-wrapper zv-canvas-editor-wrapper--full">
                <div className="zv-canvas-editor-toolbar">
                  <div className="zv-canvas-editor-meta">
                    <span className="zv-badge zv-badge--sm">{activeDoc?.language || codeLanguage}</span>
                    <span className="zv-canvas-file-info">{activeDoc?.filename || 'active-file.ts'}</span>
                    <span
                      data-testid="canvas-code-sync-status"
                      className="text-[11px] text-white/40 select-none"
                    >
                      {codeSyncState === 'syncing'
                        ? t('studio.editor.syncing', 'Syncing...')
                        : t('studio.editor.syncSaved', 'Saved')}
                    </span>
                  </div>
                  <div className="zv-canvas-editor-actions">
                    <button
                      type="button"
                      className="zv-btn zv-btn--xs zv-btn--primary"
                      onClick={handleExecute}
                    >
                      Run in Terminal
                    </button>
                  </div>
                </div>
                <div className="zv-canvas-editor-input-area">
                  <div className="zv-canvas-gutter" aria-hidden="true">
                    {(localCode || '').split(/\r?\n/).map((_, i) => (
                      <span key={i} className="zv-canvas-gutter-line">
                        {i + 1}
                      </span>
                    ))}
                  </div>
                  <textarea
                    className="zv-canvas-textarea"
                    value={localCode}
                    onChange={(e) => handleCodeChange(e.target.value)}
                    readOnly={readOnly || activeDoc?.readOnly}
                    spellCheck={false}
                    aria-label="Code Editor"
                  />
                </div>
                {executionOutput ? (
                  <div className="zv-canvas-runner-tray zv-canvas-runner-tray--bottom">
                    <pre className="zv-canvas-terminal-output">
                      <code>{executionOutput}</code>
                    </pre>
                  </div>
                ) : null}
              </div>
            )}
          </div>
  );
}
