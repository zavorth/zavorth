'use client';

/**
 * WidgetVariantsTab — the Tab 7 comparative variants workbench of the
 * Zavorth Studio canvas (3-up / 1-up / gallery artboards, device chassis,
 * mesh background, ghost cursors, in-canvas comment card, share toast),
 * extracted verbatim from ZavorthControlCanvasPanel (FASE 3), together
 * with the panel's assembly stage pill and default preview document
 * builder. Client-pure presentation: data and callbacks arrive
 * exclusively via props; the panel owns ALL state.
 */
import { Battery, Wifi } from '@/shared/lib/icons';
import { ZavorthStitchMeshBackground } from '../ZavorthStitchMeshBackground.js';
import {
  ZavorthGhostCursor,
  type ZavorthGhostCursorState,
} from '../ZavorthGhostCursor.js';
import {
  RemoteOperatorCursors,
  type RemoteOperatorCursorState,
} from '../RemoteOperatorCursor.js';
import { CheckIcon, ChevronDownIcon, CloseIcon, CommentBubbleIcon, LayoutGridIcon, ShareLinkIcon, SlidersIcon } from './canvasStudioIcons.js';
import type * as React from 'react';
import { CritiqueIcon } from './canvasStudioIcons.js';
import { injectCanvasTelemetryAgent } from './canvasTelemetryAgent.js';
import { WidgetStudioSidebar } from './WidgetStudioSidebar.js';
import type {
  CanvasFontKey,
  CanvasInspectedElement,
  CanvasThemeKey,
  CanvasVariantItem,
} from './canvasPanelTypes.js';

import { AnimatePresence, motion } from 'framer-motion';

export interface WidgetVariantsTabProps {
  t: (key: string, fallback: string) => string;
  pinsLayer: React.ReactNode;
  resolvedVariants: CanvasVariantItem[];
  effectiveActiveVariantId: string | null | undefined;
  setLocalActiveVariantId: (variantId: string) => void;
  onSelectVariant?: (variantId: string) => void;
  hoveredVariantId: string | null;
  setHoveredVariantId: (variantId: string | null) => void;
  effectiveArtboardLayout: '1-up' | '3-up' | 'grid';
  effectiveZoom: number;
  effectiveAssemblyStatus: 'assembling' | 'tokens' | 'ready';
  isGenerating: boolean;
  isDarkMode: boolean;
  isRightSidebarOpen: boolean;
  setIsRightSidebarOpen: (value: boolean | ((prev: boolean) => boolean)) => void;
  isCommentModeActive: boolean;
  isCommentCardOpen: boolean;
  setIsCommentCardOpen: (value: boolean | ((prev: boolean) => boolean)) => void;
  isMicroInputOpen: boolean;
  commentCardText: string;
  setCommentCardText: (value: string) => void;
  handleCommentSend: () => Promise<void> | void;
  shareLinkToast: string | null;
  ghostCursor: ZavorthGhostCursorState | undefined;
  remoteCursors: RemoteOperatorCursorState[];
  controlledCodeContent: string | undefined;
  previewUrl: string | null | undefined;
  viewportDevice: 'desktop' | 'tablet' | 'mobile';
  mobileDeviceModel: 'iphone-17-pro' | 'galaxy-s26-ultra' | 'xiaomi-15-pro';
  canvasTool: 'select' | 'frame' | 'pan';
  isPanning: boolean;
  panOffset: { x: number; y: number };
  stitchPointer: { x: number; y: number; isActive: boolean };
  handleCanvasMouseDown: (e: React.MouseEvent<HTMLDivElement>) => void;
  handleCanvasMouseMove: (e: React.MouseEvent<HTMLDivElement>) => void;
  handleCanvasMouseUp: () => void;
  handleCanvasMouseLeave: (e: React.MouseEvent<HTMLDivElement>) => void;
  handleMockupClick: (e: React.MouseEvent<HTMLDivElement>) => void;
  sidebarTab: 'tweaks' | 'inspector';
  setSidebarTab: (tab: 'tweaks' | 'inspector') => void;
  setIsTweaksOpen: (value: boolean) => void;
  setLocalInspectorDrawerOpen: (value: boolean | ((prev: boolean) => boolean)) => void;
  setLocalCritiqueDrawerOpen: (value: boolean | ((prev: boolean) => boolean)) => void;
  activeThemeKey: CanvasThemeKey;
  setActiveThemeKey: (key: CanvasThemeKey) => void;
  customColorHex: string;
  setCustomColorHex: (hex: string) => void;
  activeFontKey: CanvasFontKey;
  setActiveFontKey: (key: CanvasFontKey) => void;
  headingSizePercent: number;
  setHeadingSizePercent: (value: number) => void;
  bodySizePercent: number;
  setBodySizePercent: (value: number) => void;
  handleTweakToken: (tokenName: string, value: string) => void;
  effectiveInspectedElement: CanvasInspectedElement | null | undefined;
  inspectedText: string;
  handleUpdateInspectedText: (newText: string) => void;
  handleCopyElementCss: () => void;
  copiedCss: boolean;
}
interface StudioAssemblyPillProps {
  status: 'assembling' | 'tokens' | 'ready';
  t?: (key: string, fallback: string) => string;
}

