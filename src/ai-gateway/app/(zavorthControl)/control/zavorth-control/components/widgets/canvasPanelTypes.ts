/**
 * canvasPanelTypes — public type surface of the ZavorthControlCanvasPanel
 * orchestrator. Extracted verbatim from the panel during the FASE 3
 * widget decomposition; the panel re-exports every type below so its
 * existing import surface (tests, CanvasWorkspaceClient, shells) stays
 * stable. Client-pure: type-only module, zero runtime code.
 */
import type * as React from 'react';
import type { SessionArtifactItem } from '../ZavorthControlArtifactsDrawer.js';
import type { ZavorthGhostCursorState } from '../ZavorthGhostCursor.js';
import type { RemoteOperatorCursorState } from '../RemoteOperatorCursor.js';
import type { CanvasPreviewRenderResult } from '../../../../../../../domain/surface/canvas/infrastructure/preview/ICanvasPreviewAdapter.js';
import type { CanvasRuntimeTelemetryBridge } from '../../../../../../../domain/surface/canvas/infrastructure/telemetry/CanvasRuntimeTelemetryBridge.js';

export type CanvasDesignPinStatus = 'open' | 'applying' | 'applied' | 'reverted' | 'dismissed';

export interface CanvasDesignPin {
  readonly id: string;
  readonly number: number;
  readonly xPercent: number;
  readonly yPercent: number;
  readonly body: string;
  readonly author: string;
  readonly createdAt: string;
  readonly status?: CanvasDesignPinStatus;
  readonly selectionId?: string;
  readonly commentId?: string;
  readonly targetSelector?: string | null;
  readonly targetComponent?: string | null;
  readonly targetFile?: string | null;
  readonly diffHash?: string | null;
  readonly diffSummary?: string | null;
  readonly previousAttemptId?: string | null;
  readonly resultingAttemptId?: string | null;
}

export type CanvasTabKind =
  | 'editor'
  | 'markdown'
  | 'diff'
  | 'nodemap'
  | 'artifacts'
  | 'logs'
  | 'variants'
  | 'tokens'
  | 'inspector'
  | 'critique';

export type CanvasTabId = CanvasTabKind | 'code' | 'preview' | 'spatial';

export type CanvasViewMode = 'split' | 'full' | 'collapsed' | 'variants-3up' | 'spatial';

export type CanvasInteractionMode = 'select' | 'frame' | 'pan';

/**
 * Preview pipeline compile status observed by the panel. Today only the
 * synchronous adapters are registered (idle → ready / error); 'compiling'
 * becomes reachable once a transforming adapter joins the registry.
 */
export type CanvasPreviewStatus = 'idle' | 'ready' | 'compiling' | 'error';

export type CanvasThemeKey = 'stone' | 'moss' | 'mist' | 'clay' | 'dusk' | 'sakura' | 'ink' | 'custom';
export type CanvasFontKey = 'inter' | 'playfair' | 'jetbrains' | 'syne';

export interface CanvasVariantItem {
  id: string;
  label: string;
  name?: string;
  codeContent?: string;
  previewUrl?: string | null;
  round?: number;
  promptTokens?: number;
  completionTokens?: number;
  estimatedCostUsd?: number;
  status?: string;
  summary?: string;
}

export interface CanvasCritiqueIssue {
  id: string;
  label: string;
  severity: 'low' | 'medium' | 'high';
  category?: string;
  fixAvailable?: boolean;
}

export interface CanvasCritiqueReport {
  score: number;
  complianceLevel?: 'AA' | 'AAA' | 'FAIL';
  issues: CanvasCritiqueIssue[];
  autoFixApplied?: boolean;
  summary?: string;
  a11yAudit?: {
    score?: number;
    passed?: boolean;
    contrastIssues?: readonly unknown[];
    tapTargetIssues?: readonly unknown[];
    semanticIssues?: readonly unknown[];
    focusIssues?: readonly unknown[];
    colorBlindWarnings?: readonly unknown[];
  };
}

export interface CanvasInspectedElement {
  selector: string;
  stableId?: string | null;
  tag?: string;
  dimensions?: { x?: number; y?: number; width: number; height: number };
  styles?: Record<string, string>;
  text?: string;
}

