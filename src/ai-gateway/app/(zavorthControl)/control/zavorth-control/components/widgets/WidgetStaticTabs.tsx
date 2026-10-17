'use client';

/**
 * WidgetStaticTabs — the small Tab 3 (unified/split diff viewer) and Tab 5
 * (session artifacts drawer) surfaces of the Zavorth Studio canvas,
 * extracted verbatim from ZavorthControlCanvasPanel (FASE 3). Client-pure
 * presentation: data and callbacks arrive exclusively via props.
 */
import { ZavorthControlDiffViewer } from '../ZavorthControlDiffViewer.js';
import {
  ZavorthControlArtifactsDrawer,
  type SessionArtifactItem,
} from '../ZavorthControlArtifactsDrawer.js';

import { FileIcon } from './canvasStudioIcons.js';
import type { CanvasActiveDocument, CanvasTabKind } from './canvasPanelTypes.js';

export interface WidgetDiffTabProps {
  diffOriginal: string | undefined;
  diffModified: string | undefined;
  diffFilename: string | undefined;
  diffText: string | undefined;
  patchText: string | undefined;
  activeDoc: CanvasActiveDocument | null | undefined;
  localCode: string;
  handleTabSelect: (tab: CanvasTabKind) => void;
  onAcceptHunk?: (hunkId: string | number) => void;
  onRejectHunk?: (hunkId: string | number) => void;
  onAcceptAllHunks?: () => void;
  onRejectAllHunks?: () => void;
  onApplyDiff?: (filename: string) => void;
}

export interface WidgetArtifactsTabProps {
  artifacts: SessionArtifactItem[];
  onDownloadArtifact?: (artifact: SessionArtifactItem) => void;
  handleTabSelect: (tab: CanvasTabKind) => void;
}

export function WidgetDiffTab({
  diffOriginal,
  diffModified,
  diffFilename,
  diffText,
  patchText,
  activeDoc,
  localCode,
  handleTabSelect,
  onAcceptHunk,
  onRejectHunk,
  onAcceptAllHunks,
  onRejectAllHunks,
  onApplyDiff,
}: WidgetDiffTabProps) {
  return (
          <div id="zv-canvas-diff-panel" role="tabpanel" className="zv-canvas-view-container zv-canvas-diff-view" data-testid="zv-canvas-diff-view">
            <div className="zv-canvas-diff-toolbar">
              <div className="zv-canvas-diff-meta">
                <span className="zv-diff-icon"><FileIcon /></span>
                <strong>{diffFilename || activeDoc?.filename || 'workspace.diff'}</strong>
              </div>
              <button
                type="button"
                className="zv-btn zv-btn--xs zv-btn--success"
                onClick={() => onApplyDiff?.(diffFilename || activeDoc?.filename || 'workspace.diff')}
              >
                Apply Diff to Workspace
              </button>
            </div>

            <ZavorthControlDiffViewer
              filename={diffFilename || activeDoc?.filename}
              filePath={diffFilename || activeDoc?.filePath}
              oldCode={diffOriginal || activeDoc?.oldCode}
              newCode={diffModified || activeDoc?.newCode || localCode}
              diffText={diffText || activeDoc?.diffText}
              patchText={patchText || activeDoc?.patchText}
              onAcceptHunk={onAcceptHunk}
              onRejectHunk={onRejectHunk}
              onAcceptAll={onAcceptAllHunks}
              onRejectAll={onRejectAllHunks}
            />
          </div>
  );
}

export function WidgetArtifactsTab({ artifacts, onDownloadArtifact, handleTabSelect }: WidgetArtifactsTabProps) {
  return (
          <div id="zv-canvas-artifacts-panel" role="tabpanel" className="zv-canvas-view-container zv-canvas-artifacts-view" data-testid="zv-canvas-artifacts-view">
            <ZavorthControlArtifactsDrawer
              isOpen={true}
              open={true}
              onClose={() => handleTabSelect('editor')}
              artifacts={artifacts}
              onDownloadArtifact={onDownloadArtifact}
            />
          </div>
  );
}
