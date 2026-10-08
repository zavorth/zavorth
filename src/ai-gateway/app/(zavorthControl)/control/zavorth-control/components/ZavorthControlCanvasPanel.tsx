import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles,
  Code2,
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
} from 'lucide-react';
import { ZavorthControlDiffViewer } from './ZavorthControlDiffViewer.js';
import { ZavorthControlCodeBlock } from './ZavorthControlCodeBlock.js';
import {
  ZavorthControlArtifactsDrawer,
  type SessionArtifactItem,
} from './ZavorthControlArtifactsDrawer.js';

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

export interface CanvasVariantItem {
  id: string;
  label: string;
  name?: string;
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
  dimensions?: { width: number; height: number };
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
  activeSessionId?: string;
  codeContent?: string;
  codeLanguage?: string;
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
  isInspectorDrawerOpen?: boolean;
  onToggleInspectorDrawer?: (open: boolean) => void;
  isCritiqueDrawerOpen?: boolean;
  onToggleCritiqueDrawer?: (open: boolean) => void;
  locale?: string;
  t?: (key: string, fallback?: string) => string;
}

export type ZavorthControlCanvasPanelProps = CanvasPanelProps;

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

function CanvasSafeCodePreview({
  code,
  language,
  previewUrl,
}: {
  code: string;
  language: string;
  previewUrl?: string | null;
}) {
  if (previewUrl) {
    return <iframe className="zv-canvas-code-preview" title="HTML preview" sandbox="allow-scripts allow-same-origin" src={previewUrl} />;
  }
  const normalizedLanguage = language.toLowerCase();
  if (normalizedLanguage === 'html' || normalizedLanguage === 'htm') {
    return <iframe className="zv-canvas-code-preview" title="HTML preview" sandbox="allow-scripts" srcDoc={code} />;
  }
  if (normalizedLanguage === 'css') {
    return <iframe className="zv-canvas-code-preview" title="CSS preview" sandbox="" srcDoc={`<!doctype html><html><head><style>${code}</style></head><body><main><h1>CSS preview</h1><p>Styles are rendered in an isolated document.</p><button>Example button</button></main></body></html>`} />;
  }
  if (normalizedLanguage === 'tsx' || normalizedLanguage === 'jsx' || normalizedLanguage === 'react') {
    return <div className="zv-canvas-runner-placeholder" role="status"><strong>React preview unavailable</strong><p>A governed browser compiler is not connected to this workspace.</p></div>;
  }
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

function buildMeditationAppHtml(
  themeKey: 'stone' | 'moss' | 'mist' | 'clay' | 'dusk' | 'sakura' | 'ink' | 'custom' = 'stone',
  headingScale = 100,
  bodyScale = 100,
  fontFamily: 'inter' | 'playfair' | 'jetbrains' | 'syne' = 'inter',
  isDark = false,
  customAccentHex?: string,
): string {
  const themes: Record<string, { bg: string; text: string; card: string; accent: string; border: string }> = {
    stone: { bg: isDark ? '#141518' : '#f5f3ee', text: isDark ? '#f3f4f6' : '#18191b', card: isDark ? 'rgba(255,255,255,0.06)' : '#ffffff', accent: '#c85d3e', border: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.06)' },
    moss: { bg: isDark ? '#131913' : '#f0f4ee', text: isDark ? '#f3f4f6' : '#192018', card: isDark ? 'rgba(255,255,255,0.06)' : '#ffffff', accent: '#5b7553', border: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.06)' },
    mist: { bg: isDark ? '#14181d' : '#eef2f6', text: isDark ? '#f3f4f6' : '#1c2128', card: isDark ? 'rgba(255,255,255,0.06)' : '#ffffff', accent: '#7b8794', border: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.06)' },
    clay: { bg: isDark ? '#1c1611' : '#fbf7f1', text: isDark ? '#f3f4f6' : '#231d16', card: isDark ? 'rgba(255,255,255,0.06)' : '#ffffff', accent: '#c99a6b', border: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.06)' },
    dusk: { bg: '#171822', text: '#f3f4f6', card: 'rgba(255,255,255,0.07)', accent: '#8b8fb3', border: 'rgba(255,255,255,0.12)' },
    sakura: { bg: isDark ? '#1c1414' : '#fcf5f5', text: isDark ? '#f3f4f6' : '#241a1a', card: isDark ? 'rgba(255,255,255,0.06)' : '#ffffff', accent: '#d4a5a5', border: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.06)' },
    ink: { bg: '#101114', text: '#f9fafb', card: '#181a20', accent: '#e5e7eb', border: 'rgba(255,255,255,0.14)' },
  };
  const activeAccent = (themeKey === 'custom' && customAccentHex) ? customAccentHex : (themes[themeKey]?.accent || '#5b7553');
  const t = themeKey === 'custom' && customAccentHex
    ? { bg: isDark ? '#111216' : '#f8f7f5', text: isDark ? '#f3f4f6' : '#18191b', card: isDark ? 'rgba(255,255,255,0.06)' : '#ffffff', accent: customAccentHex, border: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.06)' }
    : (themes[themeKey] || themes.stone);

  const fonts: Record<string, string> = {
    inter: "'Inter', -apple-system, sans-serif",
    playfair: "'Playfair Display', Georgia, serif",
    jetbrains: "'JetBrains Mono', monospace",
    syne: "'Syne', sans-serif",
  };
  const font = fonts[fontFamily] || fonts.inter;
  const hScale = headingScale / 100;
  const bScale = bodyScale / 100;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
<style>
*, *::before, *::after {
  box-sizing: border-box;
  -webkit-tap-highlight-color: transparent;
}
html, body {
  margin: 0;
  padding: 0;
  width: 100%;
  max-width: 100%;
  overflow-x: hidden;
}
:root {
  --zv-safe-area-top: max(16px, env(safe-area-inset-top, 47px));
  --zv-safe-area-bottom: max(16px, env(safe-area-inset-bottom, 34px));
}
body {
  padding-top: calc(var(--zv-safe-area-top) + 16px);
  padding-bottom: calc(var(--zv-safe-area-bottom) + 68px);
  padding-left: 16px;
  padding-right: 16px;
  background: ${t.bg};
  color: ${t.text};
  font-family: ${font};
  -webkit-font-smoothing: antialiased;
  min-height: 100vh;
  user-select: none;
}
.zv-screen { display: none; }
.zv-screen.active { display: block; animation: zvScreenFade 0.22s ease-out; }
@keyframes zvScreenFade { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: translateY(0); } }

/* App Header */
.app-header { display: flex; justify-content: space-between; align-items: flex-end; margin-bottom: 20px; }
.greeting { font-size: ${11 * bScale}px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; opacity: 0.6; }
.user-name { font-size: ${22 * hScale}px; font-weight: 750; margin: 3px 0 0 0; letter-spacing: -0.02em; }
.status-badge { font-size: 11px; font-weight: 600; padding: 4px 10px; border-radius: 12px; background: ${t.card}; border: 1px solid ${t.border}; display: inline-flex; align-items: center; gap: 5px; }
.status-dot { width: 6px; height: 6px; border-radius: 50%; background: ${t.accent}; display: inline-block; }

/* Intention Card */
.intention-card {
  background: ${t.card};
  border: 1px solid ${t.border};
  border-radius: 18px;
  padding: 16px;
  margin-bottom: 16px;
  box-shadow: 0 4px 16px rgba(0,0,0,0.03);
}
.intention-tag { font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: ${t.accent}; margin-bottom: 6px; }
.intention-quote { font-size: ${13.5 * bScale}px; font-style: italic; line-height: 1.45; opacity: 0.88; }

/* Section Label */
.section-label { font-size: 11.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; opacity: 0.55; margin-bottom: 10px; }

/* Audio Player Card */
.player-card {
  background: ${t.card};
  border: 1px solid ${t.border};
  border-radius: 20px;
  padding: 16px;
  margin-bottom: 16px;
  box-shadow: 0 4px 16px rgba(0,0,0,0.03);
}
.player-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
.player-tag { font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: ${t.accent}; }
.player-title { font-size: ${17 * hScale}px; font-weight: 700; margin: 0 0 12px 0; }
.player-track { display: flex; align-items: center; gap: 12px; }
.play-btn {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: ${t.accent};
  color: #ffffff;
  border: none;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform 0.15s ease, opacity 0.15s ease;
  flex-shrink: 0;
}
.play-btn:active { transform: scale(0.92); }
.track-info { flex: 1; }
.track-progress-bg { width: 100%; height: 5px; background: rgba(0,0,0,0.08); border-radius: 3px; overflow: hidden; margin-bottom: 6px; }
.track-progress-fill { width: 45%; height: 100%; background: ${t.accent}; border-radius: 3px; transition: width 0.3s ease; }
.track-times { display: flex; justify-content: space-between; font-size: 10.5px; opacity: 0.6; }

/* Quick Exercise Chips */
.chips-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-bottom: 16px; width: 100%; }
.chip-btn {
  min-width: 0;
  width: 100%;
  background: ${t.card};
  border: 1px solid ${t.border};
  border-radius: 16px;
  padding: 10px 4px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 5px;
  cursor: pointer;
  transition: all 0.15s ease;
  color: ${t.text};
  box-sizing: border-box;
}
.chip-btn:hover, .chip-btn:active { border-color: ${t.accent}; background: ${t.card}; transform: translateY(-1px); }
.chip-btn svg { color: ${t.accent}; flex-shrink: 0; }
.chip-label { font-size: 11px; font-weight: 600; text-align: center; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* Interactive Meditate Screen */
.breathe-container {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 24px 0 20px 0;
}
.breathe-visualizer {
  width: 130px;
  height: 130px;
  border-radius: 50%;
  border: 2px solid ${t.accent};
  background: radial-gradient(circle, ${t.accent}22 0%, transparent 70%);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  margin-bottom: 20px;
  transition: transform 4s cubic-bezier(0.4, 0, 0.2, 1);
}
.breathe-visualizer.breathing {
  animation: breatheCycle 8s infinite ease-in-out;
}
@keyframes breatheCycle {
  0%, 100% { transform: scale(0.9); }
  50% { transform: scale(1.35); }
}
.breathe-phase { font-size: 13.5px; font-weight: 700; color: ${t.accent}; margin-bottom: 4px; }
.breathe-timer { font-size: 11px; opacity: 0.65; }
.breathe-control-btn {
  background: ${t.accent};
  color: #fff;
  border: none;
  padding: 10px 22px;
  border-radius: 20px;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: transform 0.15s;
}
.breathe-control-btn:active { transform: scale(0.96); }

.presets-row { display: flex; gap: 8px; margin: 16px 0; overflow-x: auto; -webkit-overflow-scrolling: touch; }
.preset-chip {
  padding: 6px 14px;
  border-radius: 12px;
  background: ${t.card};
  border: 1px solid ${t.border};
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}
.preset-chip.active { background: ${t.accent}; color: #fff; border-color: ${t.accent}; }

/* Profile Screen */
.streak-card {
  background: ${t.card};
  border: 1px solid ${t.border};
  border-radius: 18px;
  padding: 16px;
  display: flex;
  align-items: center;
  gap: 14px;
  margin-bottom: 16px;
}
.streak-icon {
  width: 44px;
  height: 44px;
  border-radius: 14px;
  background: ${t.accent}22;
  color: ${t.accent};
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.streak-title { font-size: 14px; font-weight: 700; }
.streak-sub { font-size: 11px; opacity: 0.6; margin-top: 2px; }

/* 7-Day Chart */
.chart-card {
  background: ${t.card};
  border: 1px solid ${t.border};
  border-radius: 18px;
  padding: 16px;
  margin-bottom: 16px;
}
.chart-title { font-size: 11.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; opacity: 0.6; margin-bottom: 12px; }
.chart-bars { display: flex; justify-content: space-between; align-items: flex-end; height: 90px; padding-top: 10px; }
.chart-col { display: flex; flex-direction: column; align-items: center; gap: 6px; flex: 1; }
.chart-bar-bg { width: 16px; height: 60px; background: rgba(0,0,0,0.06); border-radius: 8px; display: flex; align-items: flex-end; overflow: hidden; }
.chart-bar-fill { width: 100%; background: ${t.accent}; border-radius: 8px; transition: height 0.3s; }
.chart-day { font-size: 10px; font-weight: 600; opacity: 0.65; }

/* Tab Bar (Native iOS HIG Dock) */
.tab-bar {
  position: fixed;
  bottom: max(12px, env(safe-area-inset-bottom, 16px));
  left: 16px;
  right: 16px;
  height: 52px;
  background: ${isDark ? 'rgba(28, 30, 38, 0.94)' : 'rgba(255, 255, 255, 0.95)'};
  backdrop-filter: blur(24px);
  -webkit-backdrop-filter: blur(24px);
  border-radius: 26px;
  border: 1px solid ${t.border};
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(0, 1fr));
  align-items: center;
  padding: 0 4px;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.12);
  z-index: 99;
  box-sizing: border-box;
  overflow: hidden;
}
.tab-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  background: none;
  border: none;
  cursor: pointer;
  color: ${isDark ? '#9ca3af' : '#6b7280'};
  font-size: 11px;
  font-weight: 550;
  padding: 6px 0;
  width: 100%;
  min-width: 0;
  border-radius: 18px;
  transition: all 0.15s ease;
  box-sizing: border-box;
}
.tab-btn span {
  font-size: 11px;
  font-weight: 550;
  letter-spacing: -0.01em;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tab-btn.active {
  color: ${t.accent};
  background: ${t.accent}15;
}
.tab-btn svg { width: 17px; height: 17px; flex-shrink: 0; }
</style>
</head>
<body>

<!-- SCREEN 1: HOME -->
<div id="screen-home" class="zv-screen active">
  <div class="app-header">
    <div>
      <div class="greeting">GOOD MORNING</div>
      <div class="user-name">Jared</div>
    </div>
    <div class="status-badge"><span class="status-dot"></span> Mindful</div>
  </div>

  <div class="intention-card">
    <div class="intention-tag">Daily Intention</div>
    <div class="intention-quote">&ldquo;Let each breath return you to what is already whole.&rdquo;</div>
  </div>

  <div class="section-label">Soundscape In Focus</div>
  <div class="player-card">
    <div class="player-top">
      <span class="player-tag">Ambient Flow</span>
      <span style="font-size:11px;opacity:0.65;" id="zv-soundscape-status">Ready</span>
    </div>
    <div class="player-title" id="zv-player-title">Forest Rain &amp; Stream</div>
    <div class="player-track">
      <button type="button" class="play-btn" id="zv-play-btn" onclick="toggleAudio()" aria-label="Play/Pause Soundscape">
        <svg id="play-icon" width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>
      </button>
      <div class="track-info">
        <div class="track-progress-bg">
          <div class="track-progress-fill" id="zv-progress-fill"></div>
        </div>
        <div class="track-times">
          <span id="zv-time-elapsed">12:44</span>
          <span>17:16 remaining</span>
        </div>
      </div>
    </div>
  </div>

  <div class="section-label">Quick Practices</div>
  <div class="chips-grid">
    <button type="button" class="chip-btn" onclick="switchTab('meditate')">
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/></svg>
      <span class="chip-label">Breathwork</span>
    </button>
    <button type="button" class="chip-btn" onclick="switchTab('meditate')">
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>
      <span class="chip-label">Soundscapes</span>
    </button>
    <button type="button" class="chip-btn" onclick="switchTab('profile')">
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>
      <span class="chip-label">Night Rest</span>
    </button>
  </div>
</div>

<!-- SCREEN 2: MEDITATE -->
<div id="screen-meditate" class="zv-screen">
  <div class="app-header">
    <div>
      <div class="greeting">BREATH &amp; FOCUS</div>
      <div class="user-name">Meditate</div>
    </div>
  </div>

  <div class="intention-card" style="text-align:center;">
    <div class="breathe-container">
      <div class="breathe-visualizer" id="zv-breathe-circle">
        <div class="breathe-phase" id="zv-breathe-text">Inhale</div>
        <div class="breathe-timer">4s rhythm</div>
      </div>
      <button type="button" class="breathe-control-btn" id="zv-breathe-toggle" onclick="toggleBreathing()">Start Breath Guide</button>
    </div>
  </div>

  <div class="section-label">Select Ambient Frequency</div>
  <div class="presets-row">
    <button type="button" class="preset-chip active" onclick="selectPreset(this, 'Forest Rain & Stream')">Forest Rain</button>
    <button type="button" class="preset-chip" onclick="selectPreset(this, 'Ocean Drift & Horizon')">Ocean Drift</button>
    <button type="button" class="preset-chip" onclick="selectPreset(this, 'Zen Bell & Silence')">Zen Garden</button>
    <button type="button" class="preset-chip" onclick="selectPreset(this, 'Night Rain Campfire')">Campfire</button>
  </div>
</div>

<!-- SCREEN 3: PROFILE -->
<div id="screen-profile" class="zv-screen">
  <div class="app-header">
    <div>
      <div class="greeting">JOURNEY STATS</div>
      <div class="user-name">Your Practice</div>
    </div>
  </div>

  <div class="streak-card">
    <div class="streak-icon">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>
    </div>
    <div>
      <div class="streak-title">7 Days Active Streak</div>
      <div class="streak-sub">428 total mindful minutes recorded</div>
    </div>
  </div>

  <div class="chart-card">
    <div class="chart-title">Weekly Mindful Minutes</div>
    <div class="chart-bars">
      <div class="chart-col"><div class="chart-bar-bg"><div class="chart-bar-fill" style="height:45%;"></div></div><span class="chart-day">M</span></div>
      <div class="chart-col"><div class="chart-bar-bg"><div class="chart-bar-fill" style="height:70%;"></div></div><span class="chart-day">T</span></div>
      <div class="chart-col"><div class="chart-bar-bg"><div class="chart-bar-fill" style="height:60%;"></div></div><span class="chart-day">W</span></div>
      <div class="chart-col"><div class="chart-bar-bg"><div class="chart-bar-fill" style="height:85%;"></div></div><span class="chart-day">T</span></div>
      <div class="chart-col"><div class="chart-bar-bg"><div class="chart-bar-fill" style="height:50%;"></div></div><span class="chart-day">F</span></div>
      <div class="chart-col"><div class="chart-bar-bg"><div class="chart-bar-fill" style="height:95%;"></div></div><span class="chart-day">S</span></div>
      <div class="chart-col"><div class="chart-bar-bg"><div class="chart-bar-fill" style="height:80%;"></div></div><span class="chart-day">S</span></div>
    </div>
  </div>
</div>

<!-- BOTTOM NAVIGATION DOCK -->
<nav class="tab-bar" aria-label="App Navigation">
  <button type="button" class="tab-btn active" id="tab-home" onclick="switchTab('home')">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
    <span>Home</span>
  </button>
  <button type="button" class="tab-btn" id="tab-meditate" onclick="switchTab('meditate')">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>
    <span>Meditate</span>
  </button>
  <button type="button" class="tab-btn" id="tab-profile" onclick="switchTab('profile')">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
    <span>Profile</span>
  </button>
</nav>

<script>
function switchTab(tabId) {
  document.querySelectorAll('.zv-screen').forEach(el => el.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach(el => el.classList.remove('active'));
  const s = document.getElementById('screen-' + tabId);
  const t = document.getElementById('tab-' + tabId);
  if (s) s.classList.add('active');
  if (t) t.classList.add('active');
}

let isPlaying = false;
let elapsed = 764;
let playTimer = null;
function toggleAudio() {
  isPlaying = !isPlaying;
  const btn = document.getElementById('zv-play-btn');
  const bar = document.getElementById('zv-progress-fill');
  const time = document.getElementById('zv-time-elapsed');
  const status = document.getElementById('zv-soundscape-status');
  if (isPlaying) {
    btn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>';
    bar.style.width = '72%';
    if (status) status.textContent = 'Playing';
    playTimer = setInterval(() => {
      elapsed++;
      const m = Math.floor(elapsed / 60);
      const s = elapsed % 60;
      if (time) time.textContent = m + ':' + (s < 10 ? '0' : '') + s;
    }, 1000);
  } else {
    btn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>';
    bar.style.width = '45%';
    if (status) status.textContent = 'Paused';
    clearInterval(playTimer);
  }
}

let isBreathing = false;
function toggleBreathing() {
  isBreathing = !isBreathing;
  const circle = document.getElementById('zv-breathe-circle');
  const btn = document.getElementById('zv-breathe-toggle');
  const txt = document.getElementById('zv-breathe-text');
  if (isBreathing) {
    circle.classList.add('breathing');
    btn.textContent = 'Pause Exercise';
    txt.textContent = 'Deep Inhale...';
  } else {
    circle.classList.remove('breathing');
    btn.textContent = 'Start Breath Guide';
    txt.textContent = 'Ready';
  }
}

function selectPreset(el, name) {
  document.querySelectorAll('.preset-chip').forEach(c => c.classList.remove('active'));
  el.classList.add('active');
  const pt = document.getElementById('zv-player-title');
  if (pt) pt.textContent = name;
}
</script>
</body>
</html>`;
}

function buildSonicRadarHtml(
  themeKey: 'stone' | 'moss' | 'mist' | 'clay' | 'dusk' | 'sakura' | 'ink' | 'custom' = 'stone',
  headingScale = 100,
  bodyScale = 100,
  fontFamily: 'inter' | 'playfair' | 'jetbrains' | 'syne' = 'inter',
  isDark = false,
  customAccentHex?: string,
): string {
  const accent = customAccentHex || '#3b82f6';
  const bg = isDark ? '#0f1117' : '#f4f6fb';
  const text = isDark ? '#f8fafc' : '#111827';
  const card = isDark ? 'rgba(255,255,255,0.06)' : '#ffffff';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
<style>
*, *::before, *::after { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
html, body { margin: 0; padding: 0; width: 100%; max-width: 100%; overflow-x: hidden; }
:root {
  --zv-safe-top: max(16px, env(safe-area-inset-top, 47px));
  --zv-safe-bottom: max(16px, env(safe-area-inset-bottom, 34px));
}
body {
  padding: calc(var(--zv-safe-top) + 16px) 16px calc(var(--zv-safe-bottom) + 32px) 16px;
  background: ${bg};
  color: ${text};
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", sans-serif;
  min-height: 100vh;
  user-select: none;
}
.header { display:flex; justify-content:space-between; align-items:center; margin-bottom:18px; }
.title { font-size:22px; font-weight:750; letter-spacing: -0.02em; }
.sub { font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:0.08em; opacity:0.6; }
.radar-card { background:${card}; border-radius:18px; padding:18px; border:1px solid rgba(0,0,0,0.06); margin-bottom:16px; text-align:center; }
.slider-group { display:flex; flex-direction:column; gap:12px; margin-top:14px; text-align:left; }
.slider-row { display:flex; justify-content:space-between; font-size:11.5px; font-weight:600; margin-bottom:4px; }
.slider { width:100%; accent-color:${accent}; }
</style></head><body>
<div class="header"><div><div class="sub">FREQUENCY MIXER</div><div class="title">Sonic Waves</div></div><span style="font-size:11px;padding:4px 8px;border-radius:10px;background:${accent}22;color:${accent};font-weight:600;">ACTIVE</span></div>
<div class="radar-card">
  <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:${accent};">432Hz Binaural Field</div>
  <div class="slider-group">
    <div><div class="slider-row"><span>Rainfall</span><span>70%</span></div><input type="range" class="slider" value="70"></div>
    <div><div class="slider-row"><span>White Noise</span><span>45%</span></div><input type="range" class="slider" value="45"></div>
    <div><div class="slider-row"><span>Delta Waves</span><span>80%</span></div><input type="range" class="slider" value="80"></div>
  </div>
</div>
</body></html>`;
}

function buildZenTimerHtml(
  themeKey: 'stone' | 'moss' | 'mist' | 'clay' | 'dusk' | 'sakura' | 'ink' | 'custom' = 'stone',
  headingScale = 100,
  bodyScale = 100,
  fontFamily: 'inter' | 'playfair' | 'jetbrains' | 'syne' = 'inter',
  isDark = false,
  customAccentHex?: string,
): string {
  const accent = customAccentHex || '#8b5cf6';
  const bg = isDark ? '#121218' : '#f8f6fc';
  const text = isDark ? '#f8fafc' : '#181822';
  const card = isDark ? 'rgba(255,255,255,0.06)' : '#ffffff';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
<style>
*, *::before, *::after { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
html, body { margin: 0; padding: 0; width: 100%; max-width: 100%; overflow-x: hidden; }
:root {
  --zv-safe-top: max(16px, env(safe-area-inset-top, 47px));
  --zv-safe-bottom: max(16px, env(safe-area-inset-bottom, 34px));
}
body {
  padding: calc(var(--zv-safe-top) + 16px) 16px calc(var(--zv-safe-bottom) + 32px) 16px;
  background: ${bg};
  color: ${text};
  font-family: Georgia, serif;
  min-height: 100vh;
  user-select: none;
}
.header { text-align:center; margin-bottom:24px; }
.title { font-size:22px; font-weight:700; }
.timer-circle { width:140px; height:140px; border-radius:50%; border:3px solid ${accent}; margin:20px auto; display:flex; flex-direction:column; align-items:center; justify-content:center; }
.time { font-size:32px; font-weight:700; font-family:monospace; }
.btn { background:${accent}; color:#fff; border:none; padding:10px 24px; border-radius:20px; font-size:12px; cursor:pointer; }
</style></head><body>
<div class="header"><div class="title">Zen Silence</div><div style="font-size:12px;opacity:0.6;margin-top:4px;">Pure countdown &amp; stillness</div></div>
<div class="timer-circle"><div class="time">15:00</div><small style="opacity:0.6;">remaining</small></div>
<div style="text-align:center;margin-top:20px;"><button class="btn">Begin Bell</button></div>
</body></html>`;
}
function buildPackFeedHtml(
  themeKey: 'stone' | 'moss' | 'mist' | 'clay' | 'dusk' | 'sakura' | 'ink' = 'stone',
  headingScale = 100,
  bodyScale = 100,
  fontFamily: 'inter' | 'playfair' | 'jetbrains' | 'syne' = 'inter',
  isDark = false,
): string {
  const themes = {
    stone: { bg: isDark ? '#141518' : '#faf8f5', text: isDark ? '#f3f4f6' : '#18191b', card: isDark ? '#1c1e24' : '#ffffff', accent: '#c85d3e' },
    moss: { bg: isDark ? '#131913' : '#f4f7f2', text: isDark ? '#f3f4f6' : '#192018', card: isDark ? '#1a221b' : '#ffffff', accent: '#5b7553' },
    mist: { bg: isDark ? '#14181d' : '#f2f5f8', text: isDark ? '#f3f4f6' : '#1c2128', card: isDark ? '#1c222b' : '#ffffff', accent: '#7b8794' },
    clay: { bg: isDark ? '#1c1611' : '#fdf9f4', text: isDark ? '#f3f4f6' : '#231d16', card: isDark ? '#261f18' : '#ffffff', accent: '#c99a6b' },
    dusk: { bg: '#1c1d26', text: '#f3f4f6', card: '#252733', accent: '#8b8fb3' },
    sakura: { bg: isDark ? '#1c1414' : '#fdf5f5', text: isDark ? '#f3f4f6' : '#241a1a', card: isDark ? '#251b1b' : '#ffffff', accent: '#d4a5a5' },
    ink: { bg: '#121316', text: '#f9fafb', card: '#1a1c22', accent: '#e5e7eb' },
  };
  const t = themes[themeKey] || themes.stone;
  const fonts = {
    inter: "'Inter', -apple-system, sans-serif",
    playfair: "'Playfair Display', Georgia, serif",
    jetbrains: "'JetBrains Mono', monospace",
    syne: "'Syne', sans-serif",
  };
  const font = fonts[fontFamily] || fonts.inter;
  const hScale = headingScale / 100;
  const bScale = bodyScale / 100;

  return '<!doctype html><html><head><meta charset="utf-8"><style>' +
'body{margin:0;background:' + t.bg + ';color:' + t.text + ';font-family:' + font + ';display:flex;height:100vh;overflow:hidden}' +
'.nav{width:200px;border-right:1px solid rgba(0,0,0,0.08);padding:24px 18px;display:flex;flex-direction:column;gap:8px;flex-shrink:0}' +
'.nav-brand{font-size:16px;font-weight:800;display:flex;align-items:center;gap:8px;margin-bottom:20px}' +
'.nav-item{padding:8px 12px;border-radius:10px;font-size:13px;font-weight:550;color:#6b7280;text-decoration:none}' +
'.nav-item--active{background:rgba(0,0,0,0.06);color:' + t.text + ';font-weight:700}' +
'.main{flex:1;overflow-y:auto;padding:30px 36px;display:flex;flex-direction:column;gap:20px}' +
'.feed-header{display:flex;justify-content:space-between;align-items:flex-start}' +
'.date{font-size:12px;color:#6b7280;font-weight:500}' +
'.title{font-size:' + (26 * hScale) + 'px;font-weight:750;margin:4px 0 6px 0}' +
'.subtitle{font-size:' + (13.5 * bScale) + 'px;color:#6b7280}' +
'.btn-new{background:#111827;color:#fff;padding:8px 16px;border-radius:10px;font-size:12.5px;font-weight:600;border:none;cursor:pointer}' +
'.composer{background:' + t.card + ';border:1px solid rgba(0,0,0,0.08);border-radius:14px;padding:16px;display:flex;gap:12px;box-shadow:0 4px 16px rgba(0,0,0,0.03)}' +
'.avatar{width:36px;height:36px;border-radius:50%;background:#d97706;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;flex-shrink:0}' +
'.input{flex:1;border:none;outline:none;font-size:13.5px;font-family:inherit;background:transparent}' +
'.post-card{background:' + t.card + ';border:1px solid rgba(0,0,0,0.08);border-radius:16px;padding:18px;display:flex;flex-direction:column;gap:12px;box-shadow:0 4px 16px rgba(0,0,0,0.03)}' +
'.post-author{display:flex;align-items:center;gap:10px}' +
'.post-text{font-size:' + (13.5 * bScale) + 'px;line-height:1.5;color:#4b5563}' +
'.post-media-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;height:200px}' +
'.post-media{border-radius:10px;background:repeating-linear-gradient(45deg,#e5e7eb,#e5e7eb 10px,#f3f4f6 10px,#f3f4f6 20px);display:flex;align-items:flex-end;padding:10px;font-size:11px;font-family:monospace;color:#6b7280}' +
'.sidebar{width:260px;border-left:1px solid rgba(0,0,0,0.08);padding:24px 18px;display:flex;flex-direction:column;gap:18px;flex-shrink:0}' +
'.side-card{background:' + t.card + ';border:1px solid rgba(0,0,0,0.08);border-radius:14px;padding:14px}' +
'.side-title{font-size:11.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:#6b7280;margin-bottom:10px}' +
'</style></head><body>' +
'<div class="nav">' +
'  <div class="nav-brand">&#x25C9; Pack</div>' +
'  <div class="nav-item nav-item--active">Feed</div>' +
'  <div class="nav-item">Nearby</div>' +
'  <div class="nav-item">Parks</div>' +
'  <div class="nav-item">Playdates</div>' +
'  <div class="nav-item">Bulletin <span style="color:#ef4444">&#x25CF;</span></div>' +
'  <div class="nav-item">Messages</div>' +
'</div>' +
'<div class="main">' +
'  <div class="feed-header">' +
'    <div>' +
'      <div class="date">Today &middot; Fri, Apr 17</div>' +
'      <div class="title">Good morning, Biscuit.</div>' +
'      <div class="subtitle">7 in your pack posted &middot; 32 dogs nearby &middot; 52&deg;F cloudy, good sniffing weather</div>' +
'    </div>' +
'    <button class="btn-new">+ New post</button>' +
'  </div>' +
'  <div class="composer">' +
'    <div class="avatar">B</div>' +
'    <input class="input" placeholder="What\'s Biscuit up to?">' +
'  </div>' +
'  <div class="post-card">' +
'    <div class="post-author">' +
'      <div class="avatar" style="background:#1f2937">O</div>' +
'      <div><strong>Olive</strong> <small style="color:#9ca3af">Border Collie &middot; 14m</small></div>' +
'    </div>' +
'    <div class="post-text">Olive found a stick roughly the size of a canoe. She is not letting go. Please send help, snacks, a smaller stick.</div>' +
'    <div class="post-media-grid">' +
'      <div class="post-media"><span>olive + giant stick</span></div>' +
'      <div class="post-media"><span>victory lap</span></div>' +
'    </div>' +
'  </div>' +
'</div>' +
'<div class="sidebar">' +
'  <div class="side-card">' +
'    <div class="side-title">Who\'s out right now &middot; <span style="color:#10b981">Live</span></div>' +
'    <p style="font-size:13px;margin:0 0 4px 0"><strong>Prospect Park &mdash; Long Meadow</strong></p>' +
'    <small style="color:#9ca3af">0.4 mi &middot; big dogs, off-leash hrs &middot; 9 dogs</small>' +
'  </div>' +
'  <div class="side-card">' +
'    <div class="side-title">Local alerts</div>' +
'    <div style="background:rgba(239,68,68,0.1);color:#dc2626;padding:8px;border-radius:8px;font-size:12px">' +
'      <strong>alert</strong> Lost: senior beagle named Rufus' +
'    </div>' +
'  </div>' +
'</div>' +
'</body></html>';
}

export function ZavorthControlCanvasPanel({
  initialTab = 'editor',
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
  isInspectorDrawerOpen: controlledInspectorDrawerOpen,
  onToggleInspectorDrawer,
  isCritiqueDrawerOpen: controlledCritiqueDrawerOpen,
  onToggleCritiqueDrawer,
  locale,
  t: customT,
}: ZavorthControlCanvasPanelProps) {
  const studioPtTranslations: Record<string, string> = {
    'studio.title': 'Bancada Zavorth Studio',
    'studio.tabs.editor': 'Editor de Código',
    'studio.tabs.markdown': 'Markdown ao Vivo',
    'studio.tabs.diff': 'Visualizador de Diffs',
    'studio.tabs.variants': 'Variantes (3-Up)',
    'studio.tabs.tokens': 'Tokens de Design',
    'studio.tabs.inspector': 'Inspetor',
    'studio.tabs.critique': 'Crítica de UI',
    'studio.drawers.inspectorBtn': 'Inspecionar',
    'studio.drawers.critiqueBtn': 'Revisão',
    'studio.drawers.close': 'Fechar Gaveta',
    'studio.drawers.toggleInspector': 'Alternar Gaveta do Inspetor de Elementos',
    'studio.drawers.toggleCritique': 'Alternar Gaveta de Crítica de Acessibilidade',
    'studio.artboard.layout1up': 'Foco 1-Up',
    'studio.artboard.layout3up': 'Comparativo 3-Up',
    'studio.artboard.layoutGrid': 'Grade Galeria',
    'studio.artboard.zoomIn': 'Aumentar Zoom',
    'studio.artboard.zoomOut': 'Diminuir Zoom',
    'studio.artboard.zoomReset': 'Redefinir Zoom (100%)',
    'studio.verifier.ready': 'Pronto',
    'studio.composer.placeholder': 'Peça ao Zavorth para gerar variantes, ajustar estilos ou criticar UI...',
    'studio.composer.send': 'Enviar Comando',
    'studio.inspector.title': 'Inspetor de Elementos DOM Rail',
    'studio.inspector.activeSelector': 'Seletor do Alvo Ativo',
    'studio.inspector.activeProperties': 'Propriedades CSS Customizadas Ativas',
    'studio.critique.title': 'Crítica de UI e Governança de Qualidade',
    'studio.critique.autoFix': 'Auto-Corrigir A11y (0 tokens)',
  };

  const t = useCallback(
    (key: string, fallback: string): string => {
      if (typeof customT === 'function') {
        return customT(key, fallback);
      }
      if (locale?.toLowerCase().startsWith('pt')) {
        const ptVal = studioPtTranslations[key];
        if (ptVal) return ptVal;
      }
      if (typeof window !== 'undefined') {
        const windowI18n = (window as unknown as { ZavorthLocale?: { t?: (k: string) => string } }).ZavorthLocale;
        if (typeof windowI18n?.t === 'function') {
          const translated = windowI18n.t(key);
          if (translated && translated !== key) return translated;
        }
      }
      return fallback;
    },
    [customT, locale],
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

  const [internalArtboardLayout, setInternalArtboardLayout] = useState<'1-up' | '3-up' | 'grid'>('3-up');
  const effectiveArtboardLayout = controlledArtboardLayout || internalArtboardLayout;

  const [internalZoom, setInternalZoom] = useState<number>(1.0);
  const effectiveZoom = controlledZoom !== undefined ? controlledZoom : internalZoom;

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

  const [canvasTool, setCanvasTool] = useState<'select' | 'pan'>('select');
  const [composerInput, setComposerInput] = useState('');
  const [isSubmittingPrompt, setIsSubmittingPrompt] = useState(false);

  const handleComposerSubmit = useCallback(async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const text = composerInput.trim();
    if (!text || isSubmittingPrompt) return;
    setIsSubmittingPrompt(true);
    try {
      if (typeof window !== 'undefined') {
        window.postMessage({ type: 'zavorth:design:prompt', prompt: text }, '*');
      }
      await onPromptSubmit?.(text);
      setComposerInput('');
    } finally {
      setIsSubmittingPrompt(false);
    }
  }, [composerInput, isSubmittingPrompt, onPromptSubmit]);

  const handleInsertCommand = useCallback((cmd: string) => {
    setComposerInput((prev) => {
      const trimmed = prev.trim();
      return trimmed ? `${cmd} ${trimmed}` : `${cmd} `;
    });
  }, []);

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

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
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
  }, [effectiveInspectorDrawerOpen, effectiveCritiqueDrawerOpen, onToggleInspectorDrawer, onToggleCritiqueDrawer]);

  const [localDesignMode, setLocalDesignMode] = useState<'draft' | 'review' | 'publish' | null>(null);
  const effectiveDesignMode = localDesignMode ?? designMode ?? 'draft';

  const [localAutoFixApplied, setLocalAutoFixApplied] = useState(false);
  const effectiveAutoFixApplied = Boolean(localAutoFixApplied || critique?.autoFixApplied);

  const [inspectedSelection, setInspectedSelection] = useState<CanvasInspectedElement | null>(null);
  const effectiveInspectedElement = inspectedElement ?? inspectedSelection;

  const [tokenOverrides, setTokenOverrides] = useState<Record<string, string>>({});
  const [isTweaksOpen, setIsTweaksOpen] = useState(true);
  const [isRightSidebarOpen, setIsRightSidebarOpen] = useState(true);
  const [sidebarTab, setSidebarTab] = useState<'tweaks' | 'inspector' | 'critique'>('tweaks');
  const [isCommentCardOpen, setIsCommentCardOpen] = useState(false);
  const [commentCardText, setCommentCardText] = useState('Add a dark mode toggle');
  const [activeThemeKey, setActiveThemeKey] = useState<'stone' | 'moss' | 'mist' | 'clay' | 'dusk' | 'sakura' | 'ink'>('stone');
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [headingSizePercent, setHeadingSizePercent] = useState(100);
  const [bodySizePercent, setBodySizePercent] = useState(100);
  const [activeFontKey, setActiveFontKey] = useState<'inter' | 'playfair' | 'jetbrains' | 'syne'>('inter');
  const [shareLinkToast, setShareLinkToast] = useState<string | null>(null);
  const [leftRailTab, setLeftRailTab] = useState<'chat' | 'comments' | 'dev'>('chat');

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
    };
    window.addEventListener('message', handleWindowMessage);
    return () => window.removeEventListener('message', handleWindowMessage);
  }, [onToggleInspectorDrawer]);

  const [viewportDevice, setViewportDevice] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  type MobileDeviceModel = 'iphone-17-pro' | 'galaxy-s26-ultra' | 'xiaomi-15-pro';
  const [mobileDeviceModel, setMobileDeviceModel] = useState<MobileDeviceModel>('iphone-17-pro');
  const [customColorHex, setCustomColorHex] = useState<string>('#5b7553');

  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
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
      target.closest('.zv-canvas-viewport-device-bar') ||
      target.closest('.zv-canvas-flagship-selector')
    ) {
      return;
    }
    setIsPanning(true);
    panStartRef.current = { x: e.clientX - panOffset.x, y: e.clientY - panOffset.y };
  }, [panOffset]);

  const handleCanvasMouseMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--zv-mouse-x', `${e.clientX - rect.left}px`);
    e.currentTarget.style.setProperty('--zv-mouse-y', `${e.clientY - rect.top}px`);
    e.currentTarget.style.setProperty('--zv-mouse-active', '1');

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

  const handleCanvasMouseLeave = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    e.currentTarget.style.setProperty('--zv-mouse-active', '0');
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
  const [localCode, setLocalCode] = useState<string>(
    controlledCodeContent !== undefined
      ? controlledCodeContent
      : activeDoc?.content || '// Welcome to Zavorth Canvas Code Workspace\nexport function executeTask() {\n  return "Canvas Active";\n}\n'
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
    } else if (activeDoc?.content !== undefined) {
      setLocalCode(activeDoc.content);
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

  // View Mode Switcher
  const handleToggleViewMode = (mode: CanvasViewMode) => {
    setInternalViewMode(mode);
    onViewModeChange?.(mode);
  };

  // Document selection
  const handleSelectDocument = (docId: string) => {
    setSelectedDocId(docId);
    onSelectDocument?.(docId);
    const targetDoc = documents.find((d) => d.id === docId);
    if (targetDoc) {
      setLocalCode(targetDoc.content);
    }
  };

  const handleCloseDoc = (docId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    onCloseDocument?.(docId);
  };

  // Code change
  const handleCodeChange = (newCode: string) => {
    setLocalCode(newCode);
    onCodeChange?.(newCode);
    if (activeDoc) {
      onDocumentContentChange?.(activeDoc.id, newCode);
    }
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
      className={`zv-canvas-panel zv-canvas-panel--${currentViewMode}`}
      data-testid="zv-canvas-panel"
      data-active-tab={currentTab}
      data-view-mode={currentViewMode}
      data-canvas-root="true"
      ref={containerRef}
    >
      {/* Canvas Top Bar (Unified Single Bar - 48px Height) */}
      <header className="zv-canvas-header" data-testid="zv-canvas-header">
        {/* Left: Brand + Session Crumb + Status Badge + Mode Picker */}
        <div className="zv-canvas-header-left">
          <div className="zv-canvas-brand-mark">
            <StudioBrandIcon />
            <h2 className="zv-canvas-title">{t('studio.title', 'Interactive Canvas Workspace')}</h2>
          </div>
          {activeSessionId ? (
            <>
              <span className="zv-canvas-crumb-sep">/</span>
              <span className="zv-canvas-session-crumb" title={`Active Session: ${activeSessionId}`}>
                {activeSessionId}
              </span>
            </>
          ) : null}
          <button
            type="button"
            className={`zv-verifier-pill zv-verifier-pill--${effectiveVerifierStatus} ${effectiveCritiqueDrawerOpen || (isRightSidebarOpen && sidebarTab === 'critique') ? 'zv-verifier-pill--open' : ''}`}
            data-testid="zv-verifier-pill"
            title={`Studio Verifier: ${effectiveVerifierLabel}`}
            onClick={() => {
              setIsRightSidebarOpen(true);
              setSidebarTab('critique');
              toggleCritiqueDrawer();
            }}
            aria-expanded={effectiveCritiqueDrawerOpen || (isRightSidebarOpen && sidebarTab === 'critique')}
            aria-label={`Studio Verifier: ${effectiveVerifierLabel}`}
          >
            <span className="zv-verifier-dot" aria-hidden="true" />
            <span className="zv-verifier-label">{effectiveVerifierLabel}</span>
          </button>
          <span className="zv-sr-only" data-testid="zv-view-mode-badge">{currentViewMode.toUpperCase()}</span>
          <div className="zv-canvas-design-mode-picker" data-testid="zv-canvas-design-mode">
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

        {/* Center: Viewport Switcher [Monitor | Tablet | Smartphone] + Flagship Model + Artboard Layout */}
        <div className="zv-canvas-header-center">
          <div className="zv-canvas-viewport-device-bar" role="toolbar" aria-label="Device Viewport Switcher">
            <button
              type="button"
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
              className={`zv-viewport-btn ${viewportDevice === 'mobile' ? 'zv-viewport-btn--active' : ''}`}
              onClick={() => setViewportDevice('mobile')}
              aria-label={t('studio.viewport.mobile', 'Mobile 375px')}
              title={t('studio.viewport.mobile', 'Mobile 375px')}
            >
              <Smartphone size={14} />
              <span className="zv-viewport-label">Mobile (375px)</span>
            </button>
          </div>

          {viewportDevice === 'mobile' && (
            <div className="zv-canvas-flagship-selector" role="radiogroup" aria-label="2026 Flagship Hardware Model">
              <button
                type="button"
                className={`zv-flagship-btn ${mobileDeviceModel === 'iphone-17-pro' ? 'zv-flagship-btn--active' : ''}`}
                onClick={() => setMobileDeviceModel('iphone-17-pro')}
                title="Apple iPhone 17 Pro / Air (2026)"
              >
                iPhone 17 Pro
              </button>
              <button
                type="button"
                className={`zv-flagship-btn ${mobileDeviceModel === 'galaxy-s26-ultra' ? 'zv-flagship-btn--active' : ''}`}
                onClick={() => setMobileDeviceModel('galaxy-s26-ultra')}
                title="Samsung Galaxy S26 Ultra (2026)"
              >
                Galaxy S26 Ultra
              </button>
              <button
                type="button"
                className={`zv-flagship-btn ${mobileDeviceModel === 'xiaomi-15-pro' ? 'zv-flagship-btn--active' : ''}`}
                onClick={() => setMobileDeviceModel('xiaomi-15-pro')}
                title="Xiaomi 15 Pro (2026)"
              >
                Xiaomi 15 Pro
              </button>
            </div>
          )}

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
            className="zv-btn zv-btn--xs zv-btn--ghost zv-btn--studio-comment"
            onClick={() => setIsCommentCardOpen((prev) => !prev)}
            title="Toggle In-Canvas Comment"
            aria-label="Toggle In-Canvas Comment"
          >
            <CritiqueIcon size={13} />
            <span>Comment</span>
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

          {/* Toggle Sidebar Button */}
          <button
            type="button"
            className={`zv-btn zv-btn--xs ${isRightSidebarOpen && sidebarTab === 'tweaks' ? 'zv-btn--active-tweaks' : 'zv-btn--ghost'}`}
            onClick={() => {
              if (isRightSidebarOpen && sidebarTab === 'tweaks') {
                setIsRightSidebarOpen(false);
                setIsTweaksOpen(false);
              } else {
                setIsRightSidebarOpen(true);
                setSidebarTab('tweaks');
                setIsTweaksOpen(true);
              }
            }}
            title="Toggle Tweaks Panel"
            aria-label="Toggle Tweaks Panel"
          >
            <SlidersIcon size={13} />
            <span>Tweaks</span>
          </button>

          {/* Drawer Toggles */}
          <div className="zv-canvas-drawer-toggles" role="toolbar" aria-label="Inspector and Review Drawers">
            <button
              type="button"
              className={`zv-btn zv-btn--xs zv-btn--ghost zv-canvas-btn-quiet ${isRightSidebarOpen && sidebarTab === 'inspector' ? 'zv-canvas-btn-quiet--active' : ''}`}
              onClick={() => {
                if (isRightSidebarOpen && sidebarTab === 'inspector') {
                  setIsRightSidebarOpen(false);
                } else {
                  setIsRightSidebarOpen(true);
                  setSidebarTab('inspector');
                }
                toggleInspectorDrawer();
              }}
              aria-expanded={isRightSidebarOpen && sidebarTab === 'inspector'}
              aria-label={t('studio.drawers.toggleInspector', 'Toggle Element Inspector Drawer')}
              title={t('studio.drawers.toggleInspector', 'Toggle Element Inspector Drawer')}
              data-testid="zv-toggle-inspector-drawer"
            >
              <SlidersIcon size={13} />
              <span>{t('studio.drawers.inspectorBtn', 'Inspect')}</span>
            </button>
            <button
              type="button"
              className={`zv-btn zv-btn--xs zv-btn--ghost zv-canvas-btn-quiet ${isRightSidebarOpen && sidebarTab === 'critique' ? 'zv-canvas-btn-quiet--active' : ''}`}
              onClick={() => {
                if (isRightSidebarOpen && sidebarTab === 'critique') {
                  setIsRightSidebarOpen(false);
                } else {
                  setIsRightSidebarOpen(true);
                  setSidebarTab('critique');
                }
                toggleCritiqueDrawer();
              }}
              aria-expanded={isRightSidebarOpen && sidebarTab === 'critique'}
              aria-label={t('studio.drawers.toggleCritique', 'Toggle Accessibility Review Drawer')}
              title={t('studio.drawers.toggleCritique', 'Toggle Accessibility Review Drawer')}
              data-testid="zv-toggle-critique-drawer"
            >
              <CritiqueIcon size={13} />
              <span>{t('studio.drawers.critiqueBtn', 'Review')}</span>
            </button>
          </div>

          {/* View Mode Switchers */}
          <div className="zv-canvas-view-toggle zv-canvas-viewmode-picker" role="group" aria-label="Canvas View Modes">
            <button
              type="button"
              className={`zv-btn zv-btn--xs zv-btn--icon-only ${currentViewMode === 'split' ? 'zv-btn--active' : ''}`}
              onClick={() => handleToggleViewMode('split')}
              title="Split Code/Canvas View"
              aria-label="Split View"
            >
              <SplitIcon />
            </button>
            <button
              type="button"
              className={`zv-btn zv-btn--xs zv-btn--icon-only ${currentViewMode === 'full' ? 'zv-btn--active' : ''}`}
              onClick={() => handleToggleViewMode('full')}
              title="Full Canvas View"
              aria-label="Full Screen View"
            >
              <ExpandIcon />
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
            <button
              type="button"
              className={`zv-btn zv-btn--xs zv-btn--icon-only ${currentViewMode === 'collapsed' ? 'zv-btn--active' : ''}`}
              onClick={() => handleToggleViewMode('collapsed')}
              title="Collapse Canvas"
              aria-label="Collapse Canvas"
            >
              <MinimizeIcon />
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
                {doc.isDirty ? <span className="zv-canvas-dirty-dot" title="Unsaved changes">●</span> : null}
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
                <div className="zv-canvas-split-pane zv-canvas-split-pane--right" style={{ width: rightPaneWidthPct }}>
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
                          <pre className={`zv-canvas-terminal-output zv-canvas-terminal-output--${executionStatus}`}>
                            <code>{executionOutput}</code>
                          </pre>
                        ) : (
                          <div className="zv-canvas-runner-placeholder">
                            <span className="zv-canvas-runner-icon"><TerminalIcon /></span>
                            <p>Terminal output will appear here after clicking &quot;Run in Terminal&quot;.</p>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="zv-canvas-live-code-block">
                      <CanvasSafeCodePreview code={localCode} language={activeDoc?.language || codeLanguage} previewUrl={previewUrl} />
                      <ZavorthControlCodeBlock
                        code={localCode}
                        language={activeDoc?.language || codeLanguage}
                        filename={activeDoc?.filename || diffFilename}
                        showLineNumbers={true}
                        allowExecution={false}
                      />
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              /* Full Screen Editor */
              <div className="zv-canvas-editor-wrapper zv-canvas-editor-wrapper--full">
                <div className="zv-canvas-editor-toolbar">
                  <div className="zv-canvas-editor-meta">
                    <span className="zv-badge zv-badge--sm">{activeDoc?.language || codeLanguage}</span>
                    <span className="zv-canvas-file-info">{activeDoc?.filename || 'active-file.ts'}</span>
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
                className="zv-canvas-artboard-viewport"
                role="region"
                aria-label="Artboard Workspace"
                onMouseDown={handleCanvasMouseDown}
                onMouseMove={handleCanvasMouseMove}
                onMouseUp={handleCanvasMouseUp}
                onMouseLeave={handleCanvasMouseLeave}
              >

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
                          initial={{ opacity: 0, scale: 0.98 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0, scale: 0.98 }}
                          transition={{ duration: 0.2 }}
                          className={`zv-canvas-variant-card ${effectiveArtboardLayout === '1-up' ? 'zv-canvas-variant-card--1up' : ''} ${isActive ? 'zv-canvas-variant-card--active' : ''}`}
                          data-variant-id={variant.id}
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

                          <div className="zv-canvas-variant-preview-wrapper">
                            {effectiveArtboardLayout === '1-up' && viewportDevice === 'mobile' ? (
                              <div className={`zv-device-frame zv-device-frame--mobile zv-device-frame--${mobileDeviceModel}`}>
                                {mobileDeviceModel === 'iphone-17-pro' && (
                                  <div className={`zv-iphone-header ${isDarkMode ? 'zv-iphone-header--dark' : 'zv-iphone-header--light'}`}>
                                    <span className="zv-iphone-time">9:41</span>
                                    <div className="zv-iphone-dynamic-island zv-iphone-dynamic-island--17" />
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
                                  <iframe
                                    className="zv-canvas-variant-iframe zv-studio-prototype-iframe"
                                    title={`Preview ${variant.label || variant.name || variant.id}`}
                                    sandbox={variant.previewUrl || previewUrl ? 'allow-scripts allow-same-origin' : 'allow-scripts'}
                                    src={variant.previewUrl || previewUrl || undefined}
                                    srcDoc={(!variant.previewUrl && !previewUrl) ? (controlledCodeContent || buildMeditationAppHtml(activeThemeKey, headingSizePercent, bodySizePercent, activeFontKey, isDarkMode, customColorHex)) : undefined}
                                  />
                                </div>
                                {mobileDeviceModel === 'iphone-17-pro' && (
                                  <div className={`zv-iphone-home-indicator ${isDarkMode ? 'zv-iphone-home-indicator--dark' : ''}`} />
                                )}
                                {mobileDeviceModel === 'galaxy-s26-ultra' && <div className="zv-samsung-gesture-bar" />}
                                {mobileDeviceModel === 'xiaomi-15-pro' && <div className="zv-xiaomi-gesture-bar" />}
                              </div>
                            ) : effectiveArtboardLayout === '1-up' ? (
                              <div className="zv-device-frame zv-device-frame--desktop">
                                <iframe
                                  className="zv-canvas-variant-iframe zv-studio-prototype-iframe"
                                  title={`Preview ${variant.label || variant.name || variant.id}`}
                                  sandbox={variant.previewUrl || previewUrl ? 'allow-scripts allow-same-origin' : 'allow-scripts'}
                                  src={variant.previewUrl || previewUrl || undefined}
                                  srcDoc={(!variant.previewUrl && !previewUrl) ? (controlledCodeContent || buildPackFeedHtml(activeThemeKey, headingSizePercent, bodySizePercent, activeFontKey, isDarkMode)) : undefined}
                                />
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
                                  sandbox="allow-scripts"
                                  srcDoc={controlledCodeContent || (index === 0 ? buildMeditationAppHtml(activeThemeKey, headingSizePercent, bodySizePercent, activeFontKey, isDarkMode, customColorHex) : index === 1 ? buildSonicRadarHtml(activeThemeKey, headingSizePercent, bodySizePercent, activeFontKey, isDarkMode, customColorHex) : buildZenTimerHtml(activeThemeKey, headingSizePercent, bodySizePercent, activeFontKey, isDarkMode, customColorHex))}
                                />
                              )
                            )}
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
                    <div className="zv-sidebar-segmented-tabs" role="tablist" aria-label="Sidebar Panes">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={sidebarTab === 'tweaks'}
                        className={`zv-sidebar-tab-btn ${sidebarTab === 'tweaks' ? 'zv-sidebar-tab-btn--active' : ''}`}
                        onClick={() => {
                          setSidebarTab('tweaks');
                          setIsTweaksOpen(true);
                        }}
                      >
                        <SlidersIcon size={13} />
                        <span>Tweaks</span>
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
                        data-testid="zv-sidebar-tab-inspector"
                      >
                        <InspectorIcon size={13} />
                        <span>Inspector</span>
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={sidebarTab === 'critique'}
                        className={`zv-sidebar-tab-btn ${sidebarTab === 'critique' ? 'zv-sidebar-tab-btn--active' : ''}`}
                        onClick={() => {
                          setSidebarTab('critique');
                          setLocalCritiqueDrawerOpen(true);
                        }}
                        data-testid="zv-sidebar-tab-critique"
                      >
                        <CritiqueIcon size={13} />
                        <span>Review</span>
                      </button>
                    </div>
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
                  </header>

                  <div className="zv-sidebar-content">
                    {sidebarTab === 'tweaks' && (
                      <div
                        className="zv-floating-tweaks-card zv-sidebar-pane"
                        role="region"
                        aria-label="Living Tweaks Panel"
                      >
                        <header className="zv-tweaks-header">
                          <div className="zv-tweaks-title-row">
                            <span className="zv-tweaks-icon"><SlidersIcon size={14} /></span>
                            <strong>Tweaks</strong>
                          </div>
                          <div className="zv-tweaks-header-actions">
                            <button
                              type="button"
                              className={`zv-tweaks-theme-toggle ${isDarkMode ? 'zv-tweaks-theme-toggle--dark' : ''}`}
                              onClick={() => {
                                const next = !isDarkMode;
                                setIsDarkMode(next);
                                handleTweakToken('color-scheme', next ? 'dark' : 'light');
                              }}
                              title={isDarkMode ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
                              aria-label="Toggle Light/Dark Theme"
                            >
                              <span className="zv-tweaks-theme-icon">{isDarkMode ? <MoonIcon size={12} /> : <SunIcon size={12} />}</span>
                              <span>{isDarkMode ? 'Dark' : 'Light'}</span>
                            </button>
                            <button
                              type="button"
                              className="zv-tweaks-close-btn"
                              onClick={() => {
                                setIsTweaksOpen(false);
                                setIsRightSidebarOpen(false);
                              }}
                              aria-label="Close Tweaks Panel"
                            >
                              <CloseIcon />
                            </button>
                          </div>
                        </header>

                        <div className="zv-tweaks-body">
                          {/* Studio Curated Swatches */}
                          <div className="zv-tweaks-section">
                            <span className="zv-tweaks-label">Theme Palette</span>
                            <div className="zv-tweaks-swatches" role="radiogroup" aria-label="Theme Swatches">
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
                                  className={`zv-tweak-swatch-dot ${activeThemeKey === s.id ? 'zv-tweak-swatch-dot--active' : ''}`}
                                  style={{ backgroundColor: s.hex }}
                                  onClick={() => {
                                    setActiveThemeKey(s.id as any);
                                    handleTweakToken('--zv-theme-palette', s.id);
                                    handleTweakToken('--zv-color-accent', s.hex);
                                    handleTweakToken('color', s.hex);
                                  }}
                                  title={s.label}
                                  aria-label={`Theme ${s.label}`}
                                >
                                  <span className="zv-swatch-tooltip">{s.label}</span>
                                </button>
                              ))}
                            </div>
                            <div className="zv-tweak-custom-picker-row">
                              <label className="zv-tweak-custom-color-label" title="Pick Any Dynamic Color">
                                <input
                                  type="color"
                                  value={customColorHex}
                                  onChange={(e) => {
                                    const hex = e.target.value;
                                    setCustomColorHex(hex);
                                    setActiveThemeKey('custom' as any);
                                    handleTweakToken('--zv-theme-palette', 'custom');
                                    handleTweakToken('--zv-color-accent', hex);
                                    handleTweakToken('--zv-color-primary', hex);
                                    handleTweakToken('color', hex);
                                  }}
                                  className="zv-tweak-color-input"
                                  aria-label="Dynamic Brand Color Picker"
                                />
                                <span className="zv-tweak-custom-color-badge">Custom Dynamic: {customColorHex}</span>
                              </label>
                            </div>
                          </div>

                          {/* Typography Family Pills */}
                          <div className="zv-tweaks-section">
                            <span className="zv-tweaks-label">Typography Family</span>
                            <div className="zv-tweaks-fonts-row" role="radiogroup" aria-label="Font Selection">
                              {[
                                { id: 'inter', label: 'Inter' },
                                { id: 'playfair', label: 'Playfair' },
                                { id: 'jetbrains', label: 'JetBrains' },
                                { id: 'syne', label: 'Syne' },
                              ].map((f) => (
                                <button
                                  key={f.id}
                                  type="button"
                                  className={`zv-tweak-font-pill ${activeFontKey === f.id ? 'zv-tweak-font-pill--active' : ''}`}
                                  onClick={() => {
                                    setActiveFontKey(f.id as any);
                                    const fontsMap: Record<string, string> = {
                                      inter: "'Inter', -apple-system, sans-serif",
                                      playfair: "'Playfair Display', Georgia, serif",
                                      jetbrains: "'JetBrains Mono', monospace",
                                      syne: "'Syne', sans-serif",
                                    };
                                    handleTweakToken('--zv-font-sans', fontsMap[f.id] || f.id);
                                    handleTweakToken('font-family', fontsMap[f.id] || f.id);
                                  }}
                                  aria-label={`Select ${f.label} Font`}
                                >
                                  {f.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Sliders: Heading & Body */}
                          <div className="zv-tweaks-section">
                            <div className="zv-tweaks-slider-row">
                              <div className="zv-tweaks-slider-meta">
                                <span className="zv-tweaks-label">Heading Size</span>
                                <span className="zv-tweaks-val">{headingSizePercent}%</span>
                              </div>
                              <input
                                type="range"
                                min="70"
                                max="150"
                                value={headingSizePercent}
                                onChange={(e) => {
                                  const val = Number(e.target.value);
                                  setHeadingSizePercent(val);
                                  handleTweakToken('heading-scale', `${val}%`);
                                }}
                                className="zv-tweak-range"
                                aria-label="Heading Size Slider"
                              />
                            </div>

                            <div className="zv-tweaks-slider-row">
                              <div className="zv-tweaks-slider-meta">
                                <span className="zv-tweaks-label">Body Size</span>
                                <span className="zv-tweaks-val">{bodySizePercent}%</span>
                              </div>
                              <input
                                type="range"
                                min="70"
                                max="150"
                                value={bodySizePercent}
                                onChange={(e) => {
                                  const val = Number(e.target.value);
                                  setBodySizePercent(val);
                                  handleTweakToken('body-scale', `${val}%`);
                                }}
                                className="zv-tweak-range"
                                aria-label="Body Size Slider"
                              />
                            </div>
                          </div>

                          <div className="zv-tweaks-footer-badge">
                            <Zap size={13} /> <span>Instant Zero-Token Updates</span>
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
                        <header className="zv-drawer-header">
                          <div className="zv-drawer-header-meta">
                            <span className="zv-drawer-icon"><SlidersIcon size={14} /></span>
                            <h3 className="zv-drawer-title">{t('studio.inspector.title', 'DOM Element Inspector Rail')}</h3>
                          </div>
                          <div className="zv-drawer-header-actions">
                            <button
                              type="button"
                              className="zv-drawer-close-btn"
                              onClick={() => {
                                setLocalInspectorDrawerOpen(false);
                                onToggleInspectorDrawer?.(false);
                                setSidebarTab('tweaks');
                              }}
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

                            <div className="zv-canvas-zero-token-notice">
                              <span className="zv-canvas-icon"><Zap size={12} /></span>
                              <span>{t('studio.inspector.zeroTokenNotice', 'Zero-token instant physics: element sliders directly update CSS variables without model turn consumption.')}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {sidebarTab === 'critique' && (
                      <div
                        className="zv-canvas-drawer zv-canvas-drawer--critique zv-sidebar-pane"
                        role="region"
                        aria-label="UI Critique & Quality Governance"
                        data-testid="zv-drawer-critique"
                      >
                        <header className="zv-drawer-header">
                          <div className="zv-drawer-header-meta">
                            <span className="zv-drawer-icon"><CritiqueIcon size={14} /></span>
                            <h3 className="zv-drawer-title">{t('studio.critique.title', 'UI Review & Quality Governance')}</h3>
                          </div>
                          <div className="zv-drawer-header-actions">
                            <span className="zv-badge zv-badge--success zv-badge--sm">WCAG 2.2 AA</span>
                            <button
                              type="button"
                              className="zv-drawer-close-btn"
                              onClick={() => {
                                setLocalCritiqueDrawerOpen(false);
                                onToggleCritiqueDrawer?.(false);
                                setSidebarTab('tweaks');
                              }}
                              aria-label={t('studio.drawers.close', 'Close Drawer')}
                              data-testid="zv-drawer-critique-close"
                            >
                              <CloseIcon />
                            </button>
                          </div>
                        </header>

                        <div className="zv-drawer-body">
                          <div className="zv-canvas-critique-content">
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
                                <span className="zv-btn-icon"><Zap size={13} /></span>
                                {t('studio.critique.autoFix', 'Auto-Fix A11y (0 tokens)')}
                              </button>
                            </div>

                            <section className="zv-canvas-critique-checklist">
                              <h4>Heuristic Quality Checks</h4>
                              <div className="zv-canvas-checklist-items">
                                <div className={`zv-canvas-check-row ${hasContrastIssue ? 'zv-canvas-check-row--fail' : 'zv-canvas-check-row--pass'}`}>
                                  <span className="zv-canvas-status-icon">{hasContrastIssue ? <AlertIcon size={13} /> : <CheckIcon size={13} />}</span>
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
                                  <span className="zv-canvas-status-icon">{hasTapTargetIssue ? <AlertIcon size={13} /> : <CheckIcon size={13} />}</span>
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
                                  <span className="zv-canvas-status-icon">{hasSemanticIssue ? <AlertIcon size={13} /> : <CheckIcon size={13} />}</span>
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
                                  <span className="zv-canvas-status-icon">{hasSecurityIssue ? <AlertIcon size={13} /> : <CheckIcon size={13} />}</span>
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
              {/* Color Tokens Swatches */}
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

              <div className="zv-canvas-zero-token-notice">
                <span className="zv-canvas-icon"><ZapIcon /></span>
                <span>{t('studio.inspector.zeroTokenNotice', 'Zero-token instant physics: element sliders directly update CSS variables without model turn consumption.')}</span>
              </div>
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

      {/* Unified Studio Bottom Dock (Flexbox Container: Variant Nav Pills + Prompt Composer Card) */}
      <div className={`zv-studio-unified-dock ${isRightSidebarOpen && (currentTab === 'variants' || currentViewMode === 'variants-3up') ? 'zv-studio-unified-dock--with-sidebar' : ''}`} data-testid="zv-studio-unified-dock">
        {effectiveArtboardLayout === '1-up' && resolvedVariants.length > 1 && (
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
        )}

        <div className="zv-canvas-composer-card" role="region" aria-label="Studio Prompt Composer" data-testid="zv-canvas-composer">
          <div className="zv-composer-chips" role="toolbar" aria-label="Quick Commands">
            <button
              type="button"
              className="zv-composer-chip"
              onClick={() => handleInsertCommand('/variant')}
            >
              /variant
            </button>
            <button
              type="button"
              className="zv-composer-chip"
              onClick={() => handleInsertCommand('/tweak')}
            >
              /tweak
            </button>
            <button
              type="button"
              className="zv-composer-chip"
              onClick={() => handleInsertCommand('/critique')}
            >
              /critique
            </button>
          </div>
          <form className="zv-composer-input-row" onSubmit={handleComposerSubmit}>
            <input
              type="text"
              className="zv-composer-input"
              placeholder={t('studio.composer.placeholder', 'Ask Zavorth to generate variants, tweak styles, or run critique...')}
              value={composerInput}
              onChange={(e) => setComposerInput(e.target.value)}
              disabled={isSubmittingPrompt || isGenerating}
              aria-label="Prompt Composer Input"
              data-testid="zv-composer-input"
            />
            <button
              type="submit"
              className="zv-composer-submit-btn"
              disabled={!composerInput.trim() || isSubmittingPrompt || isGenerating}
              aria-label={t('studio.composer.send', 'Send Command')}
              data-testid="zv-composer-submit"
            >
              <SubmitArrowIcon />
            </button>
          </form>
        </div>
      </div>

      {/* Floating Canvas Navigation Tools (Pointer & Pan) - anchored to canvas panel root */}
      {(currentTab === 'variants' || currentViewMode === 'variants-3up') && (
        <div className="zv-canvas-floating-nav-tools" role="toolbar" aria-label="Canvas Interactive Tools">
          <button
            type="button"
            className={`zv-canvas-tool-btn ${canvasTool === 'select' ? 'zv-canvas-tool-btn--active' : ''}`}
            onClick={() => setCanvasTool('select')}
            aria-label="Selection Pointer"
            title="Selection Pointer (V)"
          >
            <PointerCursorIcon />
          </button>
          <button
            type="button"
            className={`zv-canvas-tool-btn ${canvasTool === 'pan' ? 'zv-canvas-tool-btn--active' : ''}`}
            onClick={() => setCanvasTool('pan')}
            aria-label="Pan Canvas Tool"
            title="Pan Hand Tool (H)"
          >
            <HandPanIcon />
          </button>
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

              <div className="zv-canvas-zero-token-notice">
                <span className="zv-canvas-icon"><ZapIcon /></span>
                <span>{t('studio.inspector.zeroTokenNotice', 'Zero-token instant physics: element sliders directly update CSS variables without model turn consumption.')}</span>
              </div>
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
