import React, { useState, useEffect, useCallback, useRef } from 'react';
import { CanvasWorkspaceClient } from './CanvasWorkspaceClient';
import { ZavorthControlDeveloperWorkspace } from './ZavorthControlDeveloperWorkspace';
import { ZavorthControlSkillCatalog, ZavorthControlContextRail } from './ZavorthControlContextRail';
import { CanvasArtifactDrawer, type CanvasArtifact } from './CanvasArtifactDrawer';
import { ZavorthPdfViewer } from './ZavorthPdfViewer';
import type { ZavorthControlModel, ZavorthControlFocusedSectorViewModel } from './ZavorthControlControlShell';
import type { CanvasPanelProps } from './ZavorthControlCanvasPanel.js';
import type { CanvasRuntimeTelemetryBridge } from '../../../../../../domain/surface/canvas/index.js';

export type SidebarSlotId = 'studio' | 'terminal' | 'skills' | 'inspect' | 'pdf';

export interface ZavorthControlResizableSidebarProps {
  readonly initialSlot?: SidebarSlotId;
  readonly activeSlot?: SidebarSlotId;
  readonly onSelectSlot?: (slot: SidebarSlotId) => void;
  readonly onClose: () => void;
  readonly model: ZavorthControlModel;
  readonly viewModel: ZavorthControlFocusedSectorViewModel;
  readonly nexusWorkbench?: Record<string, unknown>;
  readonly defaultWidth?: number;
  readonly minWidth?: number;
  readonly maxWidth?: number;
  /** Extra canvas panel props forwarded into the Studio Canvas mount. */
  readonly canvasPanelProps?: CanvasPanelProps;
  /** Host-side telemetry bridge forwarded to the canvas workspace client. */
  readonly canvasRuntimeBridge?: CanvasRuntimeTelemetryBridge;
  /** Currently active visual artifact (ADR-001 unified right-sidebar integration). */
  readonly currentArtifact?: CanvasArtifact | null;
  /** PDF document payload when viewing or streaming a PDF on the surface. */
  readonly pdfData?: {
    readonly fileName?: string;
    readonly bytes?: Uint8Array | ArrayBuffer | string;
    readonly url?: string;
  } | null;
}

const SIDEBAR_TABS: readonly { readonly id: SidebarSlotId; readonly label: string; readonly icon: string }[] = [
  { id: 'studio', label: 'Studio / Artifacts', icon: '🎨' },
  { id: 'pdf', label: 'PDF Viewer', icon: '📄' },
  { id: 'inspect', label: 'Context & Timeline', icon: '🧭' },
  { id: 'skills', label: 'Skills', icon: '🧩' },
  { id: 'terminal', label: 'Terminal', icon: '⚡' },
];

