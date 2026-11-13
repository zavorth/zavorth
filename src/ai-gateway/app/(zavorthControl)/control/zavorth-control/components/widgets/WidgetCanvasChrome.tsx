'use client';

/**
 * WidgetCanvasChrome — the floating canvas chrome of the Zavorth Studio
 * surface (unified bottom dock, stitch tool dock, zoom toolbar), extracted
 * verbatim from ZavorthControlCanvasPanel (FASE 3). Client-pure
 * presentation: data and callbacks arrive exclusively via props.
 */
import type { CanvasVariantItem } from './canvasPanelTypes.js';
import {
  FitScreenIcon,
  HandPanIcon,
  Layout1UpIcon,
  Layout3UpIcon,
  LayoutGridIcon,
  MinimizeIcon,
  PointerCursorIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from './canvasStudioIcons.js';

import { motion } from 'framer-motion';
import { Frame, Hand, MousePointer2 } from '@/shared/lib/icons';

export interface WidgetBottomDockProps {
  t: (key: string, fallback: string) => string;
  resolvedVariants: CanvasVariantItem[];
  effectiveActiveVariantId: string | null | undefined;
  setLocalActiveVariantId: (variantId: string) => void;
  onSelectVariant?: (variantId: string) => void;
  isRightSidebarOpen: boolean;
}

export interface WidgetToolDockProps {
  isRightSidebarOpen: boolean;
  canvasTool: 'select' | 'frame' | 'pan';
  setCanvasTool: (tool: 'select' | 'frame' | 'pan') => void;
  t: (key: string, fallback: string) => string;
}

export interface WidgetZoomToolbarProps {
  t: (key: string, fallback: string) => string;
  effectiveZoom: number;
  handleZoomIn: () => void;
  handleZoomOut: () => void;
  handleZoomReset: () => void;
  isRightSidebarOpen: boolean;
}

export function WidgetBottomDock({
  t,
  resolvedVariants,
  effectiveActiveVariantId,
  setLocalActiveVariantId,
  onSelectVariant,
  isRightSidebarOpen,
}: WidgetBottomDockProps) {
  return (
        <div className={`zv-studio-unified-dock ${isRightSidebarOpen ? 'zv-studio-unified-dock--with-sidebar' : ''}`} data-testid="zv-studio-unified-dock">
          <div className="zv-studio-dock-variants zv-canvas-variant-nav-pills" role="tablist" aria-label="Variant Switcher">
            {resolvedVariants.map((variant, index) => {
              const isSelected = variant.id === effectiveActiveVariantId;
              return (
                <button
                  key={variant.id}
                  type="button"
                  className={`zv-variant-nav-pill ${isSelected ? 'zv-variant-nav-pill--active' : ''}`}
                  onClick={() => {
                    setLocalActiveVariantId(variant.id);
                    onSelectVariant?.(variant.id);
                  }}
                >
                  <span className="zv-variant-pill-badge">{String.fromCharCode(65 + index)}</span>
                  <span className="zv-variant-pill-label">{variant.label || variant.name || variant.id}</span>
                </button>
              );
            })}
          </div>
        </div>
  );
}

export function WidgetToolDock({ canvasTool, setCanvasTool, t, isRightSidebarOpen }: WidgetToolDockProps) {
  return (
        <div
          className={`zv-stitch-tool-dock ${isRightSidebarOpen ? 'zv-stitch-tool-dock--with-sidebar' : ''}`}
          role="toolbar"
          aria-label="Canvas Interactive Tools"
        >
          <div className="zv-stitch-tool-dock__track">
            {[
              { id: 'select' as const, label: 'Pointer', shortcut: 'V', icon: MousePointer2 },
              { id: 'frame' as const, label: 'Frame / Area', shortcut: 'F', icon: Frame },
              { id: 'pan' as const, label: 'Hand Pan', shortcut: 'H / Space', icon: Hand },
            ].map((tool) => {
              const isActive = canvasTool === tool.id;
              const Icon = tool.icon;
              return (
                <button
                  key={tool.id}
                  type="button"
                  data-tool={tool.id}
                  className={`zv-stitch-tool-btn ${isActive ? 'zv-stitch-tool-btn--active' : ''}`}
                  onClick={() => setCanvasTool(tool.id)}
                  aria-label={`${tool.label} (${tool.shortcut})`}
                  aria-pressed={isActive}
                  title={`${tool.label} (${tool.shortcut})`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="zv-stitch-tool-active-pill"
                      transition={{ type: 'spring', stiffness: 380, damping: 30, mass: 0.55 }}
                      className="zv-stitch-tool-active-pill"
                    />
                  )}
                  <span className="zv-stitch-tool-btn__icon">
                    <Icon size={17} strokeWidth={isActive ? 2.2 : 1.75} aria-hidden="true" />
                  </span>
                </button>
              );
            })}
          </div>
        </div>
  );
}

export function WidgetZoomToolbar({
  t,
  effectiveZoom,
  handleZoomIn,
  handleZoomOut,
  handleZoomReset,
  isRightSidebarOpen,
}: WidgetZoomToolbarProps) {
  return (
        <div className={`zv-canvas-zoom-toolbar ${isRightSidebarOpen ? 'zv-canvas-zoom-toolbar--with-sidebar' : ''}`} role="toolbar" aria-label="Canvas Zoom Controls">
          <button
            type="button"
            className="zv-canvas-zoom-btn"
            onClick={handleZoomOut}
            aria-label={t('studio.artboard.zoomOut', 'Zoom Out')}
            title={t('studio.artboard.zoomOut', 'Zoom Out')}
            disabled={effectiveZoom <= 0.5}
          >
            <ZoomOutIcon />
          </button>
          <button
            type="button"
            className="zv-canvas-zoom-level"
            onClick={handleZoomReset}
            aria-label={t('studio.artboard.zoomReset', 'Reset Zoom (100%)')}
            title={t('studio.artboard.zoomReset', 'Reset Zoom (100%)')}
          >
            <span className="zv-zoom-val">{Math.round(effectiveZoom * 100)}%</span>
          </button>
          <button
            type="button"
            className="zv-canvas-zoom-btn"
            onClick={handleZoomIn}
            aria-label={t('studio.artboard.zoomIn', 'Zoom In')}
            title={t('studio.artboard.zoomIn', 'Zoom In')}
            disabled={effectiveZoom >= 2.0}
          >
            <ZoomInIcon />
          </button>
          <button
            type="button"
            className="zv-canvas-zoom-btn zv-canvas-zoom-btn--fit"
            onClick={handleZoomReset}
            aria-label={t('studio.artboard.zoomReset', 'Reset Zoom (100%)')}
            title={t('studio.artboard.zoomReset', 'Reset Zoom (100%)')}
          >
            <FitScreenIcon />
          </button>
        </div>
  );
}