export interface CanvasActiveDocument {
  id: string;
  title: string;
  filename?: string;
  filePath?: string;
  content: string;
  language?: string;
  diffText?: string;
  patchText?: string;
  oldCode?: string;
  newCode?: string;
  isDirty?: boolean;
  readOnly?: boolean;
}

export interface CanvasLogItem {
  id: string;
  timestamp: string | number;
  level: 'info' | 'warn' | 'error' | 'debug';
  message: string;
  source?: string;
}

export interface CanvasEntityPosition {
  x: number;
  y: number;
  width?: number;
  height?: number;
}

export interface CanvasSourceRef {
  plane: string;
  id: string | null;
  kind: string;
  path: string | null;
  command: string | null;
  live: boolean;
}

export interface CanvasAttachment {
  id: string;
  entityId: string;
  kind: 'screenshot' | 'replay' | 'artifact' | 'diff' | 'file';
  ref: string;
  title: string;
  status: 'waiting_approval' | 'approved' | 'revoked';
  mutationPlanId: string | null;
  createdAt: string;
  createdBy: string | null;
}

export interface CanvasEntity {
  id: string;
  kind: 'chat' | 'file' | 'diff' | 'diagram' | 'task' | 'node' | 'automation' | 'approval' | 'artifact' | 'eval';
  title: string;
  summary: string;
  status: 'healthy' | 'attention' | 'critical' | 'idle' | 'waiting_approval' | 'blocked';
  position: CanvasEntityPosition;
  compact?: boolean;
  mutable?: boolean;
  sourceRef?: CanvasSourceRef;
  metadata?: Record<string, unknown>;
  attachments?: CanvasAttachment[];
  actions?: Array<{
    id: string;
    label: string;
    command: string | null;
    mutationRequired: boolean;
  }>;
}

export interface CanvasLock {
  entityId: string;
  owner: string;
  acquiredAt: string;
  expiresAt: string;
  mutationPlanId: string | null;
}

export interface CanvasWorkspaceDiagram {
  id: string;
  title: string;
  kind: 'flowchart' | 'sequence';
  mermaid: string;
  sourceRefs?: CanvasSourceRef[];
}

export interface CanvasWorkspaceSnapshot {
  generatedAt: string;
  workspaceRoot: string;
  summary: {
    posture: 'healthy' | 'attention' | 'critical';
    entities: number;
    locks?: number;
    approvals?: number;
    diagrams?: number;
    [key: string]: unknown;
  };
  entities: CanvasEntity[];
  locks?: CanvasLock[];
  diagrams?: CanvasWorkspaceDiagram[];
  [key: string]: unknown;
}

