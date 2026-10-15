import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles,
  Code2,
  Type,
  BookOpen,
  Eye,
  GitCompare,
  Network,
  Box,
  ScrollText,
  Columns3,
  Palette,
  Search,
  Monitor,
  Tablet,
  Smartphone,
  Sliders,
  ShieldCheck,
  PanelRight,
  Zap,
  Check,
  MessageSquare,
  AlertTriangle,
  FileText,
  X,
  Copy,
  Terminal,
  Lock,
  Square,
  LayoutGrid,
  ZoomIn,
  ZoomOut,
  Maximize,
  Columns2,
  Maximize2,
  Minimize2,
  MousePointer,
  MousePointer2,
  Frame,
  Hand,
  Sun,
  Moon,
  Share2,
  ChevronDown,
  ArrowUp,
  Layers,
  Wifi,
  Battery,
  Download,
  Undo2,
  Loader2,
  CheckCircle2,
  AlignLeft,
  AlignCenter,
  AlignRight,
  RotateCcw,
  Edit3,
} from 'lucide-react';
import { ZavorthControlDiffViewer } from './ZavorthControlDiffViewer.js';
import { ZavorthControlCodeBlock } from './ZavorthControlCodeBlock.js';
import {
  ZavorthControlArtifactsDrawer,
  type SessionArtifactItem,
} from './ZavorthControlArtifactsDrawer.js';
import {
  ZavorthGhostCursor,
  type ZavorthGhostCursorState,
} from './ZavorthGhostCursor.js';
import { ZavorthStitchMeshBackground } from './ZavorthStitchMeshBackground.js';
import {
  RemoteOperatorCursors,
  type RemoteOperatorCursorState,
} from './RemoteOperatorCursor.js';
import { ZavorthControlTerminal } from './ZavorthControlTerminal.js';
import {
  ZavorthMalleableElementEditor,
  type CanvasTransformMatrix,
  type SelectedNodeTarget,
} from '../../../../../../domain/surface/presentation/components/ZavorthMalleableElementEditor.js';
import {
  CodeSyncGate,
  CanvasPreviewRegistry,
  createCanvasRuntimeBridgeScript,
  type CanvasConsoleEntry,
  type CanvasPreviewArtifact,
  type CanvasPreviewRenderResult,
  type CanvasRuntimeTelemetryBridge,
} from '../../../../../../domain/surface/canvas/index.js';
import { getCanvasPreviewRegistry } from '../../../../../../services/canvas/CanvasPreviewRegistryService.js';
import {
  useCanvasRuntimeController,
} from '../../../../../../domain/surface/canvas/presentation/hooks/useCanvasRuntimeController.js';
import { HttpCanvasCodeRepairAdapter } from './CanvasCodeHealHttpAdapter.js';
import {
  requestEditorCodeHeal,
  type CanvasEditorCodeHealInput,
  type CanvasEditorCodeHealResult,
} from '../../../../../../domain/surface/canvas/application/services/CanvasEditorCodeHealService.js';
import {
  resolveCanvasLocaleFromCatalog,
} from '../../../../../../domain/surface/canvas/presentation/canvasLocaleCatalog.js';
import {
  CanvasRuntimeUxOverlay,
} from '../../../../../../domain/surface/canvas/presentation/components/CanvasRuntimeUxOverlay.js';

export {
  ZavorthGhostCursor,
  type ZavorthGhostCursorState,
  ZavorthControlTerminal,
  RemoteOperatorCursors,
  type RemoteOperatorCursorState,
  ZavorthMalleableElementEditor,
  type CanvasTransformMatrix,
  type SelectedNodeTarget,
};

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

/**
 * EN-first internal fallback dictionary for the studio surface. Keys are
 * gateway-Locales keys: runtime translations for 37+ languages are
 * supplied by the Locales pipeline (the `t` prop / window.ZavorthLocale) —
 * this map is only the English baseline used when the pipeline is
 * unavailable. No non-English fallback values live in code.
 */
const STUDIO_TRANSLATIONS_EN: Record<string, string> = {
  'studio.title': 'Zavorth Studio Workbench',
  'studio.tabs.editor': 'Code Editor',
  'studio.tabs.markdown': 'Live Markdown',
  'studio.tabs.diff': 'Diff Viewer',
  'studio.tabs.variants': 'Variants (3-Up)',
  'studio.tabs.tokens': 'Design Tokens',
  'studio.tabs.inspector': 'Inspector',
  'studio.tabs.critique': 'UI Critique',
  'studio.drawers.inspectorBtn': 'Inspect',
  'studio.drawers.critiqueBtn': 'Review',
  'studio.drawers.studioTools': 'Studio Tools',
  'studio.drawers.close': 'Close Drawer',
  'studio.drawers.toggleInspector': 'Toggle Element Inspector Drawer',
  'studio.drawers.toggleCritique': 'Toggle Accessibility Critique Drawer',
  'studio.artboard.layout1up': 'Focus 1-Up',
  'studio.artboard.layout3up': 'Comparative 3-Up',
  'studio.artboard.layoutGrid': 'Gallery Grid',
  'studio.artboard.zoomIn': 'Zoom In',
  'studio.artboard.zoomOut': 'Zoom Out',
  'studio.artboard.zoomReset': 'Reset Zoom (100%)',
  'studio.verifier.ready': 'Ready',
  'studio.composer.placeholder': 'Ask Zavorth to generate variants, adjust styles or critique the UI...',
  'studio.composer.send': 'Send Command',
  'studio.inspector.title': 'DOM Rail Element Inspector',
  'studio.inspector.activeSelector': 'Active Target Selector',
  'studio.inspector.activeProperties': 'Active Custom CSS Properties',
  'studio.inspector.contentTitle': 'Element Content',
  'studio.inspector.liveSync': 'Live Sync',
  'studio.inspector.textPlaceholder': 'Edit the text of the selected element...',
  'studio.inspector.typographyTitle': 'Typography',
  'studio.inspector.appearanceTitle': 'Colors & Border',
  'studio.inspector.spacingTitle': 'Spacing & Layout',
  'studio.critique.title': 'UI Critique & Quality Governance',
  'studio.critique.autoFix': 'Auto-Fix A11y (0 tokens)',
  'studio.critique.wcagStandard': 'WCAG 2.1 Level AA',
  'studio.critique.remediateAction': 'Auto-Fix Contrast & Targets',
  'studio.sidebar.critiqueTitle': 'Review & Quality',
  'studio.sidebar.autoFix': 'Auto-Fix',
  'studio.sidebar.inspectorTitle': 'Element Inspector',
  'studio.sidebar.activeSelector': 'Active Selector',
  'studio.assembly.creatingLayout': 'Creating layout...',
  'studio.assembly.applyingTokens': 'Applying tokens...',
  'studio.assembly.a11y': 'Validating accessibility...',
  'studio.assembly.ready': 'Done',
  'studio.element.heading': 'Heading',
  'studio.element.paragraph': 'Paragraph',
  'studio.element.button': 'Button',
  'studio.element.image': 'Image',
  'studio.element.text': 'Text',
  'studio.element.container': 'Container',
  'studio.element.generic': 'Element',
  'studio.malleable.title': 'Edit element',
  'studio.microInput.title': 'Edit element',
  'studio.microInput.editElement': 'Edit element',
  'studio.microInput.edit': 'Edit',
  'studio.microInput.placeholder': 'What would you like to change?',
  'studio.microInput.apply': 'Apply',
  'studio.microInput.cancel': 'Cancel',
  'studio.microInput.escToClose': 'Esc to close',
  'studio.microInput.hint': 'Enter to apply · Esc to cancel',
  'studio.ghost.resolvingAst': 'Resolving AST node',
  'studio.ghost.calculatingMutation': 'Calculating mutation',
  'studio.ghost.syncingCrdt': 'Syncing CRDT tree',
  'studio.ghost.inspecting': 'Inspecting',
  'studio.ghost.inspectingElement': 'Inspecting element',
  'studio.ghost.applyingPatch': 'Applying patch',
  'studio.ghost.optimizingContrast': 'Optimizing WCAG contrast',
  'studio.ghost.reviewingStructure': 'Reviewing structure',
  'studio.ghost.rollback': 'Revert change',
  'studio.ghost.rollbackTitle': 'Revert intervention',
  'studio.viewMode.code': 'Code',
  'studio.viewMode.preview': 'Preview',
  'studio.viewMode.split': 'Split View',
  'studio.editor.syncSaved': 'Saved',
  'studio.editor.syncing': 'Syncing...',
};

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

function getFriendlyElementLabel(
  tag?: string,
  stableId?: string,
  t?: (key: string, fallback: string) => string,
): string {
  const normalizedTag = (tag || '').toLowerCase();
  if (normalizedTag === 'h1' || normalizedTag === 'h2' || normalizedTag === 'h3' || normalizedTag === 'h4' || normalizedTag === 'h5' || normalizedTag === 'h6') {
    return t ? t('studio.element.heading', 'Heading') : 'Heading';
  }
  if (normalizedTag === 'p') {
    return t ? t('studio.element.paragraph', 'Paragraph') : 'Paragraph';
  }
  if (normalizedTag === 'button') {
    return t ? t('studio.element.button', 'Button') : 'Button';
  }
  if (normalizedTag === 'img' || normalizedTag === 'image' || normalizedTag === 'svg') {
    return t ? t('studio.element.image', 'Image') : 'Image';
  }
  if (normalizedTag === 'a' || normalizedTag === 'span') {
    return t ? t('studio.element.text', 'Text') : 'Text';
  }
  if (normalizedTag === 'section' || normalizedTag === 'article' || normalizedTag === 'div') {
    return t ? t('studio.element.container', 'Container') : 'Container';
  }
  if (stableId) {
    const cleanId = stableId.replace(/^n_/, '').replace(/_/g, ' ');
    return cleanId.charAt(0).toUpperCase() + cleanId.slice(1);
  }
  return t ? t('studio.element.generic', 'Element') : 'Element';
}

function downloadCanvasExport(format: 'file' | 'diff' | 'markdown' | 'json', code: string, markdown: string, diff: string, snapshot: CanvasWorkspaceSnapshot | null | undefined): void {
  if (typeof document === 'undefined') return;
  const content = format === 'markdown' ? markdown : format === 'diff' ? diff : format === 'json' ? JSON.stringify(snapshot || {}, null, 2) : code;
  const extension = format === 'markdown' ? 'md' : format === 'diff' ? 'diff' : format === 'json' ? 'json' : 'txt';
  const blob = new Blob([content], { type: format === 'json' ? 'application/json' : 'text/plain' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `zavorth-canvas.${extension}`;
  anchor.click();
  URL.revokeObjectURL(url);
}

/** Marker comment identifying an already-injected telemetry agent script. */
const CANVAS_TELEMETRY_AGENT_MARKER = '/* zavorth:telemetry-agent */';

/**
 * Self-contained telemetry agent script tag injected into preview srcDoc
 * documents. Built once at module load: `createCanvasRuntimeBridgeScript`
 * patches console, installs window.onerror / onunhandledrejection and
 * forwards envelopes over the canonical 'zavorth.canvas.telemetry' channel.
 */
const CANVAS_TELEMETRY_AGENT_SCRIPT = `<script>${CANVAS_TELEMETRY_AGENT_MARKER}\n${createCanvasRuntimeBridgeScript()}\n</script>`;

/**
 * Pure string helper (no DOM APIs) that injects the canvas runtime telemetry
 * agent as the FIRST element of <head>. Headless fragments fall back to a
 * position right after the <body> open tag, or a plain prepend when the
 * string has neither. Idempotent: html already carrying the agent marker is
 * returned untouched, so repeated injections never duplicate the script.
 */
export function injectCanvasTelemetryAgent(html: string): string {
  if (html.includes(CANVAS_TELEMETRY_AGENT_MARKER)) {
    return html;
  }
  const headOpen = /<head(\s[^>]*)?>/i.exec(html);
  if (headOpen) {
    const insertAt = headOpen.index + headOpen[0].length;
    return html.slice(0, insertAt) + CANVAS_TELEMETRY_AGENT_SCRIPT + html.slice(insertAt);
  }
  const bodyOpen = /<body(\s[^>]*)?>/i.exec(html);
  if (bodyOpen) {
    const insertAt = bodyOpen.index + bodyOpen[0].length;
    return html.slice(0, insertAt) + CANVAS_TELEMETRY_AGENT_SCRIPT + html.slice(insertAt);
  }
  return CANVAS_TELEMETRY_AGENT_SCRIPT + html;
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

function CanvasMermaid({ source, id }: { source: string; id: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    void import('mermaid').then(async ({ default: mermaid }) => {
      if (cancelled || !hostRef.current) return;
      try {
        mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'dark' });
        const rendered = await mermaid.render(`zv-canvas-mermaid-${id.replace(/[^a-z0-9]/gi, '-')}`, source);
        if (!cancelled && hostRef.current) hostRef.current.innerHTML = rendered.svg;
      } catch (renderError) {
        if (!cancelled) setError(renderError instanceof Error ? renderError.message : String(renderError));
      }
    }).catch((loadError: unknown) => setError(loadError instanceof Error ? loadError.message : String(loadError)));
    return () => { cancelled = true; };
  }, [id, source]);
  return error ? <div className="zv-canvas-diagram-error" role="alert">Diagram unavailable: {error}<pre>{source}</pre></div> : (
    <div>
      <div ref={hostRef} className="zv-canvas-mermaid" aria-label="Rendered Mermaid diagram" />
      <details className="zv-canvas-diagram-source"><summary>Diagram source</summary><pre>{source}</pre></details>
    </div>
  );
}