export function ZavorthControlResizableSidebar({
  initialSlot = 'studio',
  activeSlot,
  onSelectSlot,
  onClose,
  model,
  viewModel,
  nexusWorkbench = {},
  defaultWidth = 560,
  minWidth = 360,
  maxWidth = 1100,
  canvasPanelProps,
  canvasRuntimeBridge,
  currentArtifact,
  pdfData,
}: ZavorthControlResizableSidebarProps) {
  const [currentSlot, setCurrentSlot] = useState<SidebarSlotId>(activeSlot || initialSlot);
  const [width, setWidth] = useState<number>(defaultWidth);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const [activePdf, setActivePdf] = useState<{
    fileName?: string;
    bytes?: Uint8Array | ArrayBuffer | string;
    url?: string;
  } | null>(pdfData || null);
  const isDraggingRef = useRef<boolean>(false);

  useEffect(() => {
    if (activeSlot && activeSlot !== currentSlot) {
      setCurrentSlot(activeSlot);
    }
  }, [activeSlot, currentSlot]);

  useEffect(() => {
    if (pdfData) {
      setActivePdf(pdfData);
    }
  }, [pdfData]);

  // Listen to external PDF open requests (e.g. from chat links or file citations)
  useEffect(() => {
    const handleOpenPdf = (e: Event) => {
      const customEvent = e as CustomEvent<{
        fileName?: string;
        bytes?: Uint8Array | ArrayBuffer | string;
        url?: string;
      }>;
      if (customEvent.detail) {
        setActivePdf(customEvent.detail);
        setCurrentSlot('pdf');
        onSelectSlot?.('pdf');
      }
    };
    window.addEventListener('zavorth:open-pdf', handleOpenPdf);
    return () => window.removeEventListener('zavorth:open-pdf', handleOpenPdf);
  }, [onSelectSlot]);

  const handleTabClick = (slotId: SidebarSlotId) => {
    setCurrentSlot(slotId);
    onSelectSlot?.(slotId);
  };

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setIsDragging(true);
    isDraggingRef.current = true;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  }, []);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDraggingRef.current) return;
      const windowWidth = window.innerWidth;
      const rawWidth = windowWidth - e.clientX;
      const clampedWidth = Math.max(minWidth, Math.min(maxWidth, Math.min(windowWidth - 320, rawWidth)));
      setWidth(clampedWidth);
    };

    const handleMouseUp = () => {
      if (isDraggingRef.current) {
        setIsDragging(false);
        isDraggingRef.current = false;
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [minWidth, maxWidth]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setWidth((prev) => Math.min(maxWidth, prev + 24));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setWidth((prev) => Math.max(minWidth, prev - 24));
    }
  };

  const toggleExpanded = () => {
    setIsExpanded((prev) => !prev);
  };

  /**
   * Renders the active content pane based on the selected slot.
   * - 'studio': Live Zavorth Studio Canvas connected via CanvasWorkspaceClient to /api/web/canvas/workspace.
   * - 'terminal': UI host shell for developer workspace / PTY terminal sessions (no simulated docker telemetry).
   * - 'skills': Modular skill ecosystem catalog rendered via ZavorthControlSkillCatalog.
   * - 'inspect': Live runtime telemetry and context rail via ZavorthControlContextRail.
   */
  const renderActiveContent = () => {
    switch (currentSlot) {
      case 'studio': {
        if (currentArtifact) {
          return (
            <div className="zv-resizable-sidebar__content-pane zv-resizable-sidebar__content-pane--canvas">
              <CanvasArtifactDrawer
                open={true}
                artifact={currentArtifact}
                onClose={() => {
                  onSelectSlot?.('inspect');
                  setCurrentSlot('inspect');
                }}
                embedded={true}
              />
            </div>
          );
        }
        // Typed props object spread into the client: CanvasWorkspaceClient
        // accepts `runtimeBridge` (wired by the controller lane in parallel),
        // and the spread keeps this shell compiling identically before and
        // after that prop lands on the client's public surface.
        const canvasClientProps: {
          panelProps: CanvasPanelProps;
          runtimeBridge?: CanvasRuntimeTelemetryBridge;
        } = {
          panelProps: { currentUser: model.operator?.userId || 'operator', ...canvasPanelProps },
          runtimeBridge: canvasRuntimeBridge,
        };
        return (
          <div className="zv-resizable-sidebar__content-pane zv-resizable-sidebar__content-pane--canvas">
            <CanvasWorkspaceClient {...canvasClientProps} />
          </div>
        );
      }
      case 'terminal':
        return (
          <div className="zv-resizable-sidebar__content-pane zv-resizable-sidebar__content-pane--terminal">
            <ZavorthControlDeveloperWorkspace model={model} />
          </div>
        );
      case 'skills':
        return (
          <div className="zv-resizable-sidebar__content-pane zv-resizable-sidebar__content-pane--scrollable">
            <ZavorthControlSkillCatalog viewModel={viewModel} />
          </div>
        );
      case 'pdf':
        return (
          <div className="zv-resizable-sidebar__content-pane zv-resizable-sidebar__content-pane--pdf h-full w-full">
            <ZavorthPdfViewer
              fileName={activePdf?.fileName || 'document.pdf'}
              bytes={activePdf?.bytes}
              url={activePdf?.url}
              onClose={() => {
                onSelectSlot?.('studio');
                setCurrentSlot('studio');
              }}
              onMaximize={toggleExpanded}
              isMaximized={isExpanded}
            />
          </div>
        );
      case 'inspect':
        return (
          <div className="zv-resizable-sidebar__content-pane zv-resizable-sidebar__content-pane--scrollable">
            <ZavorthControlContextRail
              viewModel={viewModel}
              nexusWorkbench={nexusWorkbench}
              onRunObservatoryQueryChange={() => {}}
              onResolveNexusApproval={() => {}}
              onRunNexusWorkbenchAction={() => {}}
            />
          </div>
        );
      default:
        return null;
    }
  };

  return (
    <>
      <div
        className={`zv-resizable-sidebar__resizer ${isDragging ? 'zv-resizable-sidebar__resizer--active' : ''}`}
        role="separator"
        tabIndex={0}
        aria-orientation="vertical"
        aria-label="Resize sidebar pane"
        aria-valuenow={width}
        aria-valuemin={minWidth}
        aria-valuemax={maxWidth}
        onMouseDown={handleMouseDown}
        onKeyDown={handleKeyDown}
      />
      <aside
        className={`zv-resizable-sidebar ${isExpanded ? 'zv-resizable-sidebar--expanded' : ''}`}
        style={{ width: isExpanded ? '100%' : `${width}px` }}
        data-testid="zv-resizable-sidebar"
      >
        <header className="zv-resizable-sidebar__header">
          <nav className="zv-resizable-sidebar__tabs" aria-label="Sidebar navigation tabs">
            {SIDEBAR_TABS.map((tab) => (
              <button
                type="button"
                key={tab.id}
                className={`zv-resizable-sidebar__tab-btn ${
                  currentSlot === tab.id ? 'zv-resizable-sidebar__tab-btn--active' : ''
                }`}
                onClick={() => handleTabClick(tab.id)}
              >
                <span className="zv-resizable-sidebar__tab-icon">{tab.icon}</span>
                <span className="zv-resizable-sidebar__tab-label">{tab.label}</span>
              </button>
            ))}
          </nav>
          <div className="zv-resizable-sidebar__actions">
            <button
              type="button"
              className="zv-resizable-sidebar__action-btn"
              title={isExpanded ? 'Restore Split View' : 'Maximize Sidebar'}
              aria-label={isExpanded ? 'Restore Split View' : 'Maximize Sidebar'}
              onClick={toggleExpanded}
            >
              {isExpanded ? '⤡' : '⤢'}
            </button>
            <button
              type="button"
              className="zv-resizable-sidebar__action-btn"
              title="Close Sidebar"
              aria-label="Close Sidebar"
              onClick={onClose}
            >
              ✕
            </button>
          </div>
        </header>
        <main className="zv-resizable-sidebar__body">{renderActiveContent()}</main>
      </aside>
    </>
  );
}