export interface CanvasPanelProps {
  initialTab?: CanvasTabKind | CanvasTabId;
  activeTab?: CanvasTabKind | CanvasTabId;
  initialSidebarTab?: 'tweaks' | 'inspector';
  initialViewportDevice?: 'desktop' | 'tablet' | 'mobile';
  activeSessionId?: string;
  codeContent?: string;
  codeLanguage?: string;
  /**
   * Live-edit debounce window (ms) applied between typing and the preview /
   * persistence callbacks (onCodeChange, onDocumentContentChange).
   * Default 300.
   */
  codeSyncDelayMs?: number;
  markdownContent?: string;
  diffOriginal?: string;
  diffModified?: string;
  diffFilename?: string;
  diffText?: string;
  patchText?: string;
  splitRatio?: number; // 0.2 to 0.8 or 20 to 80
  isFullScreen?: boolean;
  viewMode?: CanvasViewMode;
  documents?: CanvasActiveDocument[];
  activeDocument?: CanvasActiveDocument | null;
  activeDocumentId?: string;
  snapshot?: CanvasWorkspaceSnapshot | null;
  artifacts?: SessionArtifactItem[];
  logs?: CanvasLogItem[];
  currentUser?: string;
  readOnly?: boolean;
  isOpen?: boolean;
  onCodeChange?: (newCode: string) => void;
  onMarkdownChange?: (newMarkdown: string) => void;
  onApplyDiff?: (filename: string) => void;
  onClose?: () => void;
  onTabChange?: (tab: CanvasTabKind) => void;
  onSplitRatioChange?: (ratio: number) => void;
  onViewModeChange?: (mode: CanvasViewMode) => void;
  onSelectDocument?: (docId: string) => void;
  onCloseDocument?: (docId: string) => void;
  onDocumentContentChange?: (docId: string, newContent: string) => void;
  onExecuteCode?: (code: string, language?: string) => Promise<{ stdout?: string; stderr?: string; exitCode?: number } | void> | void;
  onAcceptHunk?: (hunkId: string | number) => void;
  onRejectHunk?: (hunkId: string | number) => void;
  onAcceptAllHunks?: () => void;
  onRejectAllHunks?: () => void;
  onSaveLayout?: (entityId: string, position: Partial<CanvasEntityPosition>) => Promise<void> | void;
  onAcquireLock?: (entityId: string, ttlMs?: number) => Promise<void> | void;
  onReleaseLock?: (entityId: string) => Promise<void> | void;
  onApprovePlan?: (planId: string) => Promise<void> | void;
  onDownloadArtifact?: (artifact: SessionArtifactItem) => void;
  onExport?: (format: 'file' | 'diff' | 'markdown' | 'json') => void;
  previewUrl?: string | null;
  designMode?: 'draft' | 'review' | 'publish';
  variants?: CanvasVariantItem[];
  activeVariantId?: string | null;
  artboardLayout?: '1-up' | '3-up' | 'grid';
  onArtboardLayoutChange?: (layout: '1-up' | '3-up' | 'grid') => void;
  zoom?: number;
  onZoomChange?: (zoom: number) => void;
  tokens?: Record<string, string>;
  critique?: CanvasCritiqueReport | null;
  inspectedElement?: CanvasInspectedElement | null;
  onSelectVariant?: (variantId: string) => void;
  onAutoFixA11y?: () => void;
  onDesignModeChange?: (mode: 'draft' | 'review' | 'publish') => void;
  onPromptSubmit?: (prompt: string) => Promise<void> | void;
  verifierStatus?: 'verified' | 'evaluating' | 'mutating' | 'attention' | 'idle';
  verifierLabel?: string;
  activeRound?: number;
  isGenerating?: boolean;
  ghostCursor?: ZavorthGhostCursorState;
  remoteCursors?: RemoteOperatorCursorState[];
  isInspectorDrawerOpen?: boolean;
  onToggleInspectorDrawer?: (open: boolean) => void;
  isCritiqueDrawerOpen?: boolean;
  onToggleCritiqueDrawer?: (open: boolean) => void;
  locale?: string;
  t?: (key: string, fallback?: string) => string;
  pins?: CanvasDesignPin[];
  onAddPin?: (pin: CanvasDesignPin) => void | Promise<void>;
  onCommitMicroInput?: (pin: CanvasDesignPin) => void | Promise<void>;
  onDeletePin?: (pinId: string) => void | Promise<void>;
  onApplyPin?: (pinId: string) => void | Promise<void>;
  onRevertPin?: (pinId: string) => void | Promise<void>;
  isCommentMode?: boolean;
  onToggleCommentMode?: (active: boolean) => void;
  isMicroInputOpen?: boolean;
  onToggleMicroInput?: (open: boolean) => void;
  onClearSelection?: () => void;
  /**
   * Headless render slot for preview pipeline statuses (adapter 'error' /
   * 'compiling' outcomes). Absent by default: non-ready outcomes render
   * nothing and the plain code block keeps showing the artifact unchanged.
   */
  renderPreviewStatus?: (result: CanvasPreviewRenderResult) => React.ReactNode;
  /** Fired on preview compile-status transitions ('idle' | 'ready' | 'compiling' | 'error'). */
  onPreviewStatusChange?: (status: CanvasPreviewStatus) => void;
  /**
   * Host-side telemetry bridge for preview runtimes. Accepted for
   * composition-root wiring; controller attachment is owned by the runtime
   * bridge lane.
   */
  runtimeBridge?: CanvasRuntimeTelemetryBridge;
}

export type ZavorthControlCanvasPanelProps = CanvasPanelProps;