/**
 * Minimalist, elegant stage indicator following Claude Design and Linear principles.
 * Replaces un-synchronized cursor animation with an honest, non-blocking stage status.
 */
function StudioAssemblyPill({ status, t }: StudioAssemblyPillProps) {
  if (status === 'ready') return null;
  const label =
    status === 'assembling'
      ? (t?.('studio.assembly.creatingLayout', 'Creating layout...') ?? 'Creating layout...')
      : (t?.('studio.assembly.applyingTokens', 'Applying tokens...') ?? 'Applying tokens...');

  return (
    <div className={`zv-studio-assembly-pill zv-studio-assembly-pill--${status}`} role="status" aria-live="polite">
      <span className="zv-assembly-spinner" aria-hidden="true" />
      <span className="zv-assembly-label">{label}</span>
    </div>
  );
}

function buildDefaultCanvasHtml(isDark = true): string {
  const bg = isDark ? '#090a0f' : '#f8fafc';
  const text = isDark ? '#f3f4f6' : '#0f172a';
  const muted = isDark ? '#71717a' : '#64748b';
  const border = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    html, body {
      margin: 0; padding: 0; width: 100%; height: 100%;
      background: ${bg}; color: ${text};
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      overflow-x: hidden;
      display: flex; align-items: center; justify-content: center;
    }
    .zv-empty-canvas {
      text-align: center;
      padding: 32px 20px;
      max-width: 320px;
    }
    .zv-empty-icon {
      width: 44px; height: 44px; margin: 0 auto 16px auto;
      border-radius: 12px;
      background: ${isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)'};
      border: 1px solid ${border};
      display: flex; align-items: center; justify-content: center;
      font-size: 20px;
    }
    .zv-empty-title {
      font-size: 15px; font-weight: 600; margin: 0 0 6px 0;
      color: ${text};
    }
    .zv-empty-subtitle {
      font-size: 13px; line-height: 1.5; color: ${muted}; margin: 0;
    }
  </style>
</head>
<body>
  <div class="zv-empty-canvas">
    <div class="zv-empty-title">Living Canvas Ready</div>
    <p class="zv-empty-subtitle">Prompt the AI engine or select a variant to render interactive UI components.</p>
  </div>
</body>
</html>`;
}

export function WidgetVariantsTab({
  t,
  pinsLayer,
  resolvedVariants,
  effectiveActiveVariantId,
  setLocalActiveVariantId,
  onSelectVariant,
  hoveredVariantId,
  setHoveredVariantId,
  effectiveArtboardLayout,
  effectiveZoom,
  effectiveAssemblyStatus,
  isGenerating,
  isDarkMode,
  isRightSidebarOpen,
  setIsRightSidebarOpen,
  isCommentModeActive,
  isCommentCardOpen,
  setIsCommentCardOpen,
  isMicroInputOpen,
  commentCardText,
  setCommentCardText,
  handleCommentSend,
  shareLinkToast,
  ghostCursor,
  remoteCursors,
  controlledCodeContent,
  previewUrl,
  viewportDevice,
  mobileDeviceModel,
  canvasTool,
  isPanning,
  panOffset,
  stitchPointer,
  handleCanvasMouseDown,
  handleCanvasMouseMove,
  handleCanvasMouseUp,
  handleCanvasMouseLeave,
  handleMockupClick,
  sidebarTab,
  setSidebarTab,
  setIsTweaksOpen,
  setLocalInspectorDrawerOpen,
  setLocalCritiqueDrawerOpen,
  activeThemeKey,
  setActiveThemeKey,
  customColorHex,
  setCustomColorHex,
  activeFontKey,
  setActiveFontKey,
  headingSizePercent,
  setHeadingSizePercent,
  bodySizePercent,
  setBodySizePercent,
  handleTweakToken,
  effectiveInspectedElement,
  inspectedText,
  handleUpdateInspectedText,
  handleCopyElementCss,
  copiedCss,
}: WidgetVariantsTabProps) {
  return (
          <div id="zv-canvas-variants-panel" role="tabpanel" className="zv-canvas-view-container zv-canvas-variants-view" data-testid="zv-canvas-variants-view">
            <div className="zv-studio-workbench">
              <div
                className={`zv-canvas-artboard-viewport zv-canvas-artboard-viewport--tool-${canvasTool}`}
                role="region"
                aria-label="Artboard Workspace"
                onMouseDown={handleCanvasMouseDown}
                onMouseMove={handleCanvasMouseMove}
                onMouseUp={handleCanvasMouseUp}
                onMouseLeave={handleCanvasMouseLeave}
              >
                {/* Google Stitch Dynamic Interactive Particle Mesh Background */}
                <ZavorthStitchMeshBackground
                  pointerX={stitchPointer.x}
                  pointerY={stitchPointer.y}
                  isPointerActive={stitchPointer.isActive}
                />

                {/* Zavorth Assembly Stage Indicator (rendered only during active generation) */}
                {effectiveAssemblyStatus !== 'ready' && (
                  <div className="zv-studio-assembly-container" data-testid="zv-studio-assembly-container">
                    <StudioAssemblyPill status={effectiveAssemblyStatus} t={t} />
                  </div>
                )}

                {/* Living GhostCursor Presence */}
                <ZavorthGhostCursor
                  state={ghostCursor}
                  isDimmed={isMicroInputOpen}
                  actionLabels={{
                    'resolving-node': t('studio.ghost.resolvingAst', 'Resolving AST node'),
                    'calculating-mutation': t('studio.ghost.calculatingMutation', 'Calculating mutation'),
                    'synchronizing-tree': t('studio.ghost.syncingCrdt', 'Syncing CRDT tree'),
                    'inspecting': t('studio.ghost.inspecting', 'Inspecting'),
                    'inspecting-element': t('studio.ghost.inspectingElement', 'Inspecting element'),
                    'applying-patch': t('studio.ghost.applyingPatch', 'Applying patch'),
                    'optimizing-contrast': t('studio.ghost.optimizingContrast', 'Optimizing WCAG contrast'),
                    'reviewing-structure': t('studio.ghost.reviewingStructure', 'Reviewing structure'),
                    'rollback': t('studio.ghost.rollback', 'Revert change'),
                    'rollback-title': t('studio.ghost.rollbackTitle', 'Revert intervention'),
                  }}
                />

                {/* Concurrent Remote Human Operators Cursors */}
                <RemoteOperatorCursors cursors={remoteCursors} />

              <div
                className={`zv-canvas-variants-grid zv-canvas-variants-grid--${effectiveArtboardLayout} zv-canvas-variants-grid--1-up--${viewportDevice}`}
                role="region"
                aria-label="3-Up Variants"
                style={{
                  transform: `translate(${panOffset.x}px, ${panOffset.y}px) scale(${effectiveZoom})`,
                  transition: isPanning ? 'none' : 'transform 0.5s cubic-bezier(0.175, 0.885, 0.32, 1.275)',
                  transformOrigin: 'top center',
                }}
              >
                <AnimatePresence>
                  {resolvedVariants
                    .filter((variant) => effectiveArtboardLayout !== '1-up' || variant.id === effectiveActiveVariantId)
                    .map((variant, index) => {
                      const isActive = variant.id === effectiveActiveVariantId;
                      return (
                        <motion.article
                          key={variant.id}
                          initial={{ opacity: 1, scale: 1 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0, scale: 0.98 }}
                          transition={{ duration: 0.2 }}
                          className={`zv-canvas-variant-card ${effectiveArtboardLayout === '1-up' ? 'zv-canvas-variant-card--1up zv-canvas-artboard-frame' : ''} ${isActive ? 'zv-canvas-variant-card--active' : ''} ${hoveredVariantId === variant.id ? 'zv-canvas-variant-card--hover' : ''}`}
                          data-variant-id={variant.id}
                          onMouseEnter={() => setHoveredVariantId(variant.id)}
                          onMouseLeave={() => setHoveredVariantId(null)}
                        >
                          {effectiveArtboardLayout !== '1-up' && (
                            <header className="zv-canvas-variant-header">
                              <div className="zv-canvas-variant-title-wrap">
                                <span className="zv-canvas-variant-badge">
                                  {String.fromCharCode(65 + index)}
                                </span>
                                <h3 className="zv-canvas-variant-title">{variant.label || variant.name || variant.id}</h3>
                              </div>
                              {isActive ? (
                                <span className="zv-badge zv-badge--success zv-badge--xs">ACTIVE</span>
                              ) : null}
                            </header>
                          )}

                          <div
                            className={`zv-canvas-variant-preview-wrapper ${effectiveArtboardLayout === '1-up' ? 'zv-canvas-variant-preview-wrapper--1up zv-canvas-artboard-frame' : ''} ${isCommentModeActive ? 'zv-canvas-variant-preview-wrapper--comment-mode' : ''}`}
                            onClick={effectiveArtboardLayout !== '1-up' ? handleMockupClick : undefined}
                          >
                            {viewportDevice === 'mobile' ? (
                              <div
                                className={`zv-device-frame zv-device-frame--mobile zv-device-frame--${mobileDeviceModel} ${isGenerating ? 'zv-device-frame--generating' : ''} ${isCommentModeActive ? 'zv-device-frame--comment-mode' : ''}`}
                                onClick={handleMockupClick}
                              >
                                {isGenerating && <div className="zv-border-beam" aria-hidden="true" />}
                                {mobileDeviceModel === 'iphone-17-pro' && (
                                  <div className={`zv-iphone-header ${isDarkMode ? 'zv-iphone-header--dark' : 'zv-iphone-header--light'}`}>
                                    <span className="zv-iphone-time">9:41</span>
                                    <div className={`zv-iphone-dynamic-island zv-iphone-dynamic-island--17 ${isGenerating ? 'zv-dynamic-island--active' : ''}`}>
                                      <div className="zv-dynamic-island-sensor" />
                                      <div className="zv-dynamic-island-camera" />
                                      {isGenerating && (
                                        <div className="zv-dynamic-island-waveform" aria-hidden="true">
                                          <span className="zv-wave-bar" />
                                          <span className="zv-wave-bar" />
                                          <span className="zv-wave-bar" />
                                          <span className="zv-wave-bar" />
                                        </div>
                                      )}
                                    </div>
                                    <div className="zv-iphone-status-icons">
                                      <Wifi size={13} strokeWidth={2} />
                                      <Battery size={15} strokeWidth={2} />
                                    </div>
                                  </div>
                                )}
                                {mobileDeviceModel === 'galaxy-s26-ultra' && (
                                  <div className={`zv-samsung-header ${isDarkMode ? 'zv-iphone-header--dark' : 'zv-iphone-header--light'}`}>
                                    <span className="zv-samsung-time">10:08</span>
                                    <div className="zv-samsung-punch-hole" />
                                    <div className="zv-samsung-status-icons">
                                      <span>5G</span>
                                      <Wifi size={13} strokeWidth={2} />
                                      <Battery size={15} strokeWidth={2} />
                                    </div>
                                  </div>
                                )}
                                {mobileDeviceModel === 'xiaomi-15-pro' && (
                                  <div className={`zv-xiaomi-header ${isDarkMode ? 'zv-iphone-header--dark' : 'zv-iphone-header--light'}`}>
                                    <span className="zv-xiaomi-time">12:00</span>
                                    <div className="zv-xiaomi-punch-hole" />
                                    <div className="zv-xiaomi-status-icons">
                                      <Wifi size={13} strokeWidth={2} />
                                      <Battery size={15} strokeWidth={2} />
                                    </div>
                                  </div>
                                )}
                                <div className="zv-iphone-body">
                                  {isGenerating && (
                                    <div className="zv-studio-shimmer-skeleton" aria-live="polite" aria-busy="true">
                                      <div className="zv-skeleton-hero" />
                                      <div className="zv-skeleton-row">
                                        <div className="zv-skeleton-bar zv-skeleton-bar--w60" />
                                        <div className="zv-skeleton-bar zv-skeleton-bar--w40" />
                                      </div>
                                      <div className="zv-skeleton-card" />
                                      <div className="zv-skeleton-row">
                                        <div className="zv-skeleton-bar zv-skeleton-bar--w80" />
                                        <div className="zv-skeleton-bar zv-skeleton-bar--w50" />
                                      </div>
                                      <div className="zv-skeleton-shimmer-sweep" />
                                    </div>
                                  )}
                                  <iframe
                                    className="zv-canvas-variant-iframe zv-studio-prototype-iframe"
                                    title={`Preview ${variant.label || variant.name || variant.id}`}
                                    sandbox="allow-scripts allow-same-origin"
                                    src={variant.previewUrl || previewUrl || undefined}
                                    srcDoc={(!variant.previewUrl && !previewUrl) ? injectCanvasTelemetryAgent(variant.codeContent || controlledCodeContent || buildDefaultCanvasHtml(isDarkMode)) : undefined}
                                  />
                                </div>
                                {mobileDeviceModel === 'iphone-17-pro' && (
                                  <div className={`zv-iphone-home-indicator ${isDarkMode ? 'zv-iphone-home-indicator--dark' : ''}`} />
                                )}
                                {mobileDeviceModel === 'galaxy-s26-ultra' && <div className="zv-samsung-gesture-bar" />}
                                {mobileDeviceModel === 'xiaomi-15-pro' && <div className="zv-xiaomi-gesture-bar" />}
                                {pinsLayer}
                              </div>
                            ) : effectiveArtboardLayout === '1-up' ? (
                              <div
                                className={`zv-device-frame zv-device-frame--desktop ${isGenerating ? 'zv-device-frame--generating' : ''} ${isCommentModeActive ? 'zv-device-frame--comment-mode' : ''}`}
                                onClick={handleMockupClick}
                              >
                                {isGenerating && <div className="zv-border-beam" aria-hidden="true" />}
                                {isGenerating && (
                                  <div className="zv-studio-shimmer-skeleton zv-studio-shimmer-skeleton--desktop" aria-live="polite" aria-busy="true">
                                    <div className="zv-skeleton-hero" />
                                    <div className="zv-skeleton-row">
                                      <div className="zv-skeleton-bar zv-skeleton-bar--w60" />
                                      <div className="zv-skeleton-bar zv-skeleton-bar--w40" />
                                    </div>
                                    <div className="zv-skeleton-card" />
                                    <div className="zv-skeleton-shimmer-sweep" />
                                  </div>
                                )}
                                <iframe
                                  className="zv-canvas-variant-iframe zv-studio-prototype-iframe"
                                  title={`Preview ${variant.label || variant.name || variant.id}`}
                                  sandbox="allow-scripts allow-same-origin"
                                  src={variant.previewUrl || previewUrl || undefined}
                                  srcDoc={(!variant.previewUrl && !previewUrl) ? injectCanvasTelemetryAgent(
                                    variant.codeContent ||
                                    (variant as CanvasVariantItem & { previewHtml?: string }).previewHtml ||
                                    controlledCodeContent ||
                                    buildDefaultCanvasHtml(isDarkMode)
                                  ) : undefined}
                                />
                                {pinsLayer}
                              </div>
                            ) : (
                              variant.previewUrl || previewUrl ? (
                                <iframe
                                  className="zv-canvas-variant-iframe"
                                  title={`Preview ${variant.label || variant.name || variant.id}`}
                                  sandbox="allow-scripts allow-same-origin"
                                  src={variant.previewUrl || previewUrl || undefined}
                                />
                              ) : (
                                <iframe
                                  className="zv-canvas-variant-iframe"
                                  title={`Preview ${variant.label || variant.name || variant.id}`}
                                  sandbox="allow-scripts allow-same-origin"
                                  srcDoc={injectCanvasTelemetryAgent(variant.codeContent || controlledCodeContent || buildDefaultCanvasHtml(isDarkMode))}
                                />
                              )
                            )}
                            {effectiveArtboardLayout !== '1-up' && isActive && pinsLayer}
                          </div>

                          {effectiveArtboardLayout !== '1-up' && (
                            <footer className="zv-canvas-variant-footer">
                              <div className="zv-canvas-variant-stats">
                                <span>Round {variant.round || 1}</span>
                                <span>{variant.promptTokens ? `${variant.promptTokens} tokens` : 'Zero-cost'}</span>
                                {variant.summary ? <small className="zv-canvas-variant-summary">{variant.summary}</small> : null}
                              </div>
                              <button
                                type="button"
                                className={`zv-btn zv-btn--xs ${isActive ? 'zv-btn--ghost' : 'zv-btn--primary'}`}
                                disabled={isActive}
                                onClick={() => {
                                  setLocalActiveVariantId(variant.id);
                                  onSelectVariant?.(variant.id);
                                  if (typeof window !== 'undefined') {
                                    window.postMessage({ type: 'zavorth:design:select-variant', variantId: variant.id }, '*');
                                  }
                                }}
                              >
                                {isActive ? t('studio.variants.active', 'Active Variant') : t('studio.variants.selectActive', 'Select as Active')}
                              </button>
                            </footer>
                          )}
                        </motion.article>
                      );
                    })}
                </AnimatePresence>
              </div>

                {/* In-Canvas Studio Comment Card */}
                {isCommentCardOpen && (
                  <div className="zv-in-canvas-comment-card" role="dialog" aria-label="Add Canvas Comment">
                    <header className="zv-comment-card-header">
                      <span className="zv-comment-card-tag"><CritiqueIcon size={13} /> <span>Comment on Canvas</span></span>
                      <button
                        type="button"
                        className="zv-comment-card-close"
                        onClick={() => setIsCommentCardOpen(false)}
                        aria-label="Close Comment Card"
                      >
                        <CloseIcon />
                      </button>
                    </header>
                    <textarea
                      className="zv-comment-card-textarea"
                      value={commentCardText}
                      onChange={(e) => setCommentCardText(e.target.value)}
                      placeholder="Add design feedback or note on this element..."
                      rows={3}
                    />
                    <footer className="zv-comment-card-actions">
                      <button
                        type="button"
                        className="zv-btn zv-btn--xs zv-btn--ghost"
                        onClick={() => setIsCommentCardOpen(false)}
                      >
                        Discard
                      </button>
                      <button
                        type="button"
                        className="zv-btn zv-btn--xs zv-btn--secondary"
                        onClick={() => setIsCommentCardOpen(false)}
                      >
                        Queue
                      </button>
                      <button
                        type="button"
                        className="zv-btn zv-btn--xs zv-btn--studio-send"
                        onClick={handleCommentSend}
                      >
                        Send
                      </button>
                    </footer>
                  </div>
                )}

                {shareLinkToast && (
                  <div className="zv-studio-toast" role="status" aria-live="polite">
                    <span className="zv-toast-icon"><CheckIcon /></span>
                    <span>Share link copied to clipboard:</span>
                    <code>{shareLinkToast}</code>
                  </div>
                )}


              </div>

              {/* Docked Right Sidebar (320px) */}
              {isRightSidebarOpen && (
                <WidgetStudioSidebar
                  sidebarTab={sidebarTab}
                  setSidebarTab={setSidebarTab}
                  setIsTweaksOpen={setIsTweaksOpen}
                  setLocalInspectorDrawerOpen={setLocalInspectorDrawerOpen}
                  setLocalCritiqueDrawerOpen={setLocalCritiqueDrawerOpen}
                  setIsRightSidebarOpen={setIsRightSidebarOpen}
                  activeThemeKey={activeThemeKey}
                  setActiveThemeKey={setActiveThemeKey}
                  customColorHex={customColorHex}
                  setCustomColorHex={setCustomColorHex}
                  handleTweakToken={handleTweakToken}
                  t={t}
                  activeFontKey={activeFontKey}
                  setActiveFontKey={setActiveFontKey}
                  headingSizePercent={headingSizePercent}
                  setHeadingSizePercent={setHeadingSizePercent}
                  bodySizePercent={bodySizePercent}
                  setBodySizePercent={setBodySizePercent}
                  effectiveInspectedElement={effectiveInspectedElement}
                  inspectedText={inspectedText}
                  handleUpdateInspectedText={handleUpdateInspectedText}
                  handleCopyElementCss={handleCopyElementCss}
                  copiedCss={copiedCss}
                />
              )}
            </div>
          </div>
  );
}