const StudioBrandIcon = ({ size = 15, className }: { size?: number; className?: string }) => (
  <Sparkles size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const CodeIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Code2 size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const EyeIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Eye size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const DiffIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <GitCompare size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const NodeMapIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Network size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const ArtifactsIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Box size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const LogsIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <ScrollText size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const VariantsIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Columns3 size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const TokensIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Palette size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const InspectorIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Search size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const DesktopIcon = ({ size = 12, className }: { size?: number; className?: string }) => (
  <Monitor size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const TabletIcon = ({ size = 12, className }: { size?: number; className?: string }) => (
  <Tablet size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const MobileIcon = ({ size = 12, className }: { size?: number; className?: string }) => (
  <Smartphone size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const SlidersIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Sliders size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const CritiqueIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <ShieldCheck size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const ZapIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Zap size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const CheckIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Check size={size} strokeWidth={2} className={className} aria-hidden="true" />
);

const LightningIcon = ({ size = 12, className }: { size?: number; className?: string }) => (
  <Zap size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const CommentBubbleIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <MessageSquare size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const AlertIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <AlertTriangle size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const FileIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <FileText size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const CloseIcon = ({ size = 11, className }: { size?: number; className?: string }) => (
  <X size={size} strokeWidth={2} className={className} aria-hidden="true" />
);

const CopyIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Copy size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const TerminalIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Terminal size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const LockIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Lock size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const Layout1UpIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Square size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const Layout3UpIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Columns3 size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const LayoutGridIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <LayoutGrid size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const ZoomInIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <ZoomIn size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const ZoomOutIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <ZoomOut size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const FitScreenIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Maximize size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const SplitIcon = ({ size = 12, className }: { size?: number; className?: string }) => (
  <Columns2 size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const ExpandIcon = ({ size = 12, className }: { size?: number; className?: string }) => (
  <Maximize2 size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const MinimizeIcon = ({ size = 12, className }: { size?: number; className?: string }) => (
  <Minimize2 size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const PointerCursorIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <MousePointer size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const HandPanIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Hand size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const SunIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Sun size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const MoonIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Moon size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const ShareLinkIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <Share2 size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

const SubmitArrowIcon = ({ size = 13, className }: { size?: number; className?: string }) => (
  <ArrowUp size={size} strokeWidth={2} className={className} aria-hidden="true" />
);

const ChevronDownIcon = ({ size = 11, className }: { size?: number; className?: string }) => (
  <ChevronDown size={size} strokeWidth={1.75} className={className} aria-hidden="true" />
);

/**
 * Normalizes tab names including aliases ('code' -> 'editor', 'preview' -> 'markdown', 'spatial' -> 'nodemap').
 */
function normalizeTabKind(tab?: CanvasTabKind | CanvasTabId): CanvasTabKind {
  if (!tab) return 'editor';
  if (tab === 'code') return 'editor';
  if (tab === 'preview') return 'markdown';
  if (tab === 'spatial') return 'nodemap';
  return tab as CanvasTabKind;
}

/**
 * Normalizes split ratio prop to a standard 0.2 - 0.8 fraction.
 */
function normalizeSplitRatio(ratio?: number): number {
  if (ratio === undefined || ratio === null || Number.isNaN(ratio)) return 0.35;
  const val = ratio > 1 ? ratio / 100 : ratio;
  return Math.min(0.8, Math.max(0.2, val));
}

/**
 * Lightweight safe Markdown live preview parser.
 */
function renderMarkdownContent(rawMarkdown: string): React.ReactNode {
  if (!rawMarkdown || !rawMarkdown.trim()) {
    return <p className="zv-canvas-markdown-empty">No markdown content to preview.</p>;
  }

  const lines = rawMarkdown.split(/\r?\n/);
  const elements: React.ReactNode[] = [];
  let inCodeBlock = false;
  let codeBlockLang = '';
  let codeBlockLines: string[] = [];
  let inTable = false;
  let tableHeaders: string[] = [];
  let tableRows: string[][] = [];

  const flushTable = (key: string) => {
    if (inTable && tableHeaders.length > 0) {
      elements.push(
        <div key={key} className="zv-canvas-md-table-wrap">
          <table className="zv-canvas-md-table">
            <thead>
              <tr>
                {tableHeaders.map((th, thIdx) => (
                  <th key={thIdx}>{th.trim()}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tableRows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {row.map((cell, cIdx) => (
                    <td key={cIdx}>{renderInlineMarkdown(cell.trim())}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      inTable = false;
      tableHeaders = [];
      tableRows = [];
    }
  };

  const flushCodeBlock = (key: string) => {
    if (inCodeBlock) {
      elements.push(
        <pre key={key} className="zv-canvas-md-code-block">
          <code className={`language-${codeBlockLang || 'text'}`}>
            {codeBlockLines.join('\n')}
          </code>
        </pre>
      );
      inCodeBlock = false;
      codeBlockLang = '';
      codeBlockLines = [];
    }
  };

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    const key = `md-line-${idx}`;

    // Code block toggle
    if (line.trim().startsWith('```')) {
      if (inCodeBlock) {
        flushCodeBlock(key);
      } else {
        flushTable(`flush-tbl-${idx}`);
        inCodeBlock = true;
        codeBlockLang = line.trim().slice(3).trim();
        codeBlockLines = [];
      }
      continue;
    }

    if (inCodeBlock) {
      codeBlockLines.push(line);
      continue;
    }

    // Table detection: line with pipes
    if (line.trim().startsWith('|') && line.trim().endsWith('|')) {
      const cells = line
        .trim()
        .slice(1, -1)
        .split('|');

      // Check if this is a separator line (|---|---|)
      const isSeparator = cells.every((c) => /^[\s-:]+$/.test(c));

      if (isSeparator) {
        // Just formatting separator
        continue;
      }

      if (!inTable) {
        inTable = true;
        tableHeaders = cells;
        tableRows = [];
      } else {
        tableRows.push(cells);
      }
      continue;
    } else if (inTable) {
      flushTable(key);
    }

    // Headings
    if (line.startsWith('# ')) {
      elements.push(<h1 key={key} className="zv-canvas-md-h1">{renderInlineMarkdown(line.slice(2))}</h1>);
      continue;
    }
    if (line.startsWith('## ')) {
      elements.push(<h2 key={key} className="zv-canvas-md-h2">{renderInlineMarkdown(line.slice(3))}</h2>);
      continue;
    }
    if (line.startsWith('### ')) {
      elements.push(<h3 key={key} className="zv-canvas-md-h3">{renderInlineMarkdown(line.slice(4))}</h3>);
      continue;
    }
    if (line.startsWith('#### ')) {
      elements.push(<h4 key={key} className="zv-canvas-md-h4">{renderInlineMarkdown(line.slice(5))}</h4>);
      continue;
    }

    // Task Checklist items
    const taskMatch = line.match(/^(\s*[-*]\s+)\[([ xX])\]\s+(.*)$/);
    if (taskMatch) {
      const checked = taskMatch[2].toLowerCase() === 'x';
      const labelText = taskMatch[3];
      elements.push(
        <div key={key} className={`zv-canvas-md-task ${checked ? 'zv-canvas-md-task--checked' : ''}`}>
          <input type="checkbox" checked={checked} readOnly className="zv-canvas-md-checkbox" />
          <span>{renderInlineMarkdown(labelText)}</span>
        </div>
      );
      continue;
    }

    // Unordered list item
    if (/^\s*[-*]\s+/.test(line)) {
      const listContent = line.replace(/^\s*[-*]\s+/, '');
      elements.push(
        <li key={key} className="zv-canvas-md-li">
          {renderInlineMarkdown(listContent)}
        </li>
      );
      continue;
    }

    // Blockquote
    if (line.startsWith('> ')) {
      elements.push(
        <blockquote key={key} className="zv-canvas-md-blockquote">
          {renderInlineMarkdown(line.slice(2))}
        </blockquote>
      );
      continue;
    }

    // Empty line
    if (!line.trim()) {
      elements.push(<div key={key} className="zv-canvas-md-spacer" />);
      continue;
    }

    // Standard paragraph
    elements.push(
      <p key={key} className="zv-canvas-md-p">
        {renderInlineMarkdown(line)}
      </p>
    );
  }

  if (inTable) flushTable('flush-final-tbl');
  if (inCodeBlock) flushCodeBlock('flush-final-code');

  return <div className="zv-canvas-markdown-body">{elements}</div>;
}

/**
 * Formats inline bold, italic, code, and strikethrough.
 */
function renderInlineMarkdown(text: string): React.ReactNode {
  // Simple token splitting for inline code and bold
  const tokens = text.split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code key={i} className="zv-canvas-md-inline-code">
          {tok.slice(1, -1)}
        </code>
      );
    }
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return <strong key={i}>{tok.slice(2, -2)}</strong>;
    }
    if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
      return <em key={i}>{tok.slice(1, -1)}</em>;
    }
    return tok;
  });
}

/**
 * ZavorthControlCanvasPanel Component
 * Interactive split-screen canvas workspace with 6 tab modes.
 */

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

export function ZavorthControlCanvasPanel({
  initialViewportDevice = 'desktop',
  initialSidebarTab,
  initialTab = initialSidebarTab ? 'variants' : 'editor',
  activeTab: controlledTab,
  activeSessionId,
  codeContent: controlledCodeContent,
  codeLanguage = 'typescript',
  markdownContent: controlledMarkdownContent,
  diffOriginal,
  diffModified,
  diffFilename,
  diffText,
  patchText,
  splitRatio: controlledSplitRatio = 0.5,
  isFullScreen = false,
  viewMode: controlledViewMode = 'split',
  documents = [],
  activeDocument: controlledActiveDoc,
  activeDocumentId: controlledActiveDocId,
  snapshot,
  artifacts = [],
  logs = [],
  currentUser = 'operator',
  readOnly = false,
  isOpen = true,
  onCodeChange,
  onMarkdownChange,
  onApplyDiff,
  onClose,
  onTabChange,
  onSplitRatioChange,
  onViewModeChange,
  onSelectDocument,
  onCloseDocument,
  onDocumentContentChange,
  onExecuteCode,
  onAcceptHunk,
  onRejectHunk,
  onAcceptAllHunks,
  onRejectAllHunks,
  onSaveLayout,
  onAcquireLock,
  onReleaseLock,
  onApprovePlan,
  onDownloadArtifact,
  onExport,
  previewUrl,
  designMode = 'draft',
  variants = [],
  activeVariantId,
  artboardLayout: controlledArtboardLayout,
  onArtboardLayoutChange,
  zoom: controlledZoom,
  onZoomChange,
  tokens = {},
  critique,
  inspectedElement,
  onSelectVariant,
  onAutoFixA11y,
  onDesignModeChange,
  onPromptSubmit,
  verifierStatus,
  verifierLabel,
  activeRound,
  isGenerating = false,
  ghostCursor,
  remoteCursors = [],
  isInspectorDrawerOpen: controlledInspectorDrawerOpen,
  onToggleInspectorDrawer,
  isCritiqueDrawerOpen: controlledCritiqueDrawerOpen,
  onToggleCritiqueDrawer,
  t: customT,
  pins: controlledPins,
  onAddPin,
  onCommitMicroInput,
  onDeletePin,
  onApplyPin,
  onRevertPin,
  isCommentMode: controlledCommentMode,
  onToggleCommentMode,
  isMicroInputOpen: controlledMicroInputOpen,
  onToggleMicroInput,
  onClearSelection,
  codeSyncDelayMs,
  renderPreviewStatus,
  onPreviewStatusChange,
  locale,
  // Accepted for composition-root wiring only; the controller attachment is
  // owned by the runtime bridge lane.
  runtimeBridge,
}: ZavorthControlCanvasPanelProps) {
  const t = useCallback(
    (key: string, fallback: string): string => {
      if (typeof customT === 'function') {
        return customT(key, fallback);
      }
      const internal = STUDIO_TRANSLATIONS_EN[key];
      if (internal) return internal;
      if (typeof window !== 'undefined') {
        const windowI18n = (window as unknown as { ZavorthLocale?: { t?: (k: string) => string } }).ZavorthLocale;
        if (typeof windowI18n?.t === 'function') {
          const translated = windowI18n.t(key);
          if (translated && translated !== key) return translated;
        }
      }
      return fallback;
    },
    [customT],
  );

  // Tabs State
  const [internalTab, setInternalTab] = useState<CanvasTabKind>(normalizeTabKind(controlledTab || initialTab));
  const currentTab = normalizeTabKind(controlledTab || internalTab);

  const resolvedVariants: CanvasVariantItem[] = useMemo(() => {
    if (variants && variants.length > 0) return variants.slice(0, 3);
    return [
      {
        id: 'var-alpha',
        label: 'Variant A — Core Layout',
        previewUrl: previewUrl || null,
        round: 1,
        promptTokens: 420,
        completionTokens: 890,
        estimatedCostUsd: 0.012,
        status: 'ready',
        summary: 'Standard layout matching brief tokens',
      },
      {
        id: 'var-beta',
        label: 'Variant B — Bold Modern',
        previewUrl: previewUrl ? `${previewUrl}${previewUrl.includes('?') ? '&' : '?'}v=b` : null,
        round: 1,
        promptTokens: 450,
        completionTokens: 910,
        estimatedCostUsd: 0.013,
        status: 'ready',
        summary: 'Elevated contrast with energetic accents',
      },
      {
        id: 'var-gamma',
        label: 'Variant C — Minimalist Editorial',
        previewUrl: previewUrl ? `${previewUrl}${previewUrl.includes('?') ? '&' : '?'}v=c` : null,
        round: 1,
        promptTokens: 410,
        completionTokens: 860,
        estimatedCostUsd: 0.011,
        status: 'ready',
        summary: 'Sparse typography-focused presentation',
      },
    ];
  }, [variants, previewUrl]);

  // Dynamic local fallbacks for bidirectional studio actions
  const [localActiveVariantId, setLocalActiveVariantId] = useState<string | null>(null);
  const effectiveActiveVariantId = activeVariantId ?? localActiveVariantId ?? resolvedVariants[0]?.id;

  const [internalArtboardLayout, setInternalArtboardLayout] = useState<'1-up' | '3-up' | 'grid'>(
    initialViewportDevice === 'mobile' ? '1-up' : '3-up'
  );
  const effectiveArtboardLayout = controlledArtboardLayout || internalArtboardLayout;

  const [internalZoom, setInternalZoom] = useState<number>(1.0);
  const effectiveZoom = controlledZoom !== undefined ? controlledZoom : internalZoom;
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const handleZoomIn = useCallback(() => {
    const next = Math.min(2.0, Math.round((effectiveZoom + 0.1) * 10) / 10);
    setInternalZoom(next);
    onZoomChange?.(next);
  }, [effectiveZoom, onZoomChange]);

  const handleZoomOut = useCallback(() => {
    const next = Math.max(0.5, Math.round((effectiveZoom - 0.1) * 10) / 10);
    setInternalZoom(next);
    onZoomChange?.(next);
  }, [effectiveZoom, onZoomChange]);

  const handleZoomReset = useCallback(() => {
    setInternalZoom(1.0);
    onZoomChange?.(1.0);
  }, [onZoomChange]);

  const handleArtboardLayoutChange = useCallback((layout: '1-up' | '3-up' | 'grid') => {
    setInternalArtboardLayout(layout);
    onArtboardLayoutChange?.(layout);
  }, [onArtboardLayoutChange]);

  const [canvasTool, setCanvasTool] = useState<CanvasInteractionMode>('select');
  const previousToolRef = useRef<CanvasInteractionMode>('select');
  const isSpacePressedRef = useRef(false);

  // Global CAD / Figma / Stitch shortcuts: V (Pointer), F (Frame), H (Hand), Spacebar hold to Pan
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      const isTyping =
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          (activeEl as HTMLElement).isContentEditable);
      if (isTyping) return;

      if (e.code === 'Space' && !e.repeat && !isSpacePressedRef.current) {
        isSpacePressedRef.current = true;
        previousToolRef.current = canvasTool;
        setCanvasTool('pan');
        e.preventDefault();
        return;
      }

      if (e.key === 'v' || e.key === 'V') {
        setCanvasTool('select');
      } else if (e.key === 'f' || e.key === 'F') {
        setCanvasTool('frame');
      } else if (e.key === 'h' || e.key === 'H') {
        setCanvasTool('pan');
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' && isSpacePressedRef.current) {
        isSpacePressedRef.current = false;
        setCanvasTool(previousToolRef.current);
        e.preventDefault();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [canvasTool]);
  const [isSubmittingPrompt, setIsSubmittingPrompt] = useState(false);

  const [localInspectorDrawerOpen, setLocalInspectorDrawerOpen] = useState(false);
  const effectiveInspectorDrawerOpen = controlledInspectorDrawerOpen ?? localInspectorDrawerOpen;

  const [localCritiqueDrawerOpen, setLocalCritiqueDrawerOpen] = useState(false);
  const effectiveCritiqueDrawerOpen = controlledCritiqueDrawerOpen ?? localCritiqueDrawerOpen;

  const toggleInspectorDrawer = useCallback(() => {
    const next = !effectiveInspectorDrawerOpen;
    setLocalInspectorDrawerOpen(next);
    onToggleInspectorDrawer?.(next);
  }, [effectiveInspectorDrawerOpen, onToggleInspectorDrawer]);

  const toggleCritiqueDrawer = useCallback(() => {
    const next = !effectiveCritiqueDrawerOpen;
    setLocalCritiqueDrawerOpen(next);
    onToggleCritiqueDrawer?.(next);
  }, [effectiveCritiqueDrawerOpen, onToggleCritiqueDrawer]);

  const [internalPins, setInternalPins] = useState<CanvasDesignPin[]>([]);
  const effectivePins = controlledPins ?? internalPins;

  const [inspectedSelection, setInspectedSelection] = useState<CanvasInspectedElement | null>(null);
  const effectiveInspectedElement = inspectedElement ?? inspectedSelection;
  const [inspectedText, setInspectedText] = useState<string>('Living Architecture Preview');
  const [copiedCss, setCopiedCss] = useState<boolean>(false);

  useEffect(() => {
    if (effectiveInspectedElement?.text) {
      setInspectedText(effectiveInspectedElement.text);
    }
  }, [effectiveInspectedElement?.text]);

  const handleUpdateInspectedText = useCallback((newText: string) => {
    setInspectedText(newText);
    if (typeof window !== 'undefined') {
      const payload = {
        type: 'zavorth:design:direct-edit',
        selector: effectiveInspectedElement?.selector,
        stableId: effectiveInspectedElement?.stableId,
        newText,
      };
      window.postMessage(payload, '*');
      const iframes = document.querySelectorAll('iframe');
      iframes.forEach((ifr) => {
        try {
          ifr.contentWindow?.postMessage(payload, '*');
        } catch {
          // cross-origin safe
        }
      });
    }
  }, [effectiveInspectedElement?.selector, effectiveInspectedElement?.stableId]);

  const handleCopyElementCss = useCallback(() => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      const selector = effectiveInspectedElement?.selector || 'main > header > h1';
      const styles = effectiveInspectedElement?.styles || {
        color: 'var(--zv-color-primary, #00e88f)',
        'font-size': '2.25rem',
        'font-weight': '700',
        'line-height': '1.25',
        'margin-bottom': '1rem',
      };
      const cssString = `${selector} {\n` +
        Object.entries(styles)
          .map(([k, v]) => `  ${k}: ${v};`)
          .join('\n') +
        '\n}';
      void navigator.clipboard.writeText(cssString);
      setCopiedCss(true);
      setTimeout(() => setCopiedCss(false), 2000);
    }
  }, [effectiveInspectedElement]);

  const [internalMicroInputOpen, setInternalMicroInputOpen] = useState<boolean>(false);
  const isMicroInputOpen = controlledMicroInputOpen !== undefined ? controlledMicroInputOpen : internalMicroInputOpen;
  const [microInputText, setMicroInputText] = useState<string>('');

  const setIsMicroInputOpen = useCallback(
    (open: boolean) => {
      if (onToggleMicroInput) {
        onToggleMicroInput(open);
      } else {
        setInternalMicroInputOpen(open);
      }
    },
    [onToggleMicroInput],
  );

  const prevSelectedNodeRef = useRef<string | null>(null);
  const currentNodeKey = effectiveInspectedElement
    ? (effectiveInspectedElement.stableId || effectiveInspectedElement.selector || effectiveInspectedElement.tag || 'selected')
    : null;

  useEffect(() => {
    if (prevSelectedNodeRef.current !== currentNodeKey) {
      setIsMicroInputOpen(false);
      setMicroInputText('');
      prevSelectedNodeRef.current = currentNodeKey;
    }
  }, [currentNodeKey, setIsMicroInputOpen]);

  const [internalCommentMode, setInternalCommentMode] = useState<boolean>(false);
  const isCommentModeActive = controlledCommentMode !== undefined ? controlledCommentMode : internalCommentMode;

  const [pendingPin, setPendingPin] = useState<{ xPercent: number; yPercent: number; number: number } | null>(null);
  const [pendingCommentText, setPendingCommentText] = useState('');
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);

  const toggleCommentMode = useCallback(() => {
    const next = !isCommentModeActive;
    if (onToggleCommentMode) {
      onToggleCommentMode(next);
    } else {
      setInternalCommentMode(next);
    }
    if (!next) {
      setPendingPin(null);
      setSelectedPinId(null);
    }
  }, [isCommentModeActive, onToggleCommentMode]);

  const handleMockupClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!isCommentModeActive) return;
      const target = e.target as HTMLElement;
      if (target.closest('.zv-design-pin-marker') || target.closest('.zv-linear-comment-popover')) {
        return;
      }
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const rawX = ((e.clientX - rect.left) / rect.width) * 100;
      const rawY = ((e.clientY - rect.top) / rect.height) * 100;
      const xPercent = Math.max(2, Math.min(98, Math.round(rawX * 10) / 10));
      const yPercent = Math.max(2, Math.min(98, Math.round(rawY * 10) / 10));
      setPendingPin({
        xPercent,
        yPercent,
        number: effectivePins.length + 1,
      });
      setPendingCommentText('');
      setSelectedPinId(null);
    },
    [isCommentModeActive, effectivePins.length]
  );

  const handleCreatePin = useCallback(async () => {
    if (!pendingPin || !pendingCommentText.trim()) return;
    const targetComp = effectiveInspectedElement?.tag
      ? `<${effectiveInspectedElement.tag.toLowerCase()}>`
      : (effectiveInspectedElement?.stableId || null);
    const targetSel = effectiveInspectedElement?.selector || null;
    const targetFl = diffFilename || 'src/components/CanvasPreview.tsx';

    const newPin: CanvasDesignPin = {
      id: `pin_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      number: pendingPin.number,
      xPercent: pendingPin.xPercent,
      yPercent: pendingPin.yPercent,
      body: pendingCommentText.trim(),
      author: currentUser || 'Operator',
      createdAt: new Date().toISOString(),
      status: 'open',
      targetComponent: targetComp,
      targetSelector: targetSel,
      targetFile: targetFl,
    };
    if (onAddPin) {
      await onAddPin(newPin);
    } else {
      setInternalPins((prev) => [...prev, newPin]);
    }
    setPendingPin(null);
    setPendingCommentText('');
  }, [pendingPin, pendingCommentText, currentUser, onAddPin, effectiveInspectedElement, diffFilename]);

  const handleCommitMicroInput = useCallback(
    async (text: string) => {
      if (!text.trim() || !effectiveInspectedElement) return;

      const targetComp = effectiveInspectedElement?.tag
        ? `<${effectiveInspectedElement.tag.toLowerCase()}>`
        : (effectiveInspectedElement?.stableId || null);
      const targetSel = effectiveInspectedElement?.selector || null;
      const targetFl = diffFilename || 'src/components/CanvasPreview.tsx';

      // Anchor pin cleanly at the top-left corner of the target node (Linear / Figma standard)
      const xPercent = effectiveInspectedElement.dimensions?.x !== undefined
        ? Math.max(2, Math.min(98, Math.round((effectiveInspectedElement.dimensions.x / 800) * 100)))
        : 6;
      const yPercent = effectiveInspectedElement.dimensions?.y !== undefined
        ? Math.max(2, Math.min(98, Math.round((effectiveInspectedElement.dimensions.y / 600) * 100)))
        : 16;

      const newPin: CanvasDesignPin = {
        id: `pin_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        number: effectivePins.length + 1,
        xPercent,
        yPercent,
        body: text.trim(),
        author: currentUser || 'Operator',
        createdAt: new Date().toISOString(),
        status: 'open',
        targetComponent: targetComp,
        targetSelector: targetSel,
        targetFile: targetFl,
      };

      if (onCommitMicroInput) {
        await onCommitMicroInput(newPin);
      } else if (onAddPin) {
        await onAddPin(newPin);
      } else {
        setInternalPins((prev) => [...prev, newPin]);
      }

      setIsMicroInputOpen(false);
      setMicroInputText('');
    },
    [effectiveInspectedElement, diffFilename, effectivePins.length, currentUser, onCommitMicroInput, onAddPin, setIsMicroInputOpen],
  );

  const handleDeletePin = useCallback(
    async (pinId: string) => {
      if (onDeletePin) {
        await onDeletePin(pinId);
      } else {
        setInternalPins((prev) => prev.filter((p) => p.id !== pinId));
      }
      if (selectedPinId === pinId) {
        setSelectedPinId(null);
      }
    },
    [onDeletePin, selectedPinId]
  );

  const [applyingPinId, setApplyingPinId] = useState<string | null>(null);

  const handleApplyPin = useCallback(
    async (pinId: string) => {
      if (applyingPinId) return;
      setApplyingPinId(pinId);
      try {
        if (onApplyPin) {
          await onApplyPin(pinId);
        } else {
          setInternalPins((prev) =>
            prev.map((p) =>
              p.id === pinId
                ? {
                    ...p,
                    status: 'applied',
                    diffHash: 'a1b2c3d',
                    diffSummary: 'Adjusted visual styling and typography tokens',
                  }
                : p,
            ),
          );
        }
      } catch (err) {
        console.error('[ZavorthControlCanvasPanel] Failed to apply pin mutation:', err);
      } finally {
        setApplyingPinId(null);
      }
    },
    [applyingPinId, onApplyPin],
  );

  const handleRevertPin = useCallback(
    async (pinId: string) => {
      if (applyingPinId) return;
      setApplyingPinId(pinId);
      try {
        if (onRevertPin) {
          await onRevertPin(pinId);
        } else {
          setInternalPins((prev) =>
            prev.map((p) => (p.id === pinId ? { ...p, status: 'reverted' } : p)),
          );
        }
      } catch (err) {
        console.error('[ZavorthControlCanvasPanel] Failed to revert pin mutation:', err);
      } finally {
        setApplyingPinId(null);
      }
    },
    [applyingPinId, onRevertPin],
  );

  const transformMatrix: CanvasTransformMatrix = useMemo(
    () => ({
      panX: panOffset.x,
      panY: panOffset.y,
      zoom: effectiveZoom,
    }),
    [panOffset.x, panOffset.y, effectiveZoom],
  );

  const selectedTarget: SelectedNodeTarget | null = useMemo(() => {
    if (!effectiveInspectedElement) return null;
    const label = getFriendlyElementLabel(effectiveInspectedElement.tag, effectiveInspectedElement.stableId ?? undefined, t);
    const width = effectiveInspectedElement.dimensions?.width ?? 280;
    const height = effectiveInspectedElement.dimensions?.height ?? 44;
    const x = effectiveInspectedElement.dimensions?.x ?? 24;
    const y = effectiveInspectedElement.dimensions?.y ?? 48;
    return {
      id: effectiveInspectedElement.stableId ?? effectiveInspectedElement.selector,
      label,
      dimensions: `${width} × ${height}`,
      initialValue: microInputText || effectiveInspectedElement.text || '',
      rect: { x, y, width, height },
    };
  }, [effectiveInspectedElement, microInputText, t]);

  const renderPinsLayer = () => (
    <div className="zv-design-pins-layer" aria-label="Visual Annotations">
      <AnimatePresence>
        {effectivePins.map((pin) => {
          const isSelected = selectedPinId === pin.id;
          const isPinApplying = applyingPinId === pin.id || pin.status === 'applying';
          const flipLeft = pin.xPercent > 65;
          return (
            <motion.div
              key={pin.id}
              className={`zv-design-pin-marker ${isSelected ? 'zv-design-pin-marker--selected' : ''} ${
                pin.status === 'applied' ? 'zv-design-pin-marker--applied' : ''
              }`}
              style={{ left: `${pin.xPercent}%`, top: `${pin.yPercent}%` }}
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.6, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 450, damping: 26 }}
              whileHover={{ scale: 1.15 }}
              whileTap={{ scale: 0.92 }}
              onClick={(e) => {
                e.stopPropagation();
                setSelectedPinId(isSelected ? null : pin.id);
                setPendingPin(null);
              }}
              title={`Pin #${pin.number}: ${pin.body}`}
              data-pin-id={pin.id}
              data-pin-number={pin.number}
              data-pin-status={pin.status || 'open'}
            >
              <span className="zv-design-pin-badge">{pin.number}</span>
              <AnimatePresence>
                {isSelected && (
                  <motion.div
                    className={`zv-linear-comment-popover ${flipLeft ? 'zv-linear-comment-popover--flip-left' : ''}`}
                    initial={{ opacity: 0, scale: 0.94, y: -4 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.94, y: -4 }}
                    transition={{ duration: 0.15, ease: 'easeOut' }}
                    onClick={(e) => e.stopPropagation()}
                    role="dialog"
                    aria-label={`Comment #${pin.number}`}
                  >
                    <header className="zv-popover-header">
                      <div className="zv-popover-meta">
                        <span className="zv-popover-pin-num">#{pin.number}</span>
                        <span className="zv-popover-author">{pin.author || 'Operator'}</span>
                        {pin.status === 'applied' && (
                          <span className="zv-popover-status-badge zv-popover-status-badge--applied" title={pin.diffSummary || 'Diff applied'}>
                            <CheckCircle2 size={11} strokeWidth={1.5} />
                            {pin.diffHash ? `patch ${pin.diffHash}` : 'applied'}
                          </span>
                        )}
                        {pin.status === 'reverted' && (
                          <span className="zv-popover-status-badge zv-popover-status-badge--reverted">
                            reverted
                          </span>
                        )}
                        {isPinApplying && (
                          <span className="zv-popover-status-badge zv-popover-status-badge--applying">
                            <Loader2 size={11} className="zv-spin" strokeWidth={1.5} />
                            synthesizing
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        className="zv-popover-close-btn"
                        onClick={() => setSelectedPinId(null)}
                        aria-label="Close comment"
                      >
                        <CloseIcon size={12} />
                      </button>
                    </header>

                    {(pin.targetComponent || pin.targetFile || pin.targetSelector) && (
                      <div className="zv-popover-target-context">
                        {pin.targetComponent && (
                          <span className="zv-popover-target-component">
                            <code>{pin.targetComponent}</code>
                          </span>
                        )}
                        {pin.targetFile && (
                          <span className="zv-popover-target-file" title={pin.targetFile}>
                            {pin.targetFile.split('/').pop() || pin.targetFile}
                          </span>
                        )}
                      </div>
                    )}

                    <p className="zv-popover-body">{pin.body}</p>

                    {pin.diffSummary && pin.status === 'applied' && (
                      <div className="zv-popover-diff-summary" title={pin.diffSummary}>
                        <span className="zv-popover-diff-label">Mutation:</span> {pin.diffSummary}
                      </div>
                    )}

                    <footer className="zv-popover-footer">
                      <span className="zv-popover-time">
                        {pin.createdAt ? new Date(pin.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Now'}
                      </span>
                      <div className="zv-popover-actions">
                        {pin.status === 'applied' ? (
                          <button
                            type="button"
                            className="zv-popover-revert-btn"
                            disabled={isPinApplying}
                            onClick={() => void handleRevertPin(pin.id)}
                            aria-label="Undo mutation"
                            title="Revert mutation to previous state"
                          >
                            <Undo2 size={12} strokeWidth={1.5} />
                            <span>Undo</span>
                          </button>
                        ) : null}

                        {pin.status !== 'applied' ? (
                          <button
                            type="button"
                            className="zv-popover-apply-btn"
                            disabled={isPinApplying}
                            onClick={() => void handleApplyPin(pin.id)}
                            aria-label="Apply with Agent"
                            title="Synthesize and apply code mutation with Agent (Cmd+Enter / Ctrl+Enter)"
                          >
                            {isPinApplying ? (
                              <Loader2 size={12} className="zv-spin" strokeWidth={1.5} />
                            ) : (
                              <Sparkles size={12} strokeWidth={1.5} />
                            )}
                            <span>Apply with Agent</span>
                            <kbd className="zv-popover-kbd">⌘↵</kbd>
                          </button>
                        ) : null}

                        <button
                          type="button"
                          className="zv-popover-resolve-btn"
                          disabled={isPinApplying}
                          onClick={() => void handleDeletePin(pin.id)}
                          aria-label="Resolve comment"
                        >
                          Resolve
                        </button>
                      </div>
                    </footer>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          );
        })}
      </AnimatePresence>

      <AnimatePresence>
        {pendingPin && (
          <motion.div
            key="pending-pin"
            className="zv-design-pin-marker zv-design-pin-marker--pending zv-design-pin-marker--selected"
            style={{ left: `${pendingPin.xPercent}%`, top: `${pendingPin.yPercent}%` }}
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.6, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 450, damping: 26 }}
            whileHover={{ scale: 1.15 }}
            whileTap={{ scale: 0.92 }}
            onClick={(e) => e.stopPropagation()}
          >
            <span className="zv-design-pin-badge">{pendingPin.number}</span>
            <motion.div
              className={`zv-linear-comment-popover zv-linear-comment-popover--new ${pendingPin.xPercent > 65 ? 'zv-linear-comment-popover--flip-left' : ''}`}
              initial={{ opacity: 0, scale: 0.94, y: -4 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: -4 }}
              transition={{ duration: 0.15, ease: 'easeOut' }}
              role="dialog"
              aria-label="New visual annotation"
            >
              <header className="zv-popover-header">
                <span className="zv-popover-pin-num">Pin #{pendingPin.number}</span>
                <span className="zv-popover-coords">{pendingPin.xPercent}% · {pendingPin.yPercent}%</span>
              </header>
              <textarea
                className="zv-popover-textarea"
                autoFocus
                value={pendingCommentText}
                onChange={(e) => setPendingCommentText(e.target.value)}
                placeholder="Leave design feedback on this element..."
                rows={2}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    void handleCreatePin();
                  } else if (e.key === 'Escape') {
                    setPendingPin(null);
                  }
                }}
              />
              <footer className="zv-popover-footer">
                <button
                  type="button"
                  className="zv-popover-cancel-btn"
                  onClick={() => setPendingPin(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="zv-popover-submit-btn"
                  disabled={!pendingCommentText.trim()}
                  onClick={() => void handleCreatePin()}
                >
                  Post Note
                </button>
              </footer>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {effectiveInspectedElement && (
        <div
          className="zv-technical-bounding-box"
          data-testid="zv-technical-bounding-box"
          data-node-id={effectiveInspectedElement.stableId || effectiveInspectedElement.selector || 'selected-node'}
          data-micro-input-open={isMicroInputOpen ? 'true' : 'false'}
          style={{
            position: 'absolute',
            left: `${effectiveInspectedElement.dimensions?.x ?? 24}px`,
            top: `${effectiveInspectedElement.dimensions?.y ?? 48}px`,
            width: `${effectiveInspectedElement.dimensions?.width ?? 280}px`,
            height: `${effectiveInspectedElement.dimensions?.height ?? 44}px`,
            pointerEvents: 'none',
            zIndex: isMicroInputOpen ? 60 : 45,
          }}
        >
          {/* Technical subtle border-white/20 with generous breathing room */}
          <div
            className="zv-bounding-box-frame absolute -inset-1 border border-white/20 rounded-md pointer-events-none"
            data-testid="zv-bounding-box-frame"
          />

          {/* Node badge & generous Edit button header */}
          <div className="zv-bounding-box-header-row absolute -top-9 left-0 flex flex-nowrap items-center gap-2.5 whitespace-nowrap pointer-events-auto select-none">
            {/* Technical dimensions badge */}
            <div
              className="zv-bounding-box-header glass-pill flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-sans text-zinc-200 shadow-2xl"
              data-testid="zv-bounding-box-badge"
            >
              <span className="flex items-center gap-1.5 text-white font-medium tracking-normal">
                <span>{getFriendlyElementLabel(effectiveInspectedElement.tag, effectiveInspectedElement.stableId ?? undefined, t)}</span>
              </span>
              <span className="text-white/20 select-none">|</span>
              <span className="text-zinc-400 text-[10px] tabular-nums font-mono">
                {effectiveInspectedElement.dimensions?.width ?? 280} × {effectiveInspectedElement.dimensions?.height ?? 44}
              </span>
            </div>

            {/* Generous, wide, modern Edit trigger button */}
            <button
              type="button"
              className="zv-selection-trigger-pin glass-pill px-4 py-1.5 text-white hover:text-white transition-all cursor-pointer rounded-full bg-white/[0.12] hover:bg-white/[0.22] hover:border-white/35 border border-white/20 inline-flex items-center gap-2 text-xs font-medium active:scale-95 shadow-xl hover:scale-[1.02]"
              data-testid="zv-selection-trigger-pin"
              title={t('studio.microInput.editElement', 'Edit element')}
              aria-label={t('studio.microInput.editElement', 'Edit element')}
              onClick={(e) => {
                e.stopPropagation();
                setIsMicroInputOpen(true);
              }}
            >
              <span className="text-[13px] leading-none select-none font-bold text-white">⟡</span>
              <span className="tracking-wide">{t('studio.microInput.editElement', 'Edit element')}</span>
            </button>
          </div>

          {/* Malleable 3D High-Density Glass Element Editor (Zero Layout Thrashing, Proximity Light) */}
          {isMicroInputOpen && selectedTarget && (
            <ZavorthMalleableElementEditor
              target={selectedTarget}
              transform={transformMatrix}
              onCommit={(nodeId, updatedText) => {
                void handleCommitMicroInput(updatedText);
              }}
              onClose={() => {
                setIsMicroInputOpen(false);
                setMicroInputText('');
              }}
              onLiveChange={(nodeId, updatedText) => {
                try {
                  const iframes = document.querySelectorAll('iframe.zv-canvas-variant-iframe');
                  iframes.forEach((iframe) => {
                    try {
                      const doc = (iframe as HTMLIFrameElement).contentDocument;
                      if (doc) {
                        const el =
                          doc.getElementById(nodeId) ||
                          doc.querySelector(`[data-node-id="${nodeId}"]`) ||
                          (effectiveInspectedElement?.selector
                            ? doc.querySelector(effectiveInspectedElement.selector)
                            : null);
                        if (el) {
                          el.textContent = updatedText;
                        }
                      }
                    } catch {
                      // Skip if cross-origin boundary
                    }
                  });
                } catch {
                  // Silent preview degradation
                }
              }}
              isStreaming={ghostCursor?.isStreaming}
              streamingToken={ghostCursor?.streamingToken}
              t={t}
            />
          )}
        </div>
      )}
    </div>
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        (e.key === 'c' || e.key === 'C') &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey
      ) {
        const target = e.target as HTMLElement | null;
        const tagName = target?.tagName?.toLowerCase();
        const isEditing = tagName === 'input' || tagName === 'textarea' || target?.isContentEditable;
        if (!isEditing) {
          e.preventDefault();
          toggleCommentMode();
          return;
        }
      }
      // Intentional triggers for contextual micro-input: Enter or Cmd+K / Ctrl+K with node selected
      if (effectiveInspectedElement && !isMicroInputOpen) {
        const target = e.target as HTMLElement | null;
        const tagName = target?.tagName?.toLowerCase();
        const isEditing = tagName === 'input' || tagName === 'textarea' || target?.isContentEditable;
        if (!isEditing) {
          if (e.key === 'Enter' || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) {
            e.preventDefault();
            setIsMicroInputOpen(true);
            return;
          }
        }
      }
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        if (selectedPinId) {
          const target = e.target as HTMLElement | null;
          const tagName = target?.tagName?.toLowerCase();
          const isEditing = tagName === 'input' || tagName === 'textarea' || target?.isContentEditable;
          if (!isEditing) {
            e.preventDefault();
            void handleApplyPin(selectedPinId);
            return;
          }
        }
      }
      if (e.key === 'Escape') {
        if (isMicroInputOpen) {
          setIsMicroInputOpen(false);
          setMicroInputText('');
          return;
        }
        if (effectiveInspectedElement) {
          setInspectedSelection(null);
          onClearSelection?.();
          return;
        }
        if (pendingPin) {
          setPendingPin(null);
          return;
        }
        if (selectedPinId) {
          setSelectedPinId(null);
          return;
        }
        if (isCommentModeActive) {
          toggleCommentMode();
          return;
        }
        if (effectiveInspectorDrawerOpen) {
          setLocalInspectorDrawerOpen(false);
          onToggleInspectorDrawer?.(false);
        }
        if (effectiveCritiqueDrawerOpen) {
          setLocalCritiqueDrawerOpen(false);
          onToggleCritiqueDrawer?.(false);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    effectiveInspectorDrawerOpen,
    effectiveCritiqueDrawerOpen,
    onToggleInspectorDrawer,
    onToggleCritiqueDrawer,
    isCommentModeActive,
    toggleCommentMode,
    pendingPin,
    selectedPinId,
    handleApplyPin,
    effectiveInspectedElement,
    isMicroInputOpen,
    setIsMicroInputOpen,
    onClearSelection,
  ]);

  const [localDesignMode, setLocalDesignMode] = useState<'draft' | 'review' | 'publish' | null>(null);
  const effectiveDesignMode = localDesignMode ?? designMode ?? 'draft';

  const [localAutoFixApplied, setLocalAutoFixApplied] = useState(false);
  const effectiveAutoFixApplied = Boolean(localAutoFixApplied || critique?.autoFixApplied);

  const [tokenOverrides, setTokenOverrides] = useState<Record<string, string>>({});
  const [isTweaksOpen, setIsTweaksOpen] = useState(true);
  const [isRightSidebarOpen, setIsRightSidebarOpen] = useState(true);
  const [sidebarTab, setSidebarTab] = useState<'tweaks' | 'inspector'>(
    initialSidebarTab ?? 'tweaks'
  );
  const [isCommentCardOpen, setIsCommentCardOpen] = useState(false);
  const [commentCardText, setCommentCardText] = useState('Add a dark mode toggle');
  const [activeThemeKey, setActiveThemeKey] = useState<CanvasThemeKey>('stone');
  const [isDarkMode, setIsDarkMode] = useState(true);

  // Agnostic host environment theme synchronizer (Desktop, Web Dashboard, OS preference)
  useEffect(() => {
    const resolveAgnosticTheme = (): boolean => {
      if (typeof document === 'undefined') return true;
      const doc = document.documentElement;
      const body = document.body;
      const dataTheme = doc.getAttribute('data-theme') || body?.getAttribute('data-theme');
      if (dataTheme === 'dark') return true;
      if (dataTheme === 'light') return false;
      if (doc.classList.contains('dark') || body?.classList.contains('dark')) return true;
      if (doc.classList.contains('light') || body?.classList.contains('light')) return false;
      if (typeof window !== 'undefined' && window.matchMedia) {
        return window.matchMedia('(prefers-color-scheme: dark)').matches;
      }
      return true;
    };

    setIsDarkMode(resolveAgnosticTheme());

    const mediaQuery = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    const handleMediaChange = (e: MediaQueryListEvent) => {
      setIsDarkMode(e.matches);
    };
    mediaQuery?.addEventListener?.('change', handleMediaChange);

    const observer = typeof MutationObserver !== 'undefined' && document.documentElement
      ? new MutationObserver(() => {
          setIsDarkMode(resolveAgnosticTheme());
        })
      : null;

    if (observer && document.documentElement) {
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });
    }

    return () => {
      mediaQuery?.removeEventListener?.('change', handleMediaChange);
      observer?.disconnect();
    };
  }, []);
  const [headingSizePercent, setHeadingSizePercent] = useState(100);
  const [bodySizePercent, setBodySizePercent] = useState(100);
  const [activeFontKey, setActiveFontKey] = useState<CanvasFontKey>('inter');
  const [shareLinkToast, setShareLinkToast] = useState<string | null>(null);
  const [hoveredVariantId, setHoveredVariantId] = useState<string | null>(null);

  const effectiveAssemblyStatus: 'assembling' | 'tokens' | 'ready' = useMemo(() => {
    if (isGenerating || isSubmittingPrompt) {
      return (activeRound ?? 1) % 2 === 0 ? 'tokens' : 'assembling';
    }
    return 'ready';
  }, [isGenerating, isSubmittingPrompt, activeRound]);

  const handleShareLink = useCallback(() => {
    const token = 'zvsh_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    const url = 'http://127.0.0.1:4040/session/' + (activeSessionId || 'sess-active') + '/share/' + token;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(url).catch(() => {});
    }
    setShareLinkToast(url);
    setTimeout(() => setShareLinkToast(null), 4000);
  }, [activeSessionId]);

  const handleCommentSend = useCallback(async () => {
    const text = commentCardText.trim();
    if (!text) return;
    try {
      if (typeof window !== 'undefined') {
        window.postMessage({ type: 'zavorth:design:comment', comment: text }, '*');
      }
      await onPromptSubmit?.(`/comment ${text}`);
      setCommentCardText('');
      setIsCommentCardOpen(false);
    } catch (err) {
      console.error('[ZavorthStudio] Failed to send comment:', err);
    }
  }, [commentCardText, onPromptSubmit]);


  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleWindowMessage = (event: MessageEvent) => {
      if (!event.data || typeof event.data !== 'object') return;
      if (event.data.type === 'zavorth:design:selection' && event.data.selection) {
        const s = event.data.selection as {
          selector?: string;
          stableId?: string;
          tagName?: string;
          boundingBox?: { width: number; height: number; x?: number; y?: number };
          computedStyles?: Record<string, string>;
        };
        setInspectedSelection({
          selector: s.selector || '',
          stableId: s.stableId,
          tag: s.tagName,
          dimensions: s.boundingBox,
          styles: s.computedStyles || {},
        });
        setLocalInspectorDrawerOpen(true);
        onToggleInspectorDrawer?.(true);
      }
      if (event.data.type === 'zavorth:design:direct-edit' || event.data.type === 'zavorth:design:text-edit') {
        const payload = event.data as {
          elementId?: string;
          selector?: string;
          newText?: string;
          sessionId?: string;
          attemptId?: string;
        };
        if (typeof payload.newText === 'string') {
          void fetch('/api/web/canvas/workspace', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'direct-edit',
              sessionId: payload.sessionId || activeSessionId,
              attemptId: payload.attemptId,
              elementId: payload.elementId,
              selector: payload.selector,
              newText: payload.newText,
            }),
          }).catch((err: unknown) => {
            console.error('[ZavorthStudio] Failed to persist direct edit:', err);
          });
        }
      }
    };
    window.addEventListener('message', handleWindowMessage);
    return () => window.removeEventListener('message', handleWindowMessage);
  }, [onToggleInspectorDrawer]);

  const [viewportDevice, setViewportDevice] = useState<'desktop' | 'tablet' | 'mobile'>(initialViewportDevice);
  type MobileDeviceModel = 'iphone-17-pro' | 'galaxy-s26-ultra' | 'xiaomi-15-pro';
  const [mobileDeviceModel, setMobileDeviceModel] = useState<MobileDeviceModel>('iphone-17-pro');
  const [customColorHex, setCustomColorHex] = useState<string>('#5b7553');
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const handleCanvasMouseDown = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (
      target.closest('.zv-device-frame') ||
      target.closest('button') ||
      target.closest('input') ||
      target.closest('.zv-studio-unified-dock') ||
      target.closest('.zv-canvas-variant-nav-pills') ||
      target.closest('.zv-canvas-floating-nav-tools') ||
      target.closest('.zv-stitch-tool-dock') ||
      target.closest('.zv-canvas-viewport-device-bar') ||
      target.closest('.zv-canvas-flagship-selector')
    ) {
      return;
    }
    if (canvasTool === 'pan' || isSpacePressedRef.current) {
      setIsPanning(true);
      panStartRef.current = { x: e.clientX - panOffset.x, y: e.clientY - panOffset.y };
    }
  }, [canvasTool, panOffset]);

  const [stitchPointer, setStitchPointer] = useState<{
    x: number;
    y: number;
    isActive: boolean;
  }>({ x: -1000, y: -1000, isActive: false });

  const handleCanvasMouseMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    const isOverProjectOrTool = target?.closest(
      '.zv-canvas-variant-card, .zv-device-frame, .zv-malleable-editor-card, .zv-floating-element-editor, .zv-studio-assembly-container, .zv-canvas-pin-anchored, .zv-canvas-device-switcher, .zv-canvas-toolbar, [role="dialog"], [role="toolbar"]'
    ) != null;

    if (isOverProjectOrTool) {
      // Invariant: Background mesh must NOT react or continue tracking when pointer is inside the project
      setStitchPointer((prev) => (prev.isActive ? { ...prev, isActive: false } : prev));
    } else {
      const rect = e.currentTarget.getBoundingClientRect();
      setStitchPointer({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        isActive: true,
      });
    }

    if (isPanning) {
      setPanOffset({
        x: (e.clientX - panStartRef.current.x) * 0.85,
        y: (e.clientY - panStartRef.current.y) * 0.85,
      });
    }
  }, [isPanning]);

  const handleCanvasMouseUp = useCallback(() => {
    if (isPanning) {
      setIsPanning(false);
      // Elastic snap-back to center!
      setPanOffset({ x: 0, y: 0 });
    }
  }, [isPanning]);

  const handleCanvasMouseLeave = useCallback(() => {
    setStitchPointer((prev) => (prev.isActive ? { ...prev, isActive: false } : prev));
    if (isPanning) {
      setIsPanning(false);
      // Elastic snap-back to center!
      setPanOffset({ x: 0, y: 0 });
    }
  }, [isPanning]);

  const handleTweakToken = (tokenName: string, value: string) => {
    setTokenOverrides((prev) => {
      const next = { ...prev, [tokenName]: value };
      if (typeof window !== 'undefined') {
        window.postMessage({ type: 'zavorth:design:tweak-tokens', tokens: { [tokenName]: value } }, '*');
        const iframes = document.querySelectorAll('iframe');
        iframes.forEach((ifr) => {
          try {
            ifr.contentWindow?.postMessage({ type: 'zavorth:design:tweak-tokens', tokens: { [tokenName]: value } }, '*');
          } catch {
            // cross-origin safe
          }
        });
      }
      return next;
    });
  };

  const activeVariant = useMemo(() => {
    if (effectiveActiveVariantId) {
      return resolvedVariants.find((v) => v.id === effectiveActiveVariantId) || resolvedVariants[0];
    }
    return resolvedVariants[0];
  }, [resolvedVariants, effectiveActiveVariantId]);

  const resolvedTokens: Record<string, string> = useMemo(() => {
    const base = tokens && Object.keys(tokens).length > 0 ? tokens : {
      '--zv-color-bg': '#0b0c10',
      '--zv-color-surface': '#14161f',
      '--zv-color-primary': '#6366f1',
      '--zv-color-secondary': '#38bdf8',
      '--zv-color-accent': '#a855f7',
      '--zv-color-text': '#f8fafc',
      '--zv-color-muted': '#94a3b8',
      '--zv-color-border': '#252936',
      '--zv-font-sans': 'Inter, system-ui, sans-serif',
      '--zv-font-mono': 'JetBrains Mono, monospace',
      '--zv-spacing-xs': '4px',
      '--zv-spacing-sm': '8px',
      '--zv-spacing-md': '16px',
      '--zv-spacing-lg': '24px',
      '--zv-spacing-xl': '32px',
      '--zv-radius-sm': '4px',
      '--zv-radius-md': '8px',
      '--zv-radius-lg': '16px',
      '--zv-radius-full': '9999px',
    };
    return { ...base, ...tokenOverrides };
  }, [tokens, tokenOverrides]);

  const colorTokens = useMemo(() => {
    return Object.entries(resolvedTokens).filter(([k, v]) =>
      k.includes('color') || v.startsWith('#') || v.startsWith('rgb') || v.startsWith('hsl'),
    );
  }, [resolvedTokens]);

  const metricTokens = useMemo(() => {
    return Object.entries(resolvedTokens).filter(([k, v]) =>
      !k.includes('color') && !v.startsWith('#') && !v.startsWith('rgb') && !v.startsWith('hsl'),
    );
  }, [resolvedTokens]);

  const effectiveScore = useMemo(() => {
    const rawScore = critique?.score ?? 96;
    return effectiveAutoFixApplied ? Math.min(100, Math.max(rawScore, 98)) : rawScore;
  }, [critique?.score, effectiveAutoFixApplied]);

  const hasContrastIssue = useMemo(
    () =>
      !effectiveAutoFixApplied &&
      (Boolean(critique?.a11yAudit?.contrastIssues && critique.a11yAudit.contrastIssues.length > 0) ||
        (critique?.issues?.some((i) => i.category === 'contrast' || /contrast/i.test(i.label)) ?? false)),
    [critique?.a11yAudit?.contrastIssues, critique?.issues, effectiveAutoFixApplied],
  );

  const hasTapTargetIssue = useMemo(
    () =>
      !effectiveAutoFixApplied &&
      (Boolean(critique?.a11yAudit?.tapTargetIssues && critique.a11yAudit.tapTargetIssues.length > 0) ||
        (critique?.issues?.some((i) => i.category === 'touch' || i.category === 'tap-target' || /touch|tap\s*target/i.test(i.label)) ?? false)),
    [critique?.a11yAudit?.tapTargetIssues, critique?.issues, effectiveAutoFixApplied],
  );

  const hasSemanticIssue = useMemo(
    () =>
      Boolean(critique?.a11yAudit?.semanticIssues && critique.a11yAudit.semanticIssues.length > 0) ||
      (critique?.issues?.some((i) => i.category === 'semantic' || /heading|monotonic|semantic/i.test(i.label)) ?? false),
    [critique?.a11yAudit?.semanticIssues, critique?.issues],
  );

  const hasSecurityIssue = useMemo(
    () =>
      critique?.complianceLevel === 'FAIL' ||
      (critique?.issues?.some((i) => i.severity === 'high' && /egress|csp|security/i.test(i.label)) ?? false),
    [critique?.complianceLevel, critique?.issues],
  );

  const effectiveVerifierStatus =
    verifierStatus ||
    (isGenerating || isSubmittingPrompt
      ? 'mutating'
      : critique
      ? (hasSecurityIssue || critique.complianceLevel === 'FAIL'
        ? 'attention'
        : 'verified')
      : 'idle');

  const effectiveVerifierLabel = useMemo(() => {
    if (verifierLabel) return verifierLabel;
    if (isGenerating || isSubmittingPrompt) {
      return t('studio.verifier.mutating', `Mutating (Round ${activeRound ?? 1})`);
    }
    if (effectiveVerifierStatus === 'verified') {
      return t('studio.verifier.verified', `Verified (${critique?.complianceLevel ?? 'AA'})`);
    }
    if (effectiveVerifierStatus === 'attention') {
      return t('studio.verifier.attention', 'Needs Review');
    }
    if (effectiveVerifierStatus === 'evaluating') {
      return t('studio.verifier.evaluating', 'Evaluating...');
    }
    return t('studio.verifier.ready', 'Ready');
  }, [verifierLabel, isGenerating, isSubmittingPrompt, activeRound, effectiveVerifierStatus, critique?.complianceLevel, t]);

  // View Mode & Split State
  const [internalViewMode, setInternalViewMode] = useState<CanvasViewMode>(isFullScreen ? 'full' : controlledViewMode);
  const currentViewMode = isFullScreen ? 'full' : controlledViewMode !== 'split' ? controlledViewMode : internalViewMode;

  const [splitRatio, setSplitRatio] = useState<number>(normalizeSplitRatio(controlledSplitRatio));
  const isDraggingRef = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Active Document State
  const [selectedDocId, setSelectedDocId] = useState<string | null>(
    controlledActiveDocId || controlledActiveDoc?.id || (documents.length > 0 ? documents[0].id : null)
  );

  const activeDoc = useMemo(() => {
    if (controlledActiveDoc) return controlledActiveDoc;
    if (selectedDocId) {
      return documents.find((d) => d.id === selectedDocId) || null;
    }
    return documents.length > 0 ? documents[0] : null;
  }, [controlledActiveDoc, selectedDocId, documents]);

  // Code & Markdown content states
  const initialCodeValue =
    controlledCodeContent !== undefined
      ? controlledCodeContent
      : activeDoc?.content || '// Welcome to Zavorth Canvas Code Workspace\nexport function executeTask() {\n  return "Canvas Active";\n}\n';
  const [localCode, setLocalCode] = useState<string>(initialCodeValue);
  // Debounced mirror of localCode feeding the preview and the persistence
  // callbacks: typing stays instant while the preview re-renders once per
  // edit burst instead of once per keystroke.
  const [debouncedCode, setDebouncedCode] = useState<string>(initialCodeValue);

  /**
   * Debounce sync status label (approved 300ms CodeSyncGate status rule):
   * 'syncing' while an edit burst is pending, 'saved' once the sink fires.
   * Rendered as canvas-code-sync-status near the editor pane header.
   */
  const [codeSyncState, setCodeSyncState] = useState<'saved' | 'syncing'>('saved');

  /**
   * Latest sink targets for the debounce gate. The gate instance lives for
   * the whole delay configuration, so the sink reads the CURRENT callbacks
   * and active document id through this ref on every flush — no stale
   * closures, no lost edits on document switches.
   */
  const codeSyncSinkRef = useRef<{
    onCodeChange?: (newCode: string) => void;
    onDocumentContentChange?: (docId: string, newContent: string) => void;
    activeDocId: string | null;
  }>({
    onCodeChange,
    onDocumentContentChange,
    activeDocId: activeDoc?.id ?? null,
  });
  codeSyncSinkRef.current = {
    onCodeChange,
    onDocumentContentChange,
    activeDocId: activeDoc?.id ?? null,
  };

  const codeSyncGate = useMemo(
    () =>
      new CodeSyncGate(
        (next: string) => {
          setDebouncedCode(next);
          setCodeSyncState('saved');
          const { onCodeChange: propagateCodeChange, onDocumentContentChange: propagateDocContent, activeDocId } =
            codeSyncSinkRef.current;
          propagateCodeChange?.(next);
          if (activeDocId) {
            propagateDocContent?.(activeDocId, next);
          }
        },
        { delayMs: codeSyncDelayMs },
      ),
    // A new gate is built only when the debounce window itself changes; the
    // sink always targets the latest callbacks/doc through the ref above.
    [codeSyncDelayMs],
  );

  // Flush pending edits on unmount (and if the gate is ever replaced) so the
  // last edit burst is never silently dropped.
  useEffect(() => {
    return () => {
      codeSyncGate.flush();
    };
  }, [codeSyncGate]);

  /**
   * Panel-local headless runtime controller (L-series): mirrors the shared
   * telemetry bridge and powers the CanvasRuntimeUxOverlay on the preview
   * pane. `provider` stays null — document-mode generation heal is owned by
   * CanvasStudioWorkspace — while the CODE heal path runs through the
   * memoized HttpCanvasCodeRepairAdapter against the governed
   * 'heal-code' workspace action. triggerAutoHeal picks the code path
   * because codeHealer + getSourceCode are present.
   */
  const canvasUxLocaleStrings = useMemo(
    () => resolveCanvasLocaleFromCatalog(locale || 'pt-BR'),
    [locale],
  );

  const codeHealAdapter = useMemo(
    () => new HttpCanvasCodeRepairAdapter(currentUser),
    [currentUser],
  );

  /**
   * Healed-code sink: flush any queued keystroke burst BEFORE scheduling so
   * a stale pending edit can never overwrite the heal. The gate sink then
   * propagates setDebouncedCode + onCodeChange + onDocumentContentChange
   * after the debounce window, and debouncedCode drives the preview
   * re-render.
   */
  const applyHealedCode = useCallback(
    (code: string): void => {
      if (codeSyncGate.isPending()) codeSyncGate.flush();
      setLocalCode(code);
      codeSyncGate.schedule(code);
    },
    [codeSyncGate],
  );

  const runtimeController = useCanvasRuntimeController({
    bridge: runtimeBridge ?? null,
    provider: null,
    outputLanguage: locale ?? 'en',
    getSourceCode: () => debouncedCode,
    getSourceLanguage: () => activeDoc?.language || codeLanguage,
    codeHealer: (input: CanvasEditorCodeHealInput): Promise<CanvasEditorCodeHealResult> =>
      requestEditorCodeHeal(codeHealAdapter, input),
    applyHealedCode,
    localeStrings: canvasUxLocaleStrings,
  });

  /**
   * D4 headless telemetry sink: when the controller state mirrors NEW
   * error-family console entries from the preview runtime bridge (diff
   * by list length), a 2000ms debounce batches them and fire-and-forget
   * POSTs the governed 'ingest-telemetry' workspace action. Transport
   * failures are ignored — the sink must never surface in the panel UX.
   */
  const mirroredErrorEntries = useMemo(
    () => runtimeController.consoleEntries.filter((entry) => entry.level === 'error'),
    [runtimeController.consoleEntries],
  );
  const telemetrySinkCursorRef = useRef(0);
  const telemetrySinkPendingRef = useRef<CanvasConsoleEntry[]>([]);
  useEffect(() => {
    const previousLength = telemetrySinkCursorRef.current;
    if (mirroredErrorEntries.length <= previousLength) {
      // List shrank (console cleared / buffer rotated): re-baseline without
      // re-ingesting entries the server already accepted.
      telemetrySinkCursorRef.current = mirroredErrorEntries.length;
      return;
    }
    const fresh = mirroredErrorEntries.slice(previousLength);
    telemetrySinkCursorRef.current = mirroredErrorEntries.length;
    telemetrySinkPendingRef.current = [...telemetrySinkPendingRef.current, ...fresh];
    const timer = setTimeout(() => {
      const entries = telemetrySinkPendingRef.current;
      telemetrySinkPendingRef.current = [];
      if (entries.length === 0) return;
      void (async () => {
        try {
          await fetch('/api/web/canvas/workspace', {
            method: 'POST',
            headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'ingest-telemetry', entries }),
          });
        } catch {
          // Fire-and-forget: telemetry transport failures are ignored.
        }
      })();
    }, 2000);
    return () => clearTimeout(timer);
  }, [mirroredErrorEntries]);

  // Live dirty state: the debounced buffer vs the active document's
  // persisted baseline (doc.content). The callbacks behind that baseline
  // fire only after the gate flushes, so the dot tracks what persistence
  // has actually seen.
  const isActiveDocDirty = activeDoc ? debouncedCode !== activeDoc.content : false;

  /**
   * Preview adapter registry: the shared CanvasPreviewRegistryService
   * singleton — static markup renders as iframe srcDoc, markdown resolves
   * to the host-owned renderer, everything else falls through to the
   * governed sandbox-runner against the preview-code route. One registry
   * instance serves every canvas surface (composition root owns the
   * registrations; `registerPreviewAdapterCapability` extends it).
   */
  const previewRegistry = getCanvasPreviewRegistry();

  // Preview compile status surface: transitions are forwarded to the host
  // through onPreviewStatusChange; the state itself is the headless flag a
  // later status surface (renderPreviewStatus consumers) observes.
  const [previewCompileStatus, setPreviewCompileStatus] = useState<CanvasPreviewStatus>('idle');
  const previewStatusRef = useRef<CanvasPreviewStatus>('idle');
  const handlePreviewStatusChange = useCallback(
    (next: CanvasPreviewStatus) => {
      if (previewStatusRef.current === next) return;
      previewStatusRef.current = next;
      setPreviewCompileStatus(next);
      onPreviewStatusChange?.(next);
    },
    [onPreviewStatusChange],
  );

  const [localMarkdown, setLocalMarkdown] = useState<string>(
    controlledMarkdownContent !== undefined
      ? controlledMarkdownContent
      : `# Zavorth Canvas Live Workspace\n\nInteractive split-screen workspace with multi-tab preview.\n\n### Task Checklist\n- [x] R6 Canvas Workspace Component\n- [x] Resizable Split Pane\n- [ ] Multi-tab switching\n\n| Feature | Status | Protocol |\n| --- | --- | --- |\n| Code Editor | Active | R6 |\n| Markdown | Live | R6 |\n| Diff Viewer | Ready | R6 |\n`
  );

  // Markdown Sub-view mode (preview / split / source)
  const [markdownViewStyle, setMarkdownViewStyle] = useState<'preview' | 'split' | 'source'>('split');

  // Logs state & filters
  const [logFilterLevel, setLogFilterLevel] = useState<'all' | 'info' | 'warn' | 'error' | 'debug'>('all');
  const [logSearchQuery, setLogSearchQuery] = useState('');

  // Terminal Tray Execution State
  const [executionStatus, setExecutionStatus] = useState<'idle' | 'running' | 'success' | 'failed'>('idle');
  const [executionOutput, setExecutionOutput] = useState<string | null>(null);
  const [mutationState, setMutationState] = useState<Record<string, 'running' | 'success' | 'failed'>>({});
  const [nodePositions, setNodePositions] = useState<Record<string, CanvasEntityPosition>>({});
  const draggingNodeRef = useRef<{ id: string; offsetX: number; offsetY: number } | null>(null);

  useEffect(() => {
    if (controlledTab) setInternalTab(normalizeTabKind(controlledTab));
  }, [controlledTab]);

  useEffect(() => {
    if (controlledSplitRatio !== undefined) setSplitRatio(normalizeSplitRatio(controlledSplitRatio));
  }, [controlledSplitRatio]);

  useEffect(() => {
    if (controlledActiveDocId) setSelectedDocId(controlledActiveDocId);
  }, [controlledActiveDocId]);

  useEffect(() => {
    if (controlledViewMode) setInternalViewMode(controlledViewMode);
  }, [controlledViewMode]);

  useEffect(() => {
    const next: Record<string, CanvasEntityPosition> = {};
    for (const entity of snapshot?.entities || []) next[entity.id] = entity.position;
    setNodePositions(next);
  }, [snapshot]);

  // Keep local code synced with controlled/doc changes
  useEffect(() => {
    if (controlledCodeContent !== undefined) {
      setLocalCode(controlledCodeContent);
      setDebouncedCode(controlledCodeContent);
    } else if (activeDoc?.content !== undefined) {
      setLocalCode(activeDoc.content);
      setDebouncedCode(activeDoc.content);
    }
  }, [controlledCodeContent, activeDoc]);

  useEffect(() => {
    if (controlledMarkdownContent !== undefined) {
      setLocalMarkdown(controlledMarkdownContent);
    }
  }, [controlledMarkdownContent]);

  // Handle Tab Switch
  const handleTabSelect = (tab: CanvasTabKind) => {
    setInternalTab(tab);
    onTabChange?.(tab);
  };

  // Handle Split Resizing
  const handleMouseDown = useCallback(() => {
    isDraggingRef.current = true;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  }, []);

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (!isDraggingRef.current || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const newRatio = (e.clientX - rect.left) / rect.width;
    const clamped = normalizeSplitRatio(newRatio);
    setSplitRatio(clamped);
    onSplitRatioChange?.(clamped);
  }, [onSplitRatioChange]);

  const handleMouseUp = useCallback(() => {
    if (isDraggingRef.current) {
      isDraggingRef.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    }
  }, []);

  useEffect(() => {
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [handleMouseMove, handleMouseUp]);

  // Reset split ratio to 50/50 on double click
  const handleResizerDoubleClick = () => {
    setSplitRatio(0.5);
    onSplitRatioChange?.(0.5);
  };

  // View Mode Switcher — view changes must resize panes immediately: a
  // window resize event is dispatched (parity with ratio changes) so
  // canvases/preview iframes recompute their dimensions on the next frame.
  const handleToggleViewMode = (mode: CanvasViewMode) => {
    setInternalViewMode(mode);
    onViewModeChange?.(mode);
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      try {
        window.dispatchEvent(new Event('resize'));
      } catch {
        /* jsdom / kiosk environments without Event constructors */
      }
    }
  };

  // Ratio changes (drag / keyboard / double-click reset) reach canvases via
  // the same resize parity: re-dispatch after the ratio state settles.
  const splitRatioRef = useRef(splitRatio);
  useEffect(() => {
    if (splitRatioRef.current === splitRatio) return;
    splitRatioRef.current = splitRatio;
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      try {
        window.dispatchEvent(new Event('resize'));
      } catch {
        /* jsdom / kiosk environments without Event constructors */
      }
    }
  }, [splitRatio]);

  // Document selection
  const handleSelectDocument = (docId: string) => {
    // Flush BEFORE the active document changes so pending edits land on the
    // document they were typed into — the sink reports through the ref,
    // which still points at the outgoing document id.
    codeSyncGate.flush();
    setSelectedDocId(docId);
    onSelectDocument?.(docId);
    const targetDoc = documents.find((d) => d.id === docId);
    if (targetDoc) {
      setLocalCode(targetDoc.content);
      setDebouncedCode(targetDoc.content);
    }
  };

  const handleCloseDoc = (docId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    onCloseDocument?.(docId);
  };

  // Code change: typing updates the editor instantly; the preview and the
  // persistence callbacks (onCodeChange / onDocumentContentChange) fire
  // once per edit burst through the debounce gate.
  const handleCodeChange = (newCode: string) => {
    setLocalCode(newCode);
    codeSyncGate.schedule(newCode);
    // Mirror the 300ms debounce status: pending burst → 'syncing'; the gate
    // sink flips it back to 'saved' once the burst flushes.
    if (codeSyncGate.isPending()) setCodeSyncState('syncing');
  };

  // Markdown change
  const handleMarkdownChange = (newMd: string) => {
    setLocalMarkdown(newMd);
    onMarkdownChange?.(newMd);
  };

  // Terminal Run Trigger
  const handleExecute = async () => {
    if (executionStatus === 'running') return;
    setExecutionStatus('running');
    setExecutionOutput(null);

    try {
      if (onExecuteCode) {
        const result = await onExecuteCode(localCode, activeDoc?.language || codeLanguage);
        if (result && typeof result === 'object') {
          const isErr = typeof result.exitCode === 'number' && result.exitCode !== 0;
          setExecutionStatus(isErr ? 'failed' : 'success');
          const out = [result.stdout, result.stderr].filter(Boolean).join('\n');
          setExecutionOutput(out || `Process completed with exit code ${result.exitCode ?? 0}`);
        } else {
          setExecutionStatus('failed');
          setExecutionOutput('Execution unavailable: no governed sandbox executor is connected.');
        }
      } else {
        setExecutionStatus('failed');
        setExecutionOutput('Execution unavailable: no governed sandbox executor is connected.');
      }
    } catch (err) {
      setExecutionStatus('failed');
      const msg = err instanceof Error ? err.message : String(err);
      setExecutionOutput(`Execution error: ${msg}`);
    }
  };

  const runMutation = async (key: string, operation: () => Promise<void> | void) => {
    if (mutationState[key] === 'running') return;
    setMutationState((current) => ({ ...current, [key]: 'running' }));
    try {
      await operation();
      setMutationState((current) => ({ ...current, [key]: 'success' }));
    } catch (error) {
      setMutationState((current) => ({ ...current, [key]: 'failed' }));
      setExecutionOutput(error instanceof Error ? error.message : String(error));
    }
  };

  const startNodeDrag = (event: React.PointerEvent<HTMLElement>, entity: CanvasEntity) => {
    const position = nodePositions[entity.id] || entity.position;
    draggingNodeRef.current = { id: entity.id, offsetX: event.clientX - position.x, offsetY: event.clientY - position.y };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const moveNodeDrag = (event: React.PointerEvent<HTMLElement>) => {
    const drag = draggingNodeRef.current;
    if (!drag) return;
    const position = { ...(nodePositions[drag.id] || { x: 0, y: 0 }), x: Math.max(0, event.clientX - drag.offsetX), y: Math.max(0, event.clientY - drag.offsetY) };
    setNodePositions((current) => ({ ...current, [drag.id]: position }));
  };

  const stopNodeDrag = () => {
    const drag = draggingNodeRef.current;
    draggingNodeRef.current = null;
    if (!drag) return;
    const position = nodePositions[drag.id];
    if (position) void runMutation(`layout:${drag.id}`, () => onSaveLayout?.(drag.id, position));
  };

  // Filtered Logs
  const filteredLogs = useMemo(() => {
    return logs.filter((log) => {
      const matchLevel = logFilterLevel === 'all' || log.level === logFilterLevel;
      const matchSearch =
        !logSearchQuery ||
        log.message.toLowerCase().includes(logSearchQuery.toLowerCase()) ||
        (log.source && log.source.toLowerCase().includes(logSearchQuery.toLowerCase()));
      return matchLevel && matchSearch;
    });
  }, [logs, logFilterLevel, logSearchQuery]);

  // Spatial Entities Projection
  const spatialEntities: CanvasEntity[] = useMemo(() => {
    if (snapshot?.entities && snapshot.entities.length > 0) {
      return snapshot.entities;
    }
    // Default projected entities when snapshot is empty
    return [
      {
        id: 'node-control-plane',
        kind: 'node',
        title: 'Control Plane Node',
        summary: 'Active supervisor and orchestration gateway',
        status: 'healthy',
        position: { x: 40, y: 50, width: 220, height: 120 },
        mutable: true,
      },
      {
        id: 'file-workspace-source',
        kind: 'file',
        title: activeDoc?.filename || diffFilename || 'ZavorthControlCanvasPanel.tsx',
        summary: 'Primary editable canvas target file',
        status: 'idle',
        position: { x: 300, y: 50, width: 240, height: 120 },
        mutable: true,
      },
      {
        id: 'eval-governance-guard',
        kind: 'eval',
        title: 'Tool Loop Guard & Governance',
        summary: 'Circuit breaker & lifecycle supervisor monitoring',
        status: 'healthy',
        position: { x: 40, y: 200, width: 220, height: 120 },
      },
      {
        id: 'diff-pending-patch',
        kind: 'diff',
        title: 'Pending Mutation Diff',
        summary: 'Hunk inspection before workspace application',
        status: 'waiting_approval',
        position: { x: 300, y: 200, width: 240, height: 120 },
      },
    ];
  }, [snapshot, activeDoc, diffFilename]);

  if (!isOpen) {
    return null;
  }

  // Calculate percentage widths for split pane
  const leftPaneWidthPct = `${splitRatio * 100}%`;
  const rightPaneWidthPct = `${(1 - splitRatio) * 100}%`;

  return (
    <section
      className={`zv-canvas-panel zv-canvas-panel--${currentViewMode} ${isCommentModeActive ? 'zv-canvas-panel--comment-mode' : ''}`}
      data-testid="zv-canvas-panel"
      data-session-id={activeSessionId}
      data-active-tab={currentTab}
      data-view-mode={currentViewMode}
      data-canvas-root="true"
      data-canvas-preview-status={previewCompileStatus}
      ref={containerRef}
    >
      {/* Canvas Top Bar (Unified Single Bar - 48px Height) */}
      <header className="zv-canvas-header" data-testid="zv-canvas-header">
        {/* Left: Platform Brand + Screen/Project Title */}
        <div className="zv-canvas-header-left">
          <div className="zv-canvas-brand-mark">
            <StudioBrandIcon />
            <span className="zv-canvas-platform-name">Zavorth</span>
          </div>
          <span className="zv-canvas-crumb-sep">/</span>
          <h2 className="zv-canvas-title">
            {(currentTab === 'variants' && activeVariantId && activeVariant)
              ? activeVariant.label
              : (activeDoc?.title || activeDoc?.filename || t('studio.title', 'Interactive Canvas Workspace'))}
          </h2>
          <span className="zv-sr-only" data-testid="zv-view-mode-badge">{currentViewMode.toUpperCase()}</span>
          <div className="zv-canvas-design-mode-picker zv-sr-only" data-testid="zv-canvas-design-mode">
            {(['draft', 'review', 'publish'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                className={`zv-badge zv-badge--interactive ${effectiveDesignMode === mode ? 'zv-badge--active' : 'zv-badge--quiet'}`}
                data-active-mode={effectiveDesignMode === mode ? 'true' : 'false'}
                onClick={() => {
                  setLocalDesignMode(mode);
                  onDesignModeChange?.(mode);
                }}
                title={`Design Mode: ${mode.toUpperCase()}`}
              >
                {mode.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        {/* Center: Viewport Switcher [Monitor | Tablet | Smartphone] */}
        <div className="zv-canvas-header-center">
          <div className="zv-canvas-viewport-device-bar" role="toolbar" aria-label="Device Viewport Switcher">
            <button
              type="button"
              data-testid="zv-viewport-btn-desktop"
              className={`zv-viewport-btn ${viewportDevice === 'desktop' ? 'zv-viewport-btn--active' : ''}`}
              onClick={() => setViewportDevice('desktop')}
              aria-label={t('studio.viewport.desktop', 'Desktop 1440px')}
              title={t('studio.viewport.desktop', 'Desktop 1440px')}
            >
              <Monitor size={14} />
              <span className="zv-viewport-label">Desktop (1440px)</span>
            </button>
            <button
              type="button"
              data-testid="zv-viewport-btn-tablet"
              className={`zv-viewport-btn ${viewportDevice === 'tablet' ? 'zv-viewport-btn--active' : ''}`}
              onClick={() => setViewportDevice('tablet')}
              aria-label={t('studio.viewport.tablet', 'Tablet 768px')}
              title={t('studio.viewport.tablet', 'Tablet 768px')}
            >
              <Tablet size={14} />
              <span className="zv-viewport-label">Tablet (768px)</span>
            </button>
            <button
              type="button"
              data-testid="zv-viewport-btn-mobile"
              className={`zv-viewport-btn ${viewportDevice === 'mobile' ? 'zv-viewport-btn--active' : ''}`}
              onClick={() => {
                setViewportDevice('mobile');
                setInternalArtboardLayout('1-up');
                onArtboardLayoutChange?.('1-up');
              }}
              aria-label={t('studio.viewport.mobile', 'Mobile 375px')}
              title={t('studio.viewport.mobile', 'Mobile 375px')}
            >
              <Smartphone size={14} />
              <span className="zv-viewport-label">Mobile (375px)</span>
            </button>
          </div>

          <div className="zv-canvas-artboard-layout-picker" role="toolbar" aria-label="Artboard Layout Modes">
            <button
              type="button"
              className={`zv-artboard-layout-btn ${effectiveArtboardLayout === '1-up' ? 'zv-artboard-layout-btn--active' : ''}`}
              onClick={() => handleArtboardLayoutChange('1-up')}
              aria-label={t('studio.artboard.layout1up', 'Focus 1-Up')}
              title={t('studio.artboard.layout1up', 'Focus 1-Up')}
            >
              <Layout1UpIcon size={13} />
              <span>1-Up</span>
            </button>
            <button
              type="button"
              className={`zv-artboard-layout-btn ${effectiveArtboardLayout === '3-up' ? 'zv-artboard-layout-btn--active' : ''}`}
              onClick={() => handleArtboardLayoutChange('3-up')}
              aria-label={t('studio.artboard.layout3up', 'Comparative 3-Up')}
              title={t('studio.artboard.layout3up', 'Comparative 3-Up')}
            >
              <Layout3UpIcon size={13} />
              <span>3-Up</span>
            </button>
            <button
              type="button"
              className={`zv-artboard-layout-btn ${effectiveArtboardLayout === 'grid' ? 'zv-artboard-layout-btn--active' : ''}`}
              onClick={() => handleArtboardLayoutChange('grid')}
              aria-label={t('studio.artboard.layoutGrid', 'Gallery Grid')}
              title={t('studio.artboard.layoutGrid', 'Gallery Grid')}
            >
              <LayoutGridIcon size={13} />
              <span>Grid</span>
            </button>
          </div>

          {/* Accessible Nav Tabs (preserves tab contracts and full test coverage) */}
          <nav className={`zv-canvas-tabs ${currentTab === 'variants' ? 'zv-canvas-tabs--studio-nav' : ''}`} role="tablist" aria-label="Canvas Workspaces">
            <button
              type="button"
              role="tab"
              aria-selected={currentTab === 'editor'}
              aria-controls="zv-canvas-editor-panel"
              data-tab="editor"
              className={`zv-canvas-tab-btn ${currentTab === 'editor' ? 'zv-canvas-tab-btn--active' : ''}`}
              onClick={() => handleTabSelect('editor')}
            >
              <span className="zv-canvas-tab-icon"><CodeIcon /></span>
              <span>{t('studio.tabs.editor', 'Code Editor')}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={currentTab === 'markdown'}
              aria-controls="zv-canvas-markdown-panel"
              data-tab="markdown"
              className={`zv-canvas-tab-btn ${currentTab === 'markdown' ? 'zv-canvas-tab-btn--active' : ''}`}
              onClick={() => handleTabSelect('markdown')}
            >
              <span className="zv-canvas-tab-icon"><EyeIcon /></span>
              <span>{t('studio.tabs.markdown', 'Live Markdown')}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={currentTab === 'diff'}
              aria-controls="zv-canvas-diff-panel"
              data-tab="diff"
              className={`zv-canvas-tab-btn ${currentTab === 'diff' ? 'zv-canvas-tab-btn--active' : ''}`}
              onClick={() => handleTabSelect('diff')}
            >
              <span className="zv-canvas-tab-icon"><DiffIcon /></span>
              <span>{t('studio.tabs.diff', 'Diff Viewer')}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={currentTab === 'nodemap'}
              aria-controls="zv-canvas-nodemap-panel"
              data-tab="nodemap"
              className={`zv-canvas-tab-btn ${currentTab === 'nodemap' ? 'zv-canvas-tab-btn--active' : ''}`}
              onClick={() => handleTabSelect('nodemap')}
            >
              <span className="zv-canvas-tab-icon"><NodeMapIcon /></span>
              <span>{t('studio.tabs.nodemap', '2D Node Map')}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={currentTab === 'artifacts'}
              aria-controls="zv-canvas-artifacts-panel"
              data-tab="artifacts"
              className={`zv-canvas-tab-btn ${currentTab === 'artifacts' ? 'zv-canvas-tab-btn--active' : ''}`}
              onClick={() => handleTabSelect('artifacts')}
            >
              <span className="zv-canvas-tab-icon"><ArtifactsIcon /></span>
              <span>{t('studio.tabs.artifacts', 'Artifacts')}</span>
              {artifacts.length > 0 ? (
                <span className="zv-badge zv-badge--xs">{artifacts.length}</span>
              ) : null}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={currentTab === 'logs'}
              aria-controls="zv-canvas-logs-panel"
              data-tab="logs"
              className={`zv-canvas-tab-btn ${currentTab === 'logs' ? 'zv-canvas-tab-btn--active' : ''}`}
              onClick={() => handleTabSelect('logs')}
            >
              <span className="zv-canvas-tab-icon"><LogsIcon /></span>
              <span>{t('studio.tabs.logs', 'Logs')}</span>
              {logs.length > 0 ? (
                <span className="zv-badge zv-badge--xs">{logs.length}</span>
              ) : null}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={currentTab === 'variants'}
              aria-controls="zv-canvas-variants-panel"
              data-tab="variants"
              className={`zv-canvas-tab-btn ${currentTab === 'variants' ? 'zv-canvas-tab-btn--active' : ''}`}
              onClick={() => handleTabSelect('variants')}
            >
              <span className="zv-canvas-tab-icon"><VariantsIcon /></span>
              <span>{t('studio.tabs.variants', 'Variants (3-Up)')}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={currentTab === 'tokens'}
              aria-controls="zv-canvas-tokens-panel"
              data-tab="tokens"
              className={`zv-canvas-tab-btn ${currentTab === 'tokens' ? 'zv-canvas-tab-btn--active' : ''}`}
              onClick={() => handleTabSelect('tokens')}
            >
              <span className="zv-canvas-tab-icon"><TokensIcon /></span>
              <span>{t('studio.tabs.tokens', 'Design Tokens')}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={currentTab === 'inspector'}
              aria-controls="zv-canvas-inspector-panel"
              data-tab="inspector"
              className={`zv-canvas-tab-btn ${currentTab === 'inspector' ? 'zv-canvas-tab-btn--active' : ''}`}
              onClick={() => handleTabSelect('inspector')}
            >
              <span className="zv-canvas-tab-icon"><InspectorIcon /></span>
              <span>{t('studio.tabs.inspector', 'Inspector')}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={currentTab === 'critique'}
              aria-controls="zv-canvas-critique-panel"
              data-tab="critique"
              className={`zv-canvas-tab-btn ${currentTab === 'critique' ? 'zv-canvas-tab-btn--active' : ''}`}
              onClick={() => handleTabSelect('critique')}
            >
              <span className="zv-canvas-tab-icon"><CritiqueIcon /></span>
              <span>{t('studio.tabs.critique', 'UI Critique')}</span>
            </button>
          </nav>
        </div>

        {/* Right: Actions, Share, Export, Sidebar Toggle */}
        <div className="zv-canvas-actions">
          <button
            type="button"
            className={`zv-btn zv-btn--xs ${isCommentModeActive ? 'zv-btn--active zv-btn--studio-comment-active' : 'zv-btn--ghost'} zv-btn--studio-comment`}
            onClick={toggleCommentMode}
            title={isCommentModeActive ? 'Exit Comments Mode (C)' : 'Enter Comments Mode (C)'}
            aria-label="Toggle In-Canvas Comment"
            aria-pressed={isCommentModeActive}
          >
            <CommentBubbleIcon size={13} />
            <span>Comments</span>
            {effectivePins.length > 0 && (
              <span className="zv-comment-count-badge">{effectivePins.length}</span>
            )}
          </button>
          <button
            type="button"
            className="zv-btn zv-btn--xs zv-btn--ghost zv-btn--studio-share"
            onClick={handleShareLink}
            title="Share Prototype Link"
            aria-label="Share Prototype Link"
          >
            <Share2 size={13} />
            <span>Share Link</span>
          </button>
          <button
            type="button"
            className="zv-btn zv-btn--xs zv-btn--primary zv-btn--studio-export"
            onClick={() => {
              onExport?.('file');
              if (!onExport) downloadCanvasExport('file', localCode, localMarkdown, diffText || patchText || '', snapshot);
            }}
            title="Export File"
          >
            <Download size={13} />
            <span>Export</span>
          </button>

          {/* Single Unified Studio Sidebar Toggle */}
          <button
            type="button"
            className={`zv-btn zv-btn--xs ${isRightSidebarOpen ? 'zv-btn--active-tweaks' : 'zv-btn--ghost'}`}
            onClick={() => {
              setIsRightSidebarOpen((prev) => !prev);
              setIsTweaksOpen((prev) => !prev);
            }}
            title={isRightSidebarOpen ? 'Close Studio Sidebar' : 'Open Studio Sidebar'}
            aria-label="Toggle Studio Sidebar"
            aria-expanded={isRightSidebarOpen}
            data-testid="zv-toggle-sidebar-button"
          >
            <PanelRight size={13} />
            <span>{t('studio.drawers.studioTools', 'Studio Tools')}</span>
          </button>

          {/* View Mode Switcher — approved segmented pill triad
              [Code | Preview | Split View]: Code -> full editor pane,
              Preview -> real preview-only pane, Split View -> split panes.
              Variants 3-Up stays available as a secondary icon control. */}
          <div
            className="flex items-center p-0.5 rounded-full bg-[#1E1F23] border border-white/[0.06]"
            role="group"
            aria-label="Canvas View Modes"
            data-testid="zv-canvas-viewmode-pills"
          >
            <button
              type="button"
              data-testid="zv-canvas-viewmode-code"
              className={`px-3.5 py-1 rounded-full text-xs font-medium transition-all ${
                currentViewMode === 'full'
                  ? 'bg-[#121316] text-white shadow-sm'
                  : 'text-white/60 hover:text-white'
              }`}
              onClick={() => handleToggleViewMode('full')}
              aria-label={t('studio.viewMode.code', 'Code')}
              title={t('studio.viewMode.code', 'Code')}
            >
              {t('studio.viewMode.code', 'Code')}
            </button>
            <button
              type="button"
              data-testid="zv-canvas-viewmode-preview"
              className={`px-3.5 py-1 rounded-full text-xs font-medium transition-all ${
                currentViewMode === 'collapsed'
                  ? 'bg-[#121316] text-white shadow-sm'
                  : 'text-white/60 hover:text-white'
              }`}
              onClick={() => handleToggleViewMode('collapsed')}
              aria-label={t('studio.viewMode.preview', 'Preview')}
              title={t('studio.viewMode.preview', 'Preview')}
            >
              {t('studio.viewMode.preview', 'Preview')}
            </button>
            <button
              type="button"
              data-testid="zv-canvas-viewmode-split"
              className={`px-3.5 py-1 rounded-full text-xs font-medium transition-all ${
                currentViewMode === 'split'
                  ? 'bg-[#121316] text-white shadow-sm'
                  : 'text-white/60 hover:text-white'
              }`}
              onClick={() => handleToggleViewMode('split')}
              aria-label={t('studio.viewMode.split', 'Split View')}
              title={t('studio.viewMode.split', 'Split View')}
            >
              {t('studio.viewMode.split', 'Split View')}
            </button>
            <button
              type="button"
              className={`zv-btn zv-btn--xs zv-btn--icon-only ${currentViewMode === 'variants-3up' ? 'zv-btn--active' : ''}`}
              onClick={() => handleToggleViewMode('variants-3up')}
              title="3-Up Comparative Variants View"
              aria-label="3-Up Comparative Variants View"
            >
              <Layout3UpIcon />
            </button>
          </div>

          {onClose ? (
            <button
              type="button"
              className="zv-btn zv-btn--xs zv-btn--ghost zv-canvas-close-btn"
              onClick={onClose}
              aria-label="Close Canvas Panel"
              title="Close Canvas Panel"
            >
              <CloseIcon />
            </button>
          ) : null}
        </div>
      </header>

      {/* Multi-Document File Bar (when multiple documents are open) */}
      {documents.length > 0 ? (
        <div className="zv-canvas-doc-bar" role="tablist" aria-label="Open Documents">
          {documents.map((doc) => {
            const isSelected = activeDoc?.id === doc.id;
            // The active tab reflects the LIVE dirty state (debounced buffer
            // vs the document's persisted baseline); other tabs keep their
            // declared flag. CanvasActiveDocument is merged, not retyped.
            const renderedDoc: CanvasActiveDocument = isSelected
              ? { ...doc, isDirty: doc.isDirty || isActiveDocDirty }
              : doc;
            return (
              <div
                key={doc.id}
                role="tab"
                aria-selected={isSelected}
                className={`zv-canvas-doc-tab ${isSelected ? 'zv-canvas-doc-tab--active' : ''}`}
                onClick={() => handleSelectDocument(doc.id)}
              >
                <span className="zv-canvas-doc-icon"><FileIcon /></span>
                <span className="zv-canvas-doc-title" title={doc.filePath || doc.title}>
                  {doc.title || doc.filename || 'untitled'}
                </span>
                {renderedDoc.isDirty ? <span className="zv-canvas-dirty-dot" title="Unsaved changes">●</span> : null}
                {onCloseDocument ? (
                  <button
                    type="button"
                    className="zv-canvas-doc-close-btn"
                    onClick={(e) => handleCloseDoc(doc.id, e)}
                    aria-label={`Close ${doc.title}`}
                  >
                    <CloseIcon />
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}

      {/* Canvas Main Body */}
      <div className="zv-canvas-body" data-testid="zv-canvas-body">
        {/* TAB 1: CODE EDITOR & RUNNER */}
        {currentTab === 'editor' && (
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
        )}

        {/* TAB 2: MARKDOWN LIVE PREVIEW */}
        {currentTab === 'markdown' && (
          <div id="zv-canvas-markdown-panel" role="tabpanel" className="zv-canvas-view-container zv-canvas-markdown-view" data-testid="zv-canvas-markdown-view">
            <div className="zv-canvas-markdown-toolbar">
              <div className="zv-canvas-markdown-view-toggle">
                <button
                  type="button"
                  className={`zv-btn zv-btn--xs ${markdownViewStyle === 'split' ? 'zv-btn--primary' : 'zv-btn--ghost'}`}
                  onClick={() => setMarkdownViewStyle('split')}
                >
                  Split View
                </button>
                <button
                  type="button"
                  className={`zv-btn zv-btn--xs ${markdownViewStyle === 'preview' ? 'zv-btn--primary' : 'zv-btn--ghost'}`}
                  onClick={() => setMarkdownViewStyle('preview')}
                >
                  Rendered Preview
                </button>
                <button
                  type="button"
                  className={`zv-btn zv-btn--xs ${markdownViewStyle === 'source' ? 'zv-btn--primary' : 'zv-btn--ghost'}`}
                  onClick={() => setMarkdownViewStyle('source')}
                >
                  Raw Markdown
                </button>
              </div>

              <div className="zv-canvas-markdown-actions">
                <button
                  type="button"
                  className="zv-btn zv-btn--xs zv-btn--ghost"
                  onClick={() => {
                    if (typeof navigator !== 'undefined' && navigator.clipboard) {
                      navigator.clipboard.writeText(localMarkdown);
                    }
                  }}
                >
                  <span className="zv-btn-icon"><CopyIcon /></span> Copy Markdown
                </button>
              </div>
            </div>

            <div className="zv-canvas-markdown-container">
              {markdownViewStyle === 'split' ? (
                <div className="zv-canvas-split-container">
                  <div className="zv-canvas-split-pane zv-canvas-split-pane--left" style={{ width: leftPaneWidthPct }}>
                    <textarea
                      className="zv-canvas-textarea zv-canvas-markdown-input"
                      value={localMarkdown}
                      onChange={(e) => handleMarkdownChange(e.target.value)}
                      placeholder="Write markdown here..."
                      spellCheck={false}
                      aria-label="Markdown Source"
                      data-testid="zv-canvas-markdown-input"
                    />
                  </div>
                  <div
                    className="zv-canvas-resizer"
                    onMouseDown={handleMouseDown}
                    onDoubleClick={handleResizerDoubleClick}
                    role="separator"
                    aria-label="Resize Split View"
                  />
                  <div className="zv-canvas-split-pane zv-canvas-split-pane--right" style={{ width: rightPaneWidthPct }}>
                    <div className="zv-canvas-markdown-rendered-pane" data-testid="zv-canvas-markdown-preview">
                      {renderMarkdownContent(localMarkdown)}
                    </div>
                  </div>
                </div>
              ) : markdownViewStyle === 'preview' ? (
                <div className="zv-canvas-markdown-rendered-pane zv-canvas-markdown-rendered-pane--full" data-testid="zv-canvas-markdown-preview">
                  {renderMarkdownContent(localMarkdown)}
                </div>
              ) : (
                <textarea
                  className="zv-canvas-textarea zv-canvas-markdown-input zv-canvas-markdown-input--full"
                  value={localMarkdown}
                  onChange={(e) => handleMarkdownChange(e.target.value)}
                  spellCheck={false}
                  aria-label="Markdown Source"
                />
              )}
            </div>
          </div>
        )}

        {/* TAB 3: UNIFIED & SPLIT DIFF VIEWER */}
        {currentTab === 'diff' && (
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
        )}

        {/* TAB 4: 2D SPATIAL NODE MAP */}
        {currentTab === 'nodemap' && (
          <div id="zv-canvas-nodemap-panel" role="tabpanel" className="zv-canvas-view-container zv-canvas-nodemap-view" data-testid="zv-canvas-nodemap-view">
            <header className="zv-canvas-nodemap-header">
              <div className="zv-canvas-nodemap-title-group">
                <h3>2D Spatial Node Map</h3>
                <span className="zv-badge zv-badge--sm">{spatialEntities.length} Entities</span>
                <span className="zv-badge zv-badge--neutral">
                  Posture: {snapshot?.summary?.posture || 'healthy'}
                </span>
              </div>
              <p className="zv-canvas-nodemap-sub">
                Visual topology of workspace nodes, automations, approval gates, and control plane entities.
              </p>
            </header>

            <div className="zv-canvas-nodemap-grid" data-testid="zv-canvas-nodemap-grid" style={{ position: 'relative', minHeight: 520, overflow: 'auto' }}>
              {spatialEntities.map((entity) => {
                const entityLock = snapshot?.locks?.find((l) => l.entityId === entity.id);
                const position = nodePositions[entity.id] || entity.position;
                const planId = typeof entity.metadata?.planId === 'string' ? entity.metadata.planId : entity.id;
                const mutationKey = `approval:${planId}`;
                return (
                  <article
                    key={entity.id}
                    className={`zv-canvas-node-card zv-canvas-node-card--${entity.kind} zv-canvas-node-card--${entity.status}`}
                    data-entity-id={entity.id}
                    data-entity-kind={entity.kind}
                    data-entity-status={entity.status}
                    onPointerDown={(event) => startNodeDrag(event, entity)}
                    onPointerMove={moveNodeDrag}
                    onPointerUp={stopNodeDrag}
                    style={{ position: 'absolute', left: position.x, top: position.y, width: position.width || 260, minHeight: position.height || 150, touchAction: 'none' }}
                  >
                    <header className="zv-canvas-node-card__header">
                      <div className="zv-canvas-node-card__badge-group">
                        <span className={`zv-entity-badge zv-entity-badge--${entity.kind}`}>
                          {entity.kind.toUpperCase()}
                        </span>
                        <span className={`zv-status-badge zv-status-badge--${entity.status}`}>
                          {entity.status.replace('_', ' ').toUpperCase()}
                        </span>
                      </div>
                      <strong className="zv-canvas-node-card__title">{entity.title}</strong>
                    </header>

                    <p className="zv-canvas-node-card__summary">{entity.summary}</p>

                    {entityLock ? (
                      <div className="zv-canvas-node-card__lock-badge">
                        <span className="zv-canvas-lock-icon"><LockIcon /></span> Locked by <strong>{entityLock.owner}</strong>
                      </div>
                    ) : null}

                    <footer className="zv-canvas-node-card__actions">
                      {entity.status === 'waiting_approval' ? (
                        <button
                          type="button"
                          className="zv-btn zv-btn--xs zv-btn--success"
                           disabled={mutationState[mutationKey] === 'running'}
                           onClick={() => void runMutation(mutationKey, () => onApprovePlan?.(planId))}
                        >
                          <CheckIcon /> <span>Approve Plan</span>
                        </button>
                      ) : null}

                      {entityLock ? (
                        <button
                          type="button"
                          className="zv-btn zv-btn--xs zv-btn--warning"
                           disabled={mutationState[`release:${entity.id}`] === 'running'}
                           onClick={() => void runMutation(`release:${entity.id}`, () => onReleaseLock?.(entity.id))}
                        >
                          Release Lock
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="zv-btn zv-btn--xs zv-btn--ghost"
                           disabled={mutationState[`lock:${entity.id}`] === 'running'}
                           onClick={() => void runMutation(`lock:${entity.id}`, () => onAcquireLock?.(entity.id, undefined))}
                        >
                          Acquire Lock
                        </button>
                      )}

                      <button
                        type="button"
                        className="zv-btn zv-btn--xs zv-btn--ghost"
                         disabled={mutationState[`layout:${entity.id}`] === 'running'}
                         onClick={() => void runMutation(`layout:${entity.id}`, () => onSaveLayout?.(entity.id, position))}
                        title="Persist Layout Position"
                      >
                        Save Pos
                      </button>
                    </footer>
                  </article>
                );
              })}
            </div>

            {/* Diagrams section if available in snapshot */}
            {snapshot?.diagrams && snapshot.diagrams.length > 0 ? (
              <div className="zv-canvas-diagrams-section">
                <h4>Architecture &amp; Flow Diagrams</h4>
                <div className="zv-canvas-diagrams-grid">
                  {snapshot.diagrams.map((diag) => (
                    <div key={diag.id} className="zv-canvas-diagram-card">
                      <strong>{diag.title}</strong>
                      <CanvasMermaid id={diag.id} source={diag.mermaid} />
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        )}

        {/* TAB 5: SESSION ARTIFACTS DRAWER / VIEW */}
        {currentTab === 'artifacts' && (
          <div id="zv-canvas-artifacts-panel" role="tabpanel" className="zv-canvas-view-container zv-canvas-artifacts-view" data-testid="zv-canvas-artifacts-view">
            <ZavorthControlArtifactsDrawer
              isOpen={true}
              open={true}
              onClose={() => handleTabSelect('editor')}
              artifacts={artifacts}
              onDownloadArtifact={onDownloadArtifact}
            />
          </div>
        )}

        {/* TAB 6: EXECUTION LOGS */}
        {currentTab === 'logs' && (
          <div id="zv-canvas-logs-panel" role="tabpanel" className="zv-canvas-view-container zv-canvas-logs-view" data-testid="zv-canvas-logs-view">
            <div className="zv-canvas-logs-toolbar">
              {/* Level Filter Pills */}
              <div className="zv-canvas-logs-level-filters" role="group" aria-label="Filter logs by level">
                {(['all', 'info', 'warn', 'error', 'debug'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    className={`zv-btn zv-btn--xs ${
                      logFilterLevel === lvl ? 'zv-btn--primary' : 'zv-btn--ghost'
                    }`}
                    onClick={() => setLogFilterLevel(lvl)}
                  >
                    {lvl.toUpperCase()}
                  </button>
                ))}
              </div>

              {/* Search Box */}
              <div className="zv-canvas-logs-search">
                <input
                  type="search"
                  className="zv-input zv-input--sm"
                  placeholder="Filter logs by message or source..."
                  value={logSearchQuery}
                  onChange={(e) => setLogSearchQuery(e.target.value)}
                  aria-label="Filter logs"
                />
              </div>

              <div className="zv-canvas-logs-meta">
                <span>
                  Showing {filteredLogs.length} of {logs.length} logs
                </span>
              </div>
            </div>

            {/* Logs List Body */}
            <div className="zv-canvas-logs-body">
              {filteredLogs.length === 0 ? (
                <div className="zv-canvas-logs-empty">
                  <span><LogsIcon /></span>
                  <p>No log records matching filter.</p>
                </div>
              ) : (
                <ul className="zv-canvas-logs-list" role="list">
                  {filteredLogs.map((log) => (
                    <li
                      key={log.id}
                      className={`zv-canvas-log-item zv-canvas-log-item--${log.level}`}
                      role="listitem"
                    >
                      <span className="zv-canvas-log-timestamp">
                        {typeof log.timestamp === 'number'
                          ? new Date(log.timestamp).toLocaleTimeString()
                          : String(log.timestamp)}
                      </span>
                      <span className={`zv-log-level-badge zv-log-level-badge--${log.level}`}>
                        {log.level.toUpperCase()}
                      </span>
                      {log.source ? (
                        <span className="zv-canvas-log-source">[{log.source}]</span>
                      ) : null}
                      <span className="zv-canvas-log-message">{log.message}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {/* TAB 7: 3-UP VARIANTS COMPARATIVE VIEW */}
        {(currentTab === 'variants' || currentViewMode === 'variants-3up') && (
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
                                {renderPinsLayer()}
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
                                {renderPinsLayer()}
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
                            {effectiveArtboardLayout !== '1-up' && isActive && renderPinsLayer()}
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
                <aside className="zv-studio-right-sidebar" aria-label="Studio Workbench Tools">
                  <header className="zv-sidebar-header">
                    <div className="zv-sidebar-segmented-tabs" role="tablist" aria-label="Studio Panes">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={sidebarTab === 'tweaks'}
                        className={`zv-sidebar-tab-btn ${sidebarTab === 'tweaks' ? 'zv-sidebar-tab-btn--active' : ''}`}
                        onClick={() => {
                          setSidebarTab('tweaks');
                          setIsTweaksOpen(true);
                        }}
                        title="Design Tokens & Styling"
                        data-testid="zv-sidebar-tab-tweaks"
                      >
                        <SlidersIcon size={12} />
                        <span>Tokens</span>
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={sidebarTab === 'inspector'}
                        className={`zv-sidebar-tab-btn ${sidebarTab === 'inspector' ? 'zv-sidebar-tab-btn--active' : ''}`}
                        onClick={() => {
                          setSidebarTab('inspector');
                          setLocalInspectorDrawerOpen(true);
                        }}
                        title="Selected DOM Element Inspector"
                        data-testid="zv-sidebar-tab-inspector"
                      >
                        <InspectorIcon size={12} />
                        <span>Element</span>
                      </button>
                    </div>
                    <div className="zv-sidebar-header-actions">
                      <button
                        type="button"
                        className="zv-sidebar-close-btn"
                        onClick={() => {
                          setIsRightSidebarOpen(false);
                          setIsTweaksOpen(false);
                          setLocalInspectorDrawerOpen(false);
                          setLocalCritiqueDrawerOpen(false);
                        }}
                        aria-label="Close Sidebar"
                        title="Close Sidebar"
                      >
                        <CloseIcon />
                      </button>
                    </div>
                  </header>

                  <div className="zv-sidebar-content">
                    {sidebarTab === 'tweaks' && (
                      <div
                        className="zv-floating-tweaks-card zv-sidebar-pane"
                        role="region"
                        aria-label="Living Tweaks Panel"
                      >
                        <div className="zv-tweaks-body">
                          {/* Section 1: Theme Palette with Beds-style swatches & custom chip */}
                          {/* Section 1: Palette */}
                          <div className="zv-beds-card-section">
                            <div className="zv-beds-card-header">
                              <span className="zv-beds-card-eyebrow">{t('studio.liveEditor.palette', 'Theme Palette')}</span>
                              <span className="zv-beds-card-badge">7 Colors</span>
                            </div>
                            <div className="zv-beds-swatches-grid" role="radiogroup" aria-label="Theme Swatches">
                              {[
                                { id: 'stone', label: 'Stone', hex: '#c85d3e' },
                                { id: 'moss', label: 'Moss', hex: '#5b7553' },
                                { id: 'mist', label: 'Mist', hex: '#7b8794' },
                                { id: 'clay', label: 'Clay', hex: '#c99a6b' },
                                { id: 'dusk', label: 'Dusk', hex: '#8b8fb3' },
                                { id: 'sakura', label: 'Sakura', hex: '#d4a5a5' },
                                { id: 'ink', label: 'Ink', hex: '#121316' },
                              ].map((s) => (
                                <button
                                  key={s.id}
                                  type="button"
                                  className={`zv-beds-swatch-dot ${activeThemeKey === s.id ? 'zv-beds-swatch-dot--active' : ''}`}
                                  style={{ backgroundColor: s.hex }}
                                  onClick={() => {
                                    setActiveThemeKey(s.id as CanvasThemeKey);
                                    handleTweakToken('--zv-theme-palette', s.id);
                                    handleTweakToken('--zv-color-accent', s.hex);
                                    handleTweakToken('color', s.hex);
                                  }}
                                  title={s.label}
                                  aria-label={`Theme ${s.label}`}
                                >
                                  {activeThemeKey === s.id && <span className="zv-beds-swatch-pip" />}
                                </button>
                              ))}
                            </div>
                            <div className="zv-beds-custom-color-card">
                              <label className="zv-beds-color-picker-trigger" title="Pick Any Dynamic Color">
                                <input
                                  type="color"
                                  value={customColorHex}
                                  onChange={(e) => {
                                    const hex = e.target.value;
                                    setCustomColorHex(hex);
                                    setActiveThemeKey('custom');
                                    handleTweakToken('--zv-theme-palette', 'custom');
                                    handleTweakToken('--zv-color-accent', hex);
                                    handleTweakToken('--zv-color-primary', hex);
                                    handleTweakToken('color', hex);
                                  }}
                                  className="zv-beds-color-input-hidden"
                                  aria-label="Dynamic Brand Color Picker"
                                />
                                <span className="zv-beds-color-swatch-chip" style={{ backgroundColor: customColorHex }} />
                                <span className="zv-beds-color-hex-text">{customColorHex.toUpperCase()}</span>
                                <span className="zv-beds-custom-badge">Dynamic</span>
                              </label>
                            </div>
                          </div>

                          {/* Section 2: Typography Style with 2x2 Grid */}
                          <div className="zv-beds-card-section">
                            <div className="zv-beds-card-header">
                              <span className="zv-beds-card-eyebrow">{t('studio.liveEditor.typography', 'Typography Style')}</span>
                              <span className="zv-beds-card-badge">4 Families</span>
                            </div>
                            <div className="zv-beds-font-grid" role="radiogroup" aria-label="Font Family Selection">
                              {[
                                { id: 'inter', category: 'SANS', label: 'Inter', role: 'Modern & Clean', font: "'Inter', -apple-system, sans-serif", icon: Type },
                                { id: 'playfair', category: 'SERIF', label: 'Playfair Display', role: 'Editorial & Refined', font: "'Playfair Display', Georgia, serif", icon: BookOpen },
                                { id: 'jetbrains', category: 'MONO', label: 'JetBrains Mono', role: 'Code & Technical', font: "'JetBrains Mono', monospace", icon: Code2 },
                                { id: 'syne', category: 'DISPLAY', label: 'Syne', role: 'Bold & Geometric', font: "'Syne', sans-serif", icon: Sparkles },
                              ].map((f) => {
                                const IconComp = f.icon;
                                const isSelected = activeFontKey === f.id;
                                return (
                                  <button
                                    key={f.id}
                                    type="button"
                                    role="radio"
                                    aria-checked={isSelected}
                                    className={`zv-beds-font-tile ${isSelected ? 'zv-beds-font-tile--active' : ''}`}
                                    onClick={() => {
                                      setActiveFontKey(f.id as CanvasFontKey);
                                      const fontsMap: Record<string, string> = {
                                        inter: "'Inter', -apple-system, sans-serif",
                                        playfair: "'Playfair Display', Georgia, serif",
                                        jetbrains: "'JetBrains Mono', monospace",
                                        syne: "'Syne', sans-serif",
                                      };
                                      handleTweakToken('--zv-font-sans', fontsMap[f.id] || f.id);
                                      handleTweakToken('font-family', fontsMap[f.id] || f.id);
                                    }}
                                    aria-label={`Select ${f.label} (${f.category}) Font`}
                                  >
                                    <div className="zv-beds-font-tile__body">
                                      <div className="zv-beds-font-tile__top-row">
                                        <span className="zv-beds-font-tile__category">{f.category}</span>
                                        <span className="zv-beds-font-tile__icon-wrapper" aria-hidden="true">
                                          <IconComp size={14} className="zv-beds-font-tile__icon" />
                                        </span>
                                      </div>
                                      <span className="zv-beds-font-tile__name" style={{ fontFamily: f.font }}>
                                        {f.label}
                                      </span>
                                      <span className="zv-beds-font-tile__role">{f.role}</span>
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {/* Section 3: Scale & Metrics Range Sliders */}
                          <div className="zv-beds-card-section">
                            <div className="zv-beds-card-header">
                              <span className="zv-beds-card-eyebrow">{t('studio.liveEditor.scale', 'Scale & Metrics')}</span>
                              <span className="zv-beds-card-badge">Fluid Rem</span>
                            </div>

                            <div className="zv-beds-sliders-stack">
                              <div className="zv-beds-range-slider">
                                <div className="zv-beds-range-slider__meta">
                                  <label htmlFor="zv-heading-scale-slider" className="zv-beds-range-slider__label">
                                    {t('studio.liveEditor.headingSize', 'Heading Size')}
                                  </label>
                                  <output htmlFor="zv-heading-scale-slider" className="zv-beds-range-slider__val">
                                    <bdi>{headingSizePercent}%</bdi>
                                  </output>
                                </div>
                                <div className="zv-beds-range-slider__wrapper">
                                  <div className="zv-beds-range-slider__track" aria-hidden="true">
                                    <span
                                      className="zv-beds-range-slider__fill"
                                      style={{ width: `${Math.max(0, Math.min(100, ((headingSizePercent - 70) / (150 - 70)) * 100))}%` }}
                                    />
                                  </div>
                                  <input
                                    id="zv-heading-scale-slider"
                                    type="range"
                                    min="70"
                                    max="150"
                                    value={headingSizePercent}
                                    onChange={(e) => {
                                      const val = Number(e.target.value);
                                      setHeadingSizePercent(val);
                                      handleTweakToken('heading-scale', `${val}%`);
                                    }}
                                    className="zv-beds-range-slider__input"
                                    aria-label="Heading Size Slider"
                                  />
                                </div>
                              </div>

                              <div className="zv-beds-range-slider">
                                <div className="zv-beds-range-slider__meta">
                                  <label htmlFor="zv-body-scale-slider" className="zv-beds-range-slider__label">
                                    {t('studio.liveEditor.bodySize', 'Body Size')}
                                  </label>
                                  <output htmlFor="zv-body-scale-slider" className="zv-beds-range-slider__val">
                                    <bdi>{bodySizePercent}%</bdi>
                                  </output>
                                </div>
                                <div className="zv-beds-range-slider__wrapper">
                                  <div className="zv-beds-range-slider__track" aria-hidden="true">
                                    <span
                                      className="zv-beds-range-slider__fill"
                                      style={{ width: `${Math.max(0, Math.min(100, ((bodySizePercent - 70) / (150 - 70)) * 100))}%` }}
                                    />
                                  </div>
                                  <input
                                    id="zv-body-scale-slider"
                                    type="range"
                                    min="70"
                                    max="150"
                                    value={bodySizePercent}
                                    onChange={(e) => {
                                      const val = Number(e.target.value);
                                      setBodySizePercent(val);
                                      handleTweakToken('body-scale', `${val}%`);
                                    }}
                                    className="zv-beds-range-slider__input"
                                    aria-label="Body Size Slider"
                                  />
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {sidebarTab === 'inspector' && (
                      <div
                        className="zv-canvas-drawer zv-canvas-drawer--inspector zv-sidebar-pane"
                        role="region"
                        aria-label="DOM Element Inspector Rail"
                        data-testid="zv-drawer-inspector"
                      >
                        <div className="zv-drawer-body">
                          <div className="zv-inspector-sheet">
                            {/* Target Header Strip */}
                            <div className="zv-sheet-section zv-sheet-section--target">
                              <div className="zv-sheet-target-bar">
                                <span className="zv-sheet-tag-badge">
                                  &lt;{effectiveInspectedElement?.tag?.toLowerCase() || 'h1'}&gt;
                                </span>
                                <span className="zv-sheet-target-selector" title={effectiveInspectedElement?.selector || '#hero-title'}>
                                  {effectiveInspectedElement?.stableId ? `#${effectiveInspectedElement.stableId}` : (effectiveInspectedElement?.selector || '#hero-title')}
                                </span>
                                <span className="zv-sheet-target-dims">
                                  {effectiveInspectedElement?.dimensions
                                    ? `${effectiveInspectedElement.dimensions.width} × ${effectiveInspectedElement.dimensions.height}`
                                    : '620 × 38'}
                                </span>
                                <button
                                  type="button"
                                  className="zv-sheet-copy-btn"
                                  onClick={handleCopyElementCss}
                                  title="Copy CSS rules to clipboard"
                                  aria-label="Copy CSS rules"
                                >
                                  {copiedCss ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
                                  <span>{copiedCss ? 'Copied' : 'CSS'}</span>
                                </button>
                              </div>
                            </div>

                            {/* Direct Content Editor */}
                            <div className="zv-sheet-section">
                              <div className="zv-sheet-section-header">
                                <span className="zv-sheet-section-label">{t('studio.inspector.contentTitle', 'Content')}</span>
                                <span className="zv-sheet-live-tag">
                                  <span className="zv-sheet-live-dot" />
                                  <span>{t('studio.inspector.liveSync', 'Live')}</span>
                                </span>
                              </div>
                              <div className="zv-sheet-field-wrap">
                                <textarea
                                  className="zv-sheet-textarea"
                                  rows={2}
                                  value={inspectedText}
                                  onChange={(e) => handleUpdateInspectedText(e.target.value)}
                                  placeholder={t('studio.inspector.textPlaceholder', 'Edit text content of selected element...')}
                                  aria-label="Edit element text content"
                                />
                              </div>
                            </div>

                            {/* Typography */}
                            <div className="zv-sheet-section">
                              <div className="zv-sheet-section-header">
                                <span className="zv-sheet-section-label">{t('studio.inspector.typographyTitle', 'Typography')}</span>
                              </div>

                              <div className="zv-sheet-row">
                                <span className="zv-sheet-row-label">{t('studio.inspector.fontSize', 'Size')}</span>
                                <div className="zv-sheet-stepper">
                                  <button
                                    type="button"
                                    className="zv-sheet-step-btn"
                                    onClick={() => {
                                      const current = parseInt(effectiveInspectedElement?.styles?.['font-size'] || '32', 10) || 32;
                                      const next = Math.max(10, current - 2);
                                      handleTweakToken('font-size', `${next}px`);
                                    }}
                                    aria-label="Decrease font size"
                                  >
                                    -
                                  </button>
                                  <input
                                    type="text"
                                    className="zv-sheet-step-input"
                                    value={effectiveInspectedElement?.styles?.['font-size'] || '32px'}
                                    onChange={(e) => handleTweakToken('font-size', e.target.value)}
                                    aria-label="Font size value"
                                  />
                                  <button
                                    type="button"
                                    className="zv-sheet-step-btn"
                                    onClick={() => {
                                      const current = parseInt(effectiveInspectedElement?.styles?.['font-size'] || '32', 10) || 32;
                                      const next = Math.min(96, current + 2);
                                      handleTweakToken('font-size', `${next}px`);
                                    }}
                                    aria-label="Increase font size"
                                  >
                                    +
                                  </button>
                                </div>
                              </div>

                              <div className="zv-sheet-row">
                                <span className="zv-sheet-row-label">{t('studio.inspector.weight', 'Weight')}</span>
                                <div className="zv-sheet-segments" role="radiogroup" aria-label="Font Weight">
                                  {[
                                    { label: '400', val: '400', name: 'Regular' },
                                    { label: '500', val: '500', name: 'Medium' },
                                    { label: '600', val: '600', name: 'Semi' },
                                    { label: '700', val: '700', name: 'Bold' },
                                  ].map((w) => {
                                    const active = (effectiveInspectedElement?.styles?.['font-weight'] || '700') === w.val;
                                    return (
                                      <button
                                        key={w.val}
                                        type="button"
                                        className={`zv-sheet-seg-btn ${active ? 'zv-sheet-seg-btn--active' : ''}`}
                                        onClick={() => handleTweakToken('font-weight', w.val)}
                                        title={`${w.name} (${w.label})`}
                                      >
                                        {w.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>

                              <div className="zv-sheet-row">
                                <span className="zv-sheet-row-label">{t('studio.inspector.align', 'Align')}</span>
                                <div className="zv-sheet-segments" role="radiogroup" aria-label="Text Align">
                                  {[
                                    { label: 'Left', val: 'left', icon: <AlignLeft size={12} /> },
                                    { label: 'Center', val: 'center', icon: <AlignCenter size={12} /> },
                                    { label: 'Right', val: 'right', icon: <AlignRight size={12} /> },
                                  ].map((al) => {
                                    const active = (effectiveInspectedElement?.styles?.['text-align'] || 'left') === al.val;
                                    return (
                                      <button
                                        key={al.val}
                                        type="button"
                                        className={`zv-sheet-seg-btn zv-sheet-seg-btn--icon ${active ? 'zv-sheet-seg-btn--active' : ''}`}
                                        onClick={() => handleTweakToken('text-align', al.val)}
                                        title={`Align ${al.label}`}
                                        aria-label={`Align ${al.label}`}
                                      >
                                        {al.icon}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            </div>

                            {/* Appearance & Color */}
                            <div className="zv-sheet-section">
                              <div className="zv-sheet-section-header">
                                <span className="zv-sheet-section-label">{t('studio.inspector.appearanceTitle', 'Appearance')}</span>
                              </div>

                              <div className="zv-sheet-row">
                                <span className="zv-sheet-row-label">{t('studio.inspector.textColor', 'Color')}</span>
                                <div className="zv-sheet-color-cluster">
                                  <label className="zv-sheet-swatch-trigger" title="Select color">
                                    <span
                                      className="zv-sheet-swatch-preview"
                                      style={{ backgroundColor: effectiveInspectedElement?.styles?.['color'] || '#ffffff' }}
                                    />
                                    <input
                                      type="color"
                                      className="zv-sheet-color-native"
                                      value={effectiveInspectedElement?.styles?.['color']?.startsWith('#') ? effectiveInspectedElement.styles['color'] : '#ffffff'}
                                      onChange={(e) => handleTweakToken('color', e.target.value)}
                                      aria-label="Color Picker"
                                    />
                                  </label>
                                  <input
                                    type="text"
                                    className="zv-sheet-hex-input"
                                    value={effectiveInspectedElement?.styles?.['color'] || '#ffffff'}
                                    onChange={(e) => handleTweakToken('color', e.target.value)}
                                    aria-label="Color Hex"
                                  />
                                  <div className="zv-sheet-quick-palette">
                                    {['#ffffff', '#00e88f', '#94a3b8'].map((c) => (
                                      <button
                                        key={c}
                                        type="button"
                                        className="zv-sheet-palette-dot"
                                        style={{ backgroundColor: c }}
                                        onClick={() => handleTweakToken('color', c)}
                                        title={`Preset ${c}`}
                                        aria-label={`Preset ${c}`}
                                      />
                                    ))}
                                  </div>
                                </div>
                              </div>

                              <div className="zv-sheet-row">
                                <span className="zv-sheet-row-label">{t('studio.inspector.radius', 'Radius')}</span>
                                <div className="zv-sheet-segments" role="radiogroup" aria-label="Border Radius">
                                  {[
                                    { label: '0', val: '0px' },
                                    { label: '4px', val: '4px' },
                                    { label: '8px', val: '8px' },
                                    { label: '16px', val: '16px' },
                                    { label: 'Full', val: '9999px' },
                                  ].map((r) => {
                                    const active = (effectiveInspectedElement?.styles?.['border-radius'] || '0px') === r.val;
                                    return (
                                      <button
                                        key={r.val}
                                        type="button"
                                        className={`zv-sheet-seg-btn ${active ? 'zv-sheet-seg-btn--active' : ''}`}
                                        onClick={() => {
                                          handleTweakToken('border-radius', r.val);
                                          handleTweakToken('--zv-radius-md', r.val);
                                        }}
                                      >
                                        {r.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            </div>

                            {/* Spacing */}
                            <div className="zv-sheet-section">
                              <div className="zv-sheet-section-header">
                                <span className="zv-sheet-section-label">{t('studio.inspector.spacingTitle', 'Spacing')}</span>
                              </div>

                              <div className="zv-sheet-row">
                                <span className="zv-sheet-row-label">{t('studio.inspector.marginBottom', 'Margin Bottom')}</span>
                                <div className="zv-sheet-segments" role="radiogroup" aria-label="Margin Bottom">
                                  {[
                                    { label: '0', val: '0px' },
                                    { label: '8', val: '8px' },
                                    { label: '16', val: '16px' },
                                    { label: '24', val: '24px' },
                                    { label: '32', val: '32px' },
                                  ].map((m) => {
                                    const active = (effectiveInspectedElement?.styles?.['margin-bottom'] || '16px') === m.val;
                                    return (
                                      <button
                                        key={m.val}
                                        type="button"
                                        className={`zv-sheet-seg-btn ${active ? 'zv-sheet-seg-btn--active' : ''}`}
                                        onClick={() => handleTweakToken('margin-bottom', m.val)}
                                      >
                                        {m.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            </div>

                            {/* Applied Rules */}
                            <div className="zv-sheet-section zv-sheet-section--rules">
                              <div className="zv-sheet-section-header">
                                <span className="zv-sheet-section-label">{t('studio.inspector.activeProperties', 'Applied Rules')}</span>
                              </div>
                              <div className="zv-sheet-rules-table">
                                {Object.entries(effectiveInspectedElement?.styles || {
                                  'font-size': '32px',
                                  'font-weight': '700',
                                  'color': '#ffffff',
                                }).map(([rule, val]) => (
                                  <div key={rule} className="zv-sheet-rule-line">
                                    <span className="zv-sheet-rule-prop">{rule}:</span>
                                    <span className="zv-sheet-rule-val">{val};</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </aside>
              )}
            </div>
          </div>
        )}

        {/* TAB 8: DESIGN SYSTEM TOKENS */}
        {currentTab === 'tokens' && (
          <div id="zv-canvas-tokens-panel" role="tabpanel" className="zv-canvas-view-container zv-canvas-tokens-view" data-testid="zv-canvas-tokens-view">
            <div className="zv-canvas-tokens-toolbar">
              <div className="zv-canvas-tokens-meta">
                <span className="zv-canvas-icon"><TokensIcon /></span>
                <strong>{t('studio.tokens.title', 'Design System Tokens')}</strong>
                <span className="zv-badge zv-badge--sm">CSS VARIABLES</span>
              </div>
              <div className="zv-canvas-tokens-actions">
                <button
                  type="button"
                  className="zv-btn zv-btn--xs zv-btn--ghost"
                  onClick={() => {
                    const cssExport = Object.entries(resolvedTokens)
                      .map(([k, v]) => `  ${k}: ${v};`)
                      .join('\n');
                    void navigator.clipboard?.writeText?.(`:root {\n${cssExport}\n}`);
                  }}
                >
                  {t('studio.tokens.copyCss', 'Copy CSS Variables')}
                </button>
              </div>
            </div>

            <div className="zv-canvas-tokens-content">
              <section className="zv-canvas-token-section">
                <h3 className="zv-canvas-token-heading">Brand Color Palette</h3>
                <div className="zv-canvas-color-swatches-grid">
                  {colorTokens.map(([key, val]) => (
                    <div key={key} className="zv-canvas-swatch-card" onClick={() => void navigator.clipboard?.writeText?.(val)}>
                      <div className="zv-canvas-swatch-chip" style={{ backgroundColor: val }} />
                      <div className="zv-canvas-swatch-info">
                        <code>{key}</code>
                        <span>{val}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Typography & Spacing Scales */}
              <section className="zv-canvas-token-section">
                <h3 className="zv-canvas-token-heading">Scale & Metrics</h3>
                <div className="zv-canvas-metrics-tokens-grid">
                  {metricTokens.map(([key, val]) => (
                    <div key={key} className="zv-canvas-metric-token-card">
                      <code>{key}</code>
                      <strong>{val}</strong>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </div>
        )}

        {/* TAB 9: DOM ELEMENT INSPECTOR RAIL */}
        {currentTab === 'inspector' && (
          <div id="zv-canvas-inspector-panel" role="tabpanel" className="zv-canvas-view-container zv-canvas-inspector-view" data-testid="zv-canvas-inspector-view">
            <div className="zv-canvas-inspector-toolbar">
              <div className="zv-canvas-inspector-meta">
                <span className="zv-canvas-icon"><InspectorIcon /></span>
                <strong>{t('studio.inspector.title', 'DOM Element Inspector Rail')}</strong>
                <span className="zv-badge zv-badge--sm">ZERO-TOKEN EDITING</span>
              </div>
            </div>

            <div className="zv-canvas-inspector-content">
              {/* Live Studio Visual Styling Section */}
              <div className="zv-canvas-live-tweak-section" data-testid="zv-canvas-live-tweaks">
                <div className="zv-live-tweak-group">
                  <span className="zv-live-tweak-label">{t('studio.liveEditor.palette', 'Theme Palette & Accents')}</span>
                  <div className="zv-palette-swatches-row" role="radiogroup" aria-label="Color Palette Swatches">
                    {[
                      { name: 'Indigo Horizon', hex: '#6366f1' },
                      { name: 'Electric Sky', hex: '#38bdf8' },
                      { name: 'Emerald Clean', hex: '#10b981' },
                      { name: 'Amber Solar', hex: '#f59e0b' },
                      { name: 'Rose Luxe', hex: '#f43f5e' },
                      { name: 'Violet Iris', hex: '#a855f7' },
                    ].map((swatch) => (
                      <button
                        key={swatch.hex}
                        type="button"
                        className="zv-palette-swatch-dot"
                        style={{ backgroundColor: swatch.hex }}
                        title={swatch.name}
                        aria-label={swatch.name}
                        onClick={() => {
                          handleTweakToken('--zv-color-primary', swatch.hex);
                          handleTweakToken('color', swatch.hex);
                        }}
                      />
                    ))}
                  </div>
                </div>

                <div className="zv-live-tweak-group">
                  <span className="zv-live-tweak-label">{t('studio.liveEditor.typography', 'Typography Engine')}</span>
                  <div className="zv-typography-pills-row" role="radiogroup" aria-label="Typography Family">
                    {[
                      { name: 'Inter', font: 'Inter, system-ui, sans-serif' },
                      { name: 'Playfair', font: 'Playfair Display, serif' },
                      { name: 'JetBrains', font: 'JetBrains Mono, monospace' },
                      { name: 'Syne', font: 'Syne, sans-serif' },
                    ].map((fontItem) => (
                      <button
                        key={fontItem.name}
                        type="button"
                        className="zv-typography-pill"
                        title={fontItem.name}
                        aria-label={`Font ${fontItem.name}`}
                        onClick={() => {
                          handleTweakToken('--zv-font-sans', fontItem.font);
                          handleTweakToken('font-family', fontItem.font);
                        }}
                      >
                        {fontItem.name}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="zv-live-tweak-group">
                  <div className="zv-live-slider-row">
                    <span className="zv-live-tweak-label">{t('studio.liveEditor.fontSize', 'Font Size')}</span>
                    <input
                      type="range"
                      min="16"
                      max="56"
                      defaultValue="32"
                      className="zv-live-range-slider"
                      aria-label="Font Size Slider"
                      onChange={(e) => {
                        handleTweakToken('font-size', `${e.target.value}px`);
                      }}
                    />
                  </div>
                  <div className="zv-live-slider-row">
                    <span className="zv-live-tweak-label">{t('studio.liveEditor.radius', 'Border Radius')}</span>
                    <input
                      type="range"
                      min="0"
                      max="24"
                      defaultValue="8"
                      className="zv-live-range-slider"
                      aria-label="Border Radius Slider"
                      onChange={(e) => {
                        handleTweakToken('border-radius', `${e.target.value}px`);
                        handleTweakToken('--zv-radius-md', `${e.target.value}px`);
                      }}
                    />
                  </div>
                </div>
              </div>

              <div className="zv-canvas-inspector-card">
                <span className="zv-canvas-inspector-eyebrow">{t('studio.inspector.activeSelector', 'Active Target Selector')}</span>
                <code className="zv-canvas-inspector-selector">
                  {effectiveInspectedElement?.selector || 'main > header > h1.zv-hero-title'}
                </code>
                {effectiveInspectedElement?.stableId ? (
                  <div className="zv-canvas-inspector-anchor">
                    <span>{t('studio.inspector.stableAnchor', 'Stable Anchor:')}</span>
                    <code>{effectiveInspectedElement.stableId}</code>
                  </div>
                ) : null}
              </div>

              <div className="zv-canvas-inspector-geometry-grid">
                <div className="zv-canvas-geometry-box">
                  <span className="zv-canvas-geometry-label">{t('studio.inspector.boundingBox', 'Bounding Box')}</span>
                  <strong>
                    {effectiveInspectedElement?.dimensions
                      ? `${effectiveInspectedElement.dimensions.width}px × ${effectiveInspectedElement.dimensions.height}px`
                      : '640px × 56px'}
                  </strong>
                </div>
                <div className="zv-canvas-geometry-box">
                  <span className="zv-canvas-geometry-label">{t('studio.inspector.domTag', 'DOM Tag')}</span>
                  <code>{effectiveInspectedElement?.tag?.toUpperCase() || 'H1'}</code>
                </div>
              </div>

              <section className="zv-canvas-inspector-styles">
                <h4 className="zv-canvas-inspector-subtitle">{t('studio.inspector.activeProperties', 'Active CSS Custom Properties')}</h4>
                <div className="zv-canvas-rules-list">
                  {Object.entries(effectiveInspectedElement?.styles || {
                    'color': 'var(--zv-color-primary, #00e88f)',
                    'font-size': '2.25rem',
                    'font-weight': '700',
                    'line-height': '1.25',
                    'margin-bottom': '1rem',
                  }).map(([rule, val]) => (
                    <div key={rule} className="zv-canvas-rule-row">
                      <span className="zv-canvas-rule-name">{rule}:</span>
                      <input
                        type="text"
                        className="zv-canvas-rule-input zv-input zv-input--xs"
                        defaultValue={val}
                        onBlur={(e) => {
                          const newVal = e.target.value.trim();
                          if (newVal && newVal !== val) {
                            handleTweakToken(rule, newVal);
                          }
                        }}
                        aria-label={`Rule ${rule}`}
                      />
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </div>
        )}

        {/* TAB 10: UI CRITIQUE & ACCESSIBILITY GOVERNANCE */}
        {currentTab === 'critique' && (
          <div id="zv-canvas-critique-panel" role="tabpanel" className="zv-canvas-view-container zv-canvas-critique-view" data-testid="zv-canvas-critique-view">
            <div className="zv-canvas-critique-toolbar">
              <div className="zv-canvas-critique-meta">
                <span className="zv-canvas-icon"><CritiqueIcon /></span>
                <strong>{t('studio.critique.title', 'UI Review & Quality Governance')}</strong>
                <div
                  className={`zv-verifier-pill zv-verifier-pill--${effectiveVerifierStatus}`}
                  data-testid="zv-verifier-pill"
                  title={`Studio Verifier: ${effectiveVerifierLabel}`}
                  aria-label={`Studio Verifier: ${effectiveVerifierLabel}`}
                >
                  <span className="zv-verifier-dot" aria-hidden="true" />
                  <span className="zv-verifier-label">{effectiveVerifierLabel}</span>
                </div>
                <span className="zv-badge zv-badge--success zv-badge--sm">WCAG 2.2 AA</span>
              </div>
              <div className="zv-canvas-critique-actions">
                <button
                  type="button"
                  className="zv-btn zv-btn--xs zv-btn--primary"
                  onClick={() => {
                    setLocalAutoFixApplied(true);
                    onAutoFixA11y?.();
                  }}
                >
                  <span className="zv-btn-icon"><ZapIcon /></span>
                  {t('studio.critique.autoFix', 'Auto-Fix A11y (0 tokens)')}
                </button>
              </div>
            </div>

            <div className="zv-canvas-critique-content">
              {/* Scorecard */}
              <div className="zv-canvas-critique-scorecard">
                <div className="zv-canvas-score-circle">
                  <span className="zv-canvas-score-val">{effectiveScore}</span>
                  <span className="zv-canvas-score-max">/ 100</span>
                </div>
                <div className="zv-canvas-score-details">
                  <h3>Compliance: {critique?.complianceLevel ?? 'AA'} (Verified)</h3>
                  <p>{critique?.summary || 'Contrast ratios, touch bounding boxes, and monotonic headings verified against WCAG 2.2 AA.'}</p>
                  {effectiveAutoFixApplied ? (
                    <span className="zv-badge zv-badge--success">
                      {t('studio.critique.autoFixSuccess', 'Auto-fix applied with zero LLM tokens')}
                    </span>
                  ) : null}
                </div>
              </div>

              {/* Quality Heuristics Checklist */}
              <section className="zv-canvas-critique-checklist">
                <h4>Heuristic Quality Checks</h4>
                <div className="zv-canvas-checklist-items">
                  <div className={`zv-canvas-check-row ${hasContrastIssue ? 'zv-canvas-check-row--fail' : 'zv-canvas-check-row--pass'}`}>
                    <span className="zv-canvas-status-icon">{hasContrastIssue ? <AlertIcon /> : <CheckIcon />}</span>
                    <div>
                      <strong>Text Contrast Ratio</strong>
                      <small>
                        {hasContrastIssue
                          ? 'Contrast issues detected below 4.5:1 ratio (AA standard).'
                          : 'All text elements exceed 4.5:1 against background (AA standard).'}
                      </small>
                    </div>
                  </div>
                  <div className={`zv-canvas-check-row ${hasTapTargetIssue ? 'zv-canvas-check-row--fail' : 'zv-canvas-check-row--pass'}`}>
                    <span className="zv-canvas-status-icon">{hasTapTargetIssue ? <AlertIcon /> : <CheckIcon />}</span>
                    <div>
                      <strong>Touch Target Dimensions</strong>
                      <small>
                        {hasTapTargetIssue
                          ? 'Interactive buttons or inputs below 44×44px detected.'
                          : 'Interactive buttons and inputs exceed 44×44px on mobile viewports.'}
                      </small>
                    </div>
                  </div>
                  <div className={`zv-canvas-check-row ${hasSemanticIssue ? 'zv-canvas-check-row--fail' : 'zv-canvas-check-row--pass'}`}>
                    <span className="zv-canvas-status-icon">{hasSemanticIssue ? <AlertIcon /> : <CheckIcon />}</span>
                    <div>
                      <strong>Heading Monotonicity</strong>
                      <small>
                        {hasSemanticIssue
                          ? 'Heading ranks or semantic structure require attention.'
                          : 'Heading ranks follow strict sequential hierarchy (H1 → H2 → H3).'}
                      </small>
                    </div>
                  </div>
                  <div className={`zv-canvas-check-row ${hasSecurityIssue ? 'zv-canvas-check-row--fail' : 'zv-canvas-check-row--pass'}`}>
                    <span className="zv-canvas-status-icon">{hasSecurityIssue ? <AlertIcon /> : <CheckIcon />}</span>
                    <div>
                      <strong>Dual Egress & CSP Guard</strong>
                      <small>
                        {hasSecurityIssue
                          ? 'Unapproved network egress attempt detected.'
                          : 'Unapproved external endpoints quarantined by CanvasEgressGuardService.'}
                      </small>
                    </div>
                  </div>
                </div>
              </section>

              {/* Detected Issues */}
              {(critique?.issues && critique.issues.length > 0) ? (
                <section className="zv-canvas-critique-issues">
                  <h4>Identified Issues ({critique.issues.length})</h4>
                  <ul className="zv-canvas-issues-list">
                    {critique.issues.map((issue) => (
                      <li key={issue.id} className={`zv-canvas-issue-item zv-canvas-issue-item--${issue.severity}`}>
                        <span className={`zv-badge zv-badge--${issue.severity === 'high' ? 'danger' : 'warning'}`}>
                          {issue.severity.toUpperCase()}
                        </span>
                        <span>{issue.label}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </div>
          </div>
        )}
      </div>

      {/* Unified Studio Bottom Dock (Variant Switcher when in 1-up mode) */}
      {effectiveArtboardLayout === '1-up' && resolvedVariants.length > 1 && (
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
      )}

      {/* Google Stitch & Beds Inspired Floating Tool Dock (Pointer, Frame, Hand Pan) */}
      {(currentTab === 'variants' || currentViewMode === 'variants-3up') && (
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
      )}

      {/* Floating Canvas Zoom Controls - anchored to canvas panel root bottom-right */}
      {(currentTab === 'variants' || currentViewMode === 'variants-3up') && (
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
      )}

      {/* Floating Inspector Drawer */}
      {effectiveInspectorDrawerOpen && currentTab !== 'variants' && currentViewMode !== 'variants-3up' && (
        <aside
          className="zv-canvas-drawer zv-canvas-drawer--inspector"
          role="complementary"
          aria-label="DOM Element Inspector Rail"
          data-testid="zv-drawer-inspector"
        >
          <header className="zv-drawer-header">
            <div className="zv-drawer-header-meta">
              <span className="zv-drawer-icon"><SlidersIcon /></span>
              <h3 className="zv-drawer-title">{t('studio.inspector.title', 'DOM Element Inspector Rail')}</h3>
            </div>
            <div className="zv-drawer-header-actions">
              <button
                type="button"
                className="zv-drawer-close-btn"
                onClick={toggleInspectorDrawer}
                aria-label={t('studio.drawers.close', 'Close Drawer')}
                data-testid="zv-drawer-inspector-close"
              >
                <CloseIcon />
              </button>
            </div>
          </header>

          <div className="zv-drawer-body">
            <div className="zv-canvas-inspector-content">
              {/* Live Studio Visual Styling Section */}
              <div className="zv-canvas-live-tweak-section" data-testid="zv-canvas-drawer-live-tweaks">
                <div className="zv-live-tweak-group">
                  <span className="zv-live-tweak-label">{t('studio.liveEditor.palette', 'Theme Palette & Accents')}</span>
                  <div className="zv-palette-swatches-row" role="radiogroup" aria-label="Color Palette Swatches">
                    {[
                      { name: 'Indigo Horizon', hex: '#6366f1' },
                      { name: 'Electric Sky', hex: '#38bdf8' },
                      { name: 'Emerald Clean', hex: '#10b981' },
                      { name: 'Amber Solar', hex: '#f59e0b' },
                      { name: 'Rose Luxe', hex: '#f43f5e' },
                      { name: 'Violet Iris', hex: '#a855f7' },
                    ].map((swatch) => (
                      <button
                        key={swatch.hex}
                        type="button"
                        className="zv-palette-swatch-dot"
                        style={{ backgroundColor: swatch.hex }}
                        title={swatch.name}
                        aria-label={swatch.name}
                        onClick={() => {
                          handleTweakToken('--zv-color-primary', swatch.hex);
                          handleTweakToken('color', swatch.hex);
                        }}
                      />
                    ))}
                  </div>
                </div>

                <div className="zv-live-tweak-group">
                  <span className="zv-live-tweak-label">{t('studio.liveEditor.typography', 'Typography Engine')}</span>
                  <div className="zv-typography-pills-row" role="radiogroup" aria-label="Typography Family">
                    {[
                      { name: 'Inter', font: 'Inter, system-ui, sans-serif' },
                      { name: 'Playfair', font: 'Playfair Display, serif' },
                      { name: 'JetBrains', font: 'JetBrains Mono, monospace' },
                      { name: 'Syne', font: 'Syne, sans-serif' },
                    ].map((fontItem) => (
                      <button
                        key={fontItem.name}
                        type="button"
                        className="zv-typography-pill"
                        title={fontItem.name}
                        aria-label={`Font ${fontItem.name}`}
                        onClick={() => {
                          handleTweakToken('--zv-font-sans', fontItem.font);
                          handleTweakToken('font-family', fontItem.font);
                        }}
                      >
                        {fontItem.name}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="zv-live-tweak-group">
                  <div className="zv-live-slider-row">
                    <span className="zv-live-tweak-label">{t('studio.liveEditor.fontSize', 'Font Size')}</span>
                    <input
                      type="range"
                      min="16"
                      max="56"
                      defaultValue="32"
                      className="zv-live-range-slider"
                      aria-label="Font Size Slider"
                      onChange={(e) => {
                        handleTweakToken('font-size', `${e.target.value}px`);
                      }}
                    />
                  </div>
                  <div className="zv-live-slider-row">
                    <span className="zv-live-tweak-label">{t('studio.liveEditor.radius', 'Border Radius')}</span>
                    <input
                      type="range"
                      min="0"
                      max="24"
                      defaultValue="8"
                      className="zv-live-range-slider"
                      aria-label="Border Radius Slider"
                      onChange={(e) => {
                        handleTweakToken('border-radius', `${e.target.value}px`);
                        handleTweakToken('--zv-radius-md', `${e.target.value}px`);
                      }}
                    />
                  </div>
                </div>
              </div>

              <div className="zv-canvas-inspector-card">
                <span className="zv-canvas-inspector-eyebrow">{t('studio.inspector.activeSelector', 'Active Target Selector')}</span>
                <code className="zv-canvas-inspector-selector">
                  {effectiveInspectedElement?.selector || 'main > header > h1.zv-hero-title'}
                </code>
                {effectiveInspectedElement?.stableId ? (
                  <div className="zv-canvas-inspector-anchor">
                    <span>{t('studio.inspector.stableAnchor', 'Stable Anchor:')}</span>
                    <code>{effectiveInspectedElement.stableId}</code>
                  </div>
                ) : null}
              </div>

              <div className="zv-canvas-inspector-geometry-grid">
                <div className="zv-canvas-geometry-box">
                  <span className="zv-canvas-geometry-label">{t('studio.inspector.boundingBox', 'Bounding Box')}</span>
                  <strong>
                    {effectiveInspectedElement?.dimensions
                      ? `${effectiveInspectedElement.dimensions.width}px × ${effectiveInspectedElement.dimensions.height}px`
                      : '640px × 56px'}
                  </strong>
                </div>
                <div className="zv-canvas-geometry-box">
                  <span className="zv-canvas-geometry-label">{t('studio.inspector.domTag', 'DOM Tag')}</span>
                  <code>{effectiveInspectedElement?.tag?.toUpperCase() || 'H1'}</code>
                </div>
              </div>

              <section className="zv-canvas-inspector-styles">
                <h4 className="zv-canvas-inspector-subtitle">{t('studio.inspector.activeProperties', 'Active CSS Custom Properties')}</h4>
                <div className="zv-canvas-rules-list">
                  {Object.entries(effectiveInspectedElement?.styles || {
                    'color': 'var(--zv-color-primary, #00e88f)',
                    'font-size': '2.25rem',
                    'font-weight': '700',
                    'line-height': '1.25',
                    'margin-bottom': '1rem',
                  }).map(([rule, val]) => (
                    <div key={rule} className="zv-canvas-rule-row">
                      <span className="zv-canvas-rule-name">{rule}:</span>
                      <input
                        type="text"
                        className="zv-canvas-rule-input zv-input zv-input--xs"
                        defaultValue={val}
                        onBlur={(e) => {
                          const newVal = e.target.value.trim();
                          if (newVal && newVal !== val) {
                            handleTweakToken(rule, newVal);
                          }
                        }}
                        aria-label={`Rule ${rule}`}
                      />
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </div>
        </aside>
      )}

      {/* Floating Critique & WCAG Review Drawer */}
      {effectiveCritiqueDrawerOpen && currentTab !== 'variants' && currentViewMode !== 'variants-3up' && (
        <aside
          className="zv-canvas-drawer zv-canvas-drawer--critique"
          role="complementary"
          aria-label="UI Critique & Quality Governance"
          data-testid="zv-drawer-critique"
        >
          <header className="zv-drawer-header">
            <div className="zv-drawer-header-meta">
              <span className="zv-drawer-icon"><CritiqueIcon /></span>
              <h3 className="zv-drawer-title">{t('studio.critique.title', 'UI Review & Quality Governance')}</h3>
            </div>
            <div className="zv-drawer-header-actions">
              <div
                className={`zv-verifier-pill zv-verifier-pill--${effectiveVerifierStatus}`}
                data-testid="zv-verifier-pill"
                title={`Studio Verifier: ${effectiveVerifierLabel}`}
                aria-label={`Studio Verifier: ${effectiveVerifierLabel}`}
              >
                <span className="zv-verifier-dot" aria-hidden="true" />
                <span className="zv-verifier-label">{effectiveVerifierLabel}</span>
              </div>
              <span className="zv-badge zv-badge--success zv-badge--sm">WCAG 2.2 AA</span>
              <button
                type="button"
                className="zv-drawer-close-btn"
                onClick={toggleCritiqueDrawer}
                aria-label={t('studio.drawers.close', 'Close Drawer')}
                data-testid="zv-drawer-critique-close"
              >
                <CloseIcon />
              </button>
            </div>
          </header>

          <div className="zv-drawer-body">
            <div className="zv-canvas-critique-content">
              {/* Scorecard */}
              <div className="zv-canvas-critique-scorecard">
                <div className="zv-canvas-score-circle">
                  <span className="zv-canvas-score-val">{effectiveScore}</span>
                  <span className="zv-canvas-score-max">/ 100</span>
                </div>
                <div className="zv-canvas-score-details">
                  <h3>Compliance: {critique?.complianceLevel ?? 'AA'} (Verified)</h3>
                  <p>{critique?.summary || 'Contrast ratios, touch bounding boxes, and monotonic headings verified against WCAG 2.2 AA.'}</p>
                  {effectiveAutoFixApplied ? (
                    <span className="zv-badge zv-badge--success">
                      {t('studio.critique.autoFixSuccess', 'Auto-fix applied with zero LLM tokens')}
                    </span>
                  ) : null}
                </div>
              </div>

              {/* Actions */}
              <div className="zv-drawer-actions">
                <button
                  type="button"
                  className="zv-btn zv-btn--xs zv-btn--primary zv-btn--full"
                  onClick={() => {
                    setLocalAutoFixApplied(true);
                    onAutoFixA11y?.();
                  }}
                  data-testid="zv-drawer-autofix-btn"
                >
                  <span className="zv-btn-icon"><ZapIcon /></span>
                  {t('studio.critique.autoFix', 'Auto-Fix A11y (0 tokens)')}
                </button>
              </div>

              {/* Quality Heuristics Checklist */}
              <section className="zv-canvas-critique-checklist">
                <h4>Heuristic Quality Checks</h4>
                <div className="zv-canvas-checklist-items">
                  <div className={`zv-canvas-check-row ${hasContrastIssue ? 'zv-canvas-check-row--fail' : 'zv-canvas-check-row--pass'}`}>
                    <span className="zv-canvas-status-icon">{hasContrastIssue ? <AlertIcon /> : <CheckIcon />}</span>
                    <div>
                      <strong>Text Contrast Ratio</strong>
                      <small>
                        {hasContrastIssue
                          ? 'Contrast issues detected below 4.5:1 ratio (AA standard).'
                          : 'All text elements exceed 4.5:1 against background (AA standard).'}
                      </small>
                    </div>
                  </div>
                  <div className={`zv-canvas-check-row ${hasTapTargetIssue ? 'zv-canvas-check-row--fail' : 'zv-canvas-check-row--pass'}`}>
                    <span className="zv-canvas-status-icon">{hasTapTargetIssue ? <AlertIcon /> : <CheckIcon />}</span>
                    <div>
                      <strong>Touch Target Dimensions</strong>
                      <small>
                        {hasTapTargetIssue
                          ? 'Interactive buttons or inputs below 44×44px detected.'
                          : 'Interactive buttons and inputs exceed 44×44px on mobile viewports.'}
                      </small>
                    </div>
                  </div>
                  <div className={`zv-canvas-check-row ${hasSemanticIssue ? 'zv-canvas-check-row--fail' : 'zv-canvas-check-row--pass'}`}>
                    <span className="zv-canvas-status-icon">{hasSemanticIssue ? <AlertIcon /> : <CheckIcon />}</span>
                    <div>
                      <strong>Heading Monotonicity</strong>
                      <small>
                        {hasSemanticIssue
                          ? 'Heading ranks or semantic structure require attention.'
                          : 'Heading ranks follow strict sequential hierarchy (H1 → H2 → H3).'}
                      </small>
                    </div>
                  </div>
                  <div className={`zv-canvas-check-row ${hasSecurityIssue ? 'zv-canvas-check-row--fail' : 'zv-canvas-check-row--pass'}`}>
                    <span className="zv-canvas-status-icon">{hasSecurityIssue ? <AlertIcon /> : <CheckIcon />}</span>
                    <div>
                      <strong>Dual Egress & CSP Guard</strong>
                      <small>
                        {hasSecurityIssue
                          ? 'Unapproved network egress attempt detected.'
                          : 'Unapproved external endpoints quarantined by CanvasEgressGuardService.'}
                      </small>
                    </div>
                  </div>
                </div>
              </section>

              {/* Detected Issues */}
              {(critique?.issues && critique.issues.length > 0) ? (
                <section className="zv-canvas-critique-issues">
                  <h4>Identified Issues ({critique.issues.length})</h4>
                  <ul className="zv-canvas-issues-list">
                    {critique.issues.map((issue) => (
                      <li key={issue.id} className={`zv-canvas-issue-item zv-canvas-issue-item--${issue.severity}`}>
                        <span className={`zv-badge zv-badge--${issue.severity === 'high' ? 'danger' : 'warning'}`}>
                          {issue.severity.toUpperCase()}
                        </span>
                        <span>{issue.label}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </div>
          </div>
        </aside>
      )}
    </section>
  );
}

export default ZavorthControlCanvasPanel;
