import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconGitBranch,
  IconGitCommit,
  IconChevronDown,
  IconChevronRight,
  IconChevronUp,
  IconRefresh,
  IconCheck,
  IconPlus,
  IconMinus,
  IconRotateClockwise,
  IconSend,
  IconAlertCircle,
  IconX,
  IconHistory,
  IconFileSearch,
  IconArrowLeft,
  IconSearch,
  IconUpload,
  IconGitPullRequest,
} from '@tabler/icons-react';
import {
  fileTreeStore,
  isLoadingTreeStore,
  loadWorkspaceFileTree,
  workspaceDiffStore,
  workspaceDiffErrorStore,
  workspaceDiffUnavailableStore,
  isLoadingDiffStore,
  loadWorkspaceDiff,
  activeFileStore,
  openFilesStore,
} from '@/core/workspace/WorkspaceFilesBus';
import { activeWorkspaceStore, createNewSession, updateActiveWorkspace } from '@/core/session/SessionBus';
import { desktopBridge } from '@/core/bridge/DesktopBridge';
import { startIssueInWorktree } from '@/core/workspace/issueToWorktreeService';
import { attachPinToComposer } from '@/core/workspace/previewOverlayStore';
import { FileTypeIcon } from './FileTypeIcon';
import { useToast, useTranslator } from '@zavorth/ui';
import type {
  FileTreeNode,
  WorkspaceDiffItem,
  WorkspaceDiffHunk,
  WorkspaceGitCommit,
  WorkspaceGitCommitDetail,
  WorkspaceGitBlameLine,
  WorkspaceGitIssueItem,
} from '../../../../electron/bridge/IpcContracts';

export const DIFF_CHUNK_SIZE = 100;

interface ChunkedHunksProps {
  readonly hunks: readonly WorkspaceDiffHunk[];
}

export const ChunkedHunks: React.FC<ChunkedHunksProps> = ({ hunks }) => {
  const chunks = useMemo(() => {
    const result: WorkspaceDiffHunk[][] = [];
    for (let i = 0; i < hunks.length; i += DIFF_CHUNK_SIZE) {
      result.push(hunks.slice(i, i + DIFF_CHUNK_SIZE));
    }
    return result;
  }, [hunks]);

  return (
    <div className="border-t border-zv-line font-mono text-[11.5px] leading-[19px] select-text">
      {chunks.map((chunk, chunkIdx) => (
        <div
          key={chunkIdx}
          data-testid="diff-chunk"
          style={{
            contentVisibility: 'auto',
            containIntrinsicSize: '1px 1900px',
          }}
          className="divide-y divide-zv-line/30"
        >
          {chunk.map((hunk, index) => {
            const isAdd = hunk.type === 'add';
            const isDel = hunk.type === 'del';
            const lineNum = chunkIdx * DIFF_CHUNK_SIZE + index;

            return (
              <div
                key={lineNum}
                className={`flex items-stretch min-w-full ${
                  isAdd
                    ? 'bg-zv-success-soft border-l-2 border-zv-line-success'
                    : isDel
                    ? 'bg-zv-danger-soft border-l-2 border-zv-line-danger'
                    : 'hover:bg-zv-hover'
                }`}
              >
                {/* Line Number Gutter */}
                <div
                  className={`w-10 shrink-0 select-none text-right pr-2 font-mono text-[10.5px] ${
                    isAdd
                      ? 'text-zv-success/80 bg-zv-success-solid/40'
                      : isDel
                      ? 'text-zv-danger/80 bg-zv-danger-solid/40'
                      : 'text-zv-disabled bg-zv-code'
                  }`}
                >
                  {isAdd ? hunk.newLine : isDel ? hunk.oldLine : hunk.newLine}
                </div>

                {/* Diff Symbol (+/-) */}
                <div
                  className={`w-4 shrink-0 select-none text-center font-mono text-[11px] font-bold ${
                    isAdd ? 'text-zv-success' : isDel ? 'text-zv-danger' : 'text-transparent'
                  }`}
                >
                  {isAdd ? '+' : isDel ? '-' : ' '}
                </div>

                {/* Code Line Content */}
                <div
                  className={`flex-1 px-2 whitespace-pre overflow-x-auto font-mono text-[11.5px] ${
                    isAdd ? 'text-zv-success' : isDel ? 'text-zv-danger' : 'text-zv-secondary'
                  }`}
                >
                  {hunk.content || ' '}
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
};

interface FileDiffCardProps {
  readonly diffItem: WorkspaceDiffItem;
  readonly isCollapsed: boolean;
  readonly isRevertArmed: boolean;
  readonly onToggle: () => void;
  readonly onStage?: (file: string) => void;
  readonly onUnstage?: (file: string) => void;
  readonly onArmRevert?: (file: string) => void;
  readonly onConfirmRevert?: (file: string) => void;
  readonly onCancelRevert?: () => void;
  readonly onInspectBlame?: (file: string) => void;
  readonly readOnly?: boolean;
}

const FileDiffCard: React.FC<FileDiffCardProps> = ({
  diffItem,
  isCollapsed,
  isRevertArmed,
  onToggle,
  onStage,
  onUnstage,
  onArmRevert,
  onConfirmRevert,
  onCancelRevert,
  onInspectBlame,
  readOnly = false,
}) => {
  const t = useTranslator();
  const ext = (diffItem.file.split('.').pop() || '').toLowerCase();

  return (
    <div className="border border-zv-line rounded-md overflow-hidden bg-zv-canvas">
      {/* File Card Header */}
      <div
        onClick={onToggle}
        className="px-3 py-1.5 bg-zv-canvas flex items-center justify-between text-[11.5px] cursor-pointer hover:bg-zv-hover transition-colors select-none"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-zv-muted">
            {isCollapsed ? <IconChevronRight size={13} /> : <IconChevronDown size={13} />}
          </span>
          <FileTypeIcon extension={ext} size={13} />
          <span className="font-mono text-zv-primary truncate font-medium">{diffItem.file}</span>
        </div>

        {/* Actions & Additions / Deletions Stats Badge */}
        <div className="flex items-center gap-2 font-mono text-[11px] shrink-0">
          <div className="flex items-center gap-1">
            <span className="text-zv-success">+{diffItem.additions}</span>
            <span className="text-zv-danger">-{diffItem.deletions}</span>
          </div>

          {!readOnly && onStage && onUnstage && onArmRevert && onConfirmRevert && onCancelRevert ? (
            <div className="flex items-center gap-0.5 border-l border-zv-line pl-1.5 ml-1" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => onStage(diffItem.file)}
                className="p-1 rounded text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                title={t('changes.stage')}
                aria-label={t('changes.stage')}
              >
                <IconPlus size={12} />
              </button>

              <button
                type="button"
                onClick={() => onUnstage(diffItem.file)}
                className="p-1 rounded text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                title={t('changes.unstage')}
                aria-label={t('changes.unstage')}
              >
                <IconMinus size={12} />
              </button>

              {isRevertArmed ? (
                <div className="flex items-center gap-1" data-testid="revert-confirm-group">
                  <button
                    type="button"
                    onClick={() => onConfirmRevert(diffItem.file)}
                    data-testid="confirm-revert-file-btn"
                    className="px-1.5 py-0.5 rounded text-[10px] font-sans font-medium bg-zv-danger-soft text-zv-danger border border-zv-line-danger hover:bg-zv-danger-solid hover:text-zv-danger-contrast transition-colors cursor-pointer"
                    title={t('changes.confirmRevert')}
                  >
                    {t('changes.confirmRevert')}
                  </button>
                  <button
                    type="button"
                    onClick={onCancelRevert}
                    data-testid="cancel-revert-file-btn"
                    className="p-0.5 rounded text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                    title={t('action.cancel')}
                    aria-label={t('action.cancel')}
                  >
                    <IconX size={11} />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onArmRevert(diffItem.file)}
                  data-testid="revert-file-btn"
                  className="p-1 rounded text-zv-muted hover:text-zv-danger hover:bg-zv-hover transition-colors cursor-pointer"
                  title={t('changes.revert')}
                  aria-label={t('changes.revert')}
                >
                  <IconRotateClockwise size={12} />
                </button>
              )}
            </div>
          ) : onInspectBlame ? (
            <div className="flex items-center gap-1 border-l border-zv-line pl-1.5 ml-1" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => onInspectBlame(diffItem.file)}
                className="px-1.5 py-0.5 rounded text-[10px] font-sans bg-zv-sunken hover:bg-zv-hover border border-zv-line text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer"
                title={t('changes.tabBlame')}
              >
                {t('changes.tabBlame')}
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {/* File Diff Hunks Content with content-visibility chunking */}
      {!isCollapsed && <ChunkedHunks hunks={diffItem.hunks} />}
    </div>
  );
};

// ============================================================================
// Pure TS Multi-Lane Git Commit Graph Layout
// ============================================================================

type ChangesSubView = 'working' | 'history' | 'blame' | 'issues';

interface GraphEdge {
  readonly fromLane: number;
  readonly toLane: number;
  readonly colorLane: number;
}

interface CommitGraphRow {
  readonly commit: WorkspaceGitCommit;
  readonly lane: number;
  readonly hasIncomingFromAbove: boolean;
  readonly passThroughLanes: readonly number[];
  readonly convergingLanes: readonly number[];
  readonly outgoingEdges: readonly GraphEdge[];
  readonly laneSpan: number;
}

const GRAPH_SERIES_TOKENS: readonly string[] = [
  '--zv-alias-series-1',
  '--zv-alias-series-2',
  '--zv-alias-series-3',
  '--zv-alias-series-4',
  '--zv-alias-series-5',
  '--zv-alias-series-6',
];

const GRAPH_ROW_HEIGHT = 40;
const GRAPH_LANE_WIDTH = 14;
const GRAPH_PAD_X = 9;

function resolveCssToken(styles: CSSStyleDeclaration | null, tokenName: string, fallback: string): string {
  if (!styles) return fallback;
  const value = styles.getPropertyValue(tokenName).trim();
  return value || fallback;
}

function laneCenterX(lane: number): number {
  return GRAPH_PAD_X + lane * GRAPH_LANE_WIDTH;
}

/** Computes multi-lane parent-child graph positions and edges for a chronological commit list. */
function buildCommitGraphLayout(commits: readonly WorkspaceGitCommit[]): {
  readonly rows: readonly CommitGraphRow[];
  readonly maxLanes: number;
} {
  const activeLanes: (string | null)[] = [];
  const rows: CommitGraphRow[] = [];
  let maxLanes = 1;

  for (const commit of commits) {
    const matchingIndices: number[] = [];
    for (let i = 0; i < activeLanes.length; i++) {
      if (activeLanes[i] === commit.sha) {
        matchingIndices.push(i);
      }
    }

    let lane: number;
    if (matchingIndices.length > 0) {
      lane = matchingIndices[0] ?? 0;
    } else {
      const emptyIdx = activeLanes.indexOf(null);
      if (emptyIdx >= 0) {
        lane = emptyIdx;
      } else {
        lane = activeLanes.length;
        activeLanes.push(null);
      }
    }

    const convergingLanes = matchingIndices.slice(1);
    const passThroughLanes: number[] = [];
    for (let i = 0; i < activeLanes.length; i++) {
      if (i !== lane && activeLanes[i] !== null && activeLanes[i] !== commit.sha) {
        passThroughLanes.push(i);
      }
      if (activeLanes[i] === commit.sha) {
        activeLanes[i] = null;
      }
    }

    const outgoingEdges: GraphEdge[] = [];
    commit.parents.forEach((parentSha, parentIdx) => {
      const existingParentLane = activeLanes.indexOf(parentSha);
      if (existingParentLane >= 0) {
        outgoingEdges.push({
          fromLane: lane,
          toLane: existingParentLane,
          colorLane: parentIdx === 0 ? lane : existingParentLane,
        });
        return;
      }

      if (parentIdx === 0 && activeLanes[lane] === null) {
        activeLanes[lane] = parentSha;
        outgoingEdges.push({
          fromLane: lane,
          toLane: lane,
          colorLane: lane,
        });
        return;
      }

      let targetLane = activeLanes.indexOf(null);
      if (targetLane < 0) {
        targetLane = activeLanes.length;
        activeLanes.push(parentSha);
      } else {
        activeLanes[targetLane] = parentSha;
      }
      outgoingEdges.push({
        fromLane: lane,
        toLane: targetLane,
        colorLane: targetLane,
      });
    });

    while (activeLanes.length > 0 && activeLanes[activeLanes.length - 1] === null) {
      activeLanes.pop();
    }

    const rowMaxLane = Math.max(
      lane + 1,
      activeLanes.length,
      ...passThroughLanes.map((l) => l + 1),
      ...convergingLanes.map((l) => l + 1),
      ...outgoingEdges.map((e) => Math.max(e.fromLane, e.toLane) + 1),
    );
    if (rowMaxLane > maxLanes) {
      maxLanes = rowMaxLane;
    }

    rows.push({
      commit,
      lane,
      hasIncomingFromAbove: matchingIndices.length > 0,
      passThroughLanes,
      convergingLanes,
      outgoingEdges,
      laneSpan: rowMaxLane,
    });
  }

  return { rows, maxLanes };
}

interface CommitGraphCellProps {
  readonly row: CommitGraphRow;
  readonly maxLanes: number;
  readonly isSelected: boolean;
}

const CommitGraphCell: React.FC<CommitGraphCellProps> = ({ row, maxLanes, isSelected }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [themeRevision, setThemeRevision] = useState(0);
  const width = Math.max(24, maxLanes * GRAPH_LANE_WIDTH + GRAPH_PAD_X * 2);

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(() => {
      setThemeRevision((prev) => prev + 1);
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-theme', 'data-zv-mode', 'style'],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(GRAPH_ROW_HEIGHT * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, GRAPH_ROW_HEIGHT);

    const styles = typeof window !== 'undefined' ? window.getComputedStyle(canvas) : null;
    const palette = GRAPH_SERIES_TOKENS.map((token) =>
      resolveCssToken(styles, token, 'rgb(161, 161, 170)'),
    );
    const canvasSurface = resolveCssToken(styles, '--zv-alias-surface-canvas', 'rgb(24, 24, 27)');
    const laneStroke = (lane: number): string =>
      palette[Math.abs(lane) % palette.length] ?? 'rgb(161, 161, 170)';

    const cy = GRAPH_ROW_HEIGHT / 2;
    const nodeX = laneCenterX(row.lane);
    const nodeColor = laneStroke(row.lane);
    const isMerge = row.commit.parents.length > 1;

    ctx.lineCap = 'round';

    // Active pass-through vertical lanes
    for (const lane of row.passThroughLanes) {
      const x = laneCenterX(lane);
      ctx.save();
      ctx.globalAlpha = 0.7;
      ctx.strokeStyle = laneStroke(lane);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, GRAPH_ROW_HEIGHT);
      ctx.stroke();
      ctx.restore();
    }

    // Incoming line from above into this commit's lane if a branch was already open
    if (row.hasIncomingFromAbove) {
      ctx.save();
      ctx.globalAlpha = 0.75;
      ctx.strokeStyle = nodeColor;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(nodeX, 0);
      ctx.lineTo(nodeX, cy);
      ctx.stroke();
      ctx.restore();
    }

    // Converging duplicate lanes into this commit
    for (const fromLane of row.convergingLanes) {
      const fx = laneCenterX(fromLane);
      ctx.save();
      ctx.globalAlpha = 0.75;
      ctx.strokeStyle = laneStroke(fromLane);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(fx, 0);
      ctx.bezierCurveTo(fx, cy * 0.65, nodeX, cy * 0.35, nodeX, cy);
      ctx.stroke();
      ctx.restore();
    }

    // Outgoing edges to parent commits
    for (const edge of row.outgoingEdges) {
      const fx = laneCenterX(edge.fromLane);
      const tx = laneCenterX(edge.toLane);
      ctx.save();
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = laneStroke(edge.colorLane);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(fx, cy);
      if (fx === tx) {
        ctx.lineTo(tx, GRAPH_ROW_HEIGHT);
      } else {
        const midY1 = cy + (GRAPH_ROW_HEIGHT - cy) * 0.65;
        const midY2 = cy + (GRAPH_ROW_HEIGHT - cy) * 0.35;
        ctx.bezierCurveTo(fx, midY1, tx, midY2, tx, GRAPH_ROW_HEIGHT);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Commit node circle
    const radius = isSelected ? 4.5 : isMerge ? 4 : 3.25;
    ctx.beginPath();
    ctx.arc(nodeX, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = isMerge ? canvasSurface : nodeColor;
    ctx.fill();
    ctx.lineWidth = isMerge || isSelected ? 2 : 1.5;
    ctx.strokeStyle = nodeColor;
    ctx.stroke();
  }, [row, maxLanes, isSelected, width, themeRevision]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={GRAPH_ROW_HEIGHT}
      style={{ width: `${width}px`, height: `${GRAPH_ROW_HEIGHT}px` }}
      className="shrink-0 block"
      aria-hidden="true"
    />
  );
};

/** Flattens a workspace file tree into relative file paths in natural top-down order. */
function flattenFileTree(nodes: readonly FileTreeNode[]): readonly string[] {
  const paths: string[] = [];
  const stack: FileTreeNode[] = [...nodes].reverse();
  while (stack.length > 0) {
    const node = stack.pop();
    if (!node) continue;
    if (!node.isDirectory) {
      const relative = node.relativePath || node.path;
      if (relative) {
        paths.push(relative);
      }
    } else if (node.children && node.children.length > 0) {
      for (let i = node.children.length - 1; i >= 0; i--) {
        const child = node.children[i];
        if (child) {
          stack.push(child);
        }
      }
    }
  }
  return paths;
}

// ============================================================================
// ChangesPane Main Component
// ============================================================================

export const ChangesPane: React.FC = () => {
  const t = useTranslator();
  const toast = useToast();
  const diffState = useStore(workspaceDiffStore);
  const diffError = useStore(workspaceDiffErrorStore);
  const diffUnavailable = useStore(workspaceDiffUnavailableStore);
  const isLoading = useStore(isLoadingDiffStore);
  const activeWorkspace = useStore(activeWorkspaceStore);
  const workspacePath = activeWorkspace?.path || '';
  const activeOpenFile = useStore(activeFileStore);
  const openFiles = useStore(openFilesStore);
  const fileTree = useStore(fileTreeStore);
  const isLoadingTree = useStore(isLoadingTreeStore);

  const [subView, setSubView] = useState<ChangesSubView>('working');
  const [collapsedFiles, setCollapsedFiles] = useState<Record<string, boolean>>({});
  const [commitMessage, setCommitMessage] = useState('');
  const [isCommitting, setIsCommitting] = useState(false);
  const [isPushing, setIsPushing] = useState(false);
  const [isPrFormOpen, setIsPrFormOpen] = useState(false);
  const [prTitle, setPrTitle] = useState('');
  const [prBody, setPrBody] = useState('');
  const [isCreatingPr, setIsCreatingPr] = useState(false);
  const [armedRevertFile, setArmedRevertFile] = useState<string | null>(null);
  const revertTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // History state
  const [commits, setCommits] = useState<readonly WorkspaceGitCommit[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [selectedCommitSha, setSelectedCommitSha] = useState<string | null>(null);
  const [commitDetail, setCommitDetail] = useState<WorkspaceGitCommitDetail | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [collapsedCommitFiles, setCollapsedCommitFiles] = useState<Record<string, boolean>>({});

  // Blame state
  const [activeBlameFile, setActiveBlameFile] = useState<string | null>(null);
  const [blameLines, setBlameLines] = useState<readonly WorkspaceGitBlameLine[]>([]);
  const [isLoadingBlame, setIsLoadingBlame] = useState(false);
  const [blameError, setBlameError] = useState<string | null>(null);
  const [isBlamePickerOpen, setIsBlamePickerOpen] = useState(false);
  const [blameSearchQuery, setBlameSearchQuery] = useState('');
  const [issues, setIssues] = useState<readonly WorkspaceGitIssueItem[]>([]);
  const [isLoadingIssues, setIsLoadingIssues] = useState(false);
  const [issuesError, setIssuesError] = useState<string | null>(null);
  const [startingIssueNumber, setStartingIssueNumber] = useState<number | null>(null);
  const blamePickerRef = useRef<HTMLDivElement | null>(null);
  const blameSearchInputRef = useRef<HTMLInputElement | null>(null);
  const hasRequestedTreeRef = useRef<string | null>(null);

  const clearArmedRevert = useCallback(() => {
    if (revertTimerRef.current) {
      clearTimeout(revertTimerRef.current);
      revertTimerRef.current = null;
    }
    setArmedRevertFile(null);
  }, []);

  const handleArmRevert = useCallback((file: string) => {
    if (revertTimerRef.current) {
      clearTimeout(revertTimerRef.current);
    }
    setArmedRevertFile(file);
    revertTimerRef.current = setTimeout(() => {
      revertTimerRef.current = null;
      setArmedRevertFile(null);
    }, 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (revertTimerRef.current) {
        clearTimeout(revertTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    loadWorkspaceDiff(workspacePath || undefined);
    setCommits([]);
    setSelectedCommitSha(null);
    setCommitDetail(null);
    setHistoryError(null);
    setActiveBlameFile(null);
    setBlameLines([]);
    setBlameError(null);
    setIsBlamePickerOpen(false);
    setBlameSearchQuery('');
    hasRequestedTreeRef.current = null;
  }, [workspacePath]);

  // Auto-collapse when files > 25 or file hunks > 400
  useEffect(() => {
    if (!diffState?.files) return;
    const initialCollapsed: Record<string, boolean> = {};
    const shouldCollapseAll = diffState.files.length > 25;

    for (const f of diffState.files) {
      if (shouldCollapseAll || f.hunks.length > 400) {
        initialCollapsed[f.file] = true;
      }
    }
    if (Object.keys(initialCollapsed).length > 0) {
      setCollapsedFiles((prev) => ({ ...initialCollapsed, ...prev }));
    }
  }, [diffState]);

  const loadHistory = useCallback(async () => {
    setIsLoadingHistory(true);
    setHistoryError(null);
    try {
      const res = await desktopBridge.workspaceGitOp({
        op: 'log',
        cwd: workspacePath || undefined,
        limit: 40,
      });
      if (res.ok && Array.isArray(res.commits)) {
        setCommits(res.commits);
      } else {
        setCommits([]);
        setHistoryError(
          res.error || t('changes.historyUnavailable'),
        );
      }
    } catch (err) {
      setCommits([]);
      setHistoryError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsLoadingHistory(false);
    }
  }, [workspacePath, t]);

  const loadCommitDetail = useCallback(
    async (sha: string) => {
      setSelectedCommitSha(sha);
      setIsLoadingDetail(true);
      setDetailError(null);
      setCollapsedCommitFiles({});
      try {
        const res = await desktopBridge.workspaceGitOp({
          op: 'commit-detail',
          cwd: workspacePath || undefined,
          sha,
        });
        if (res.ok && res.commitDetail) {
          setCommitDetail(res.commitDetail);
        } else {
          setCommitDetail(null);
          setDetailError(res.error || 'Failed to load commit details');
        }
      } catch (err) {
        setCommitDetail(null);
        setDetailError(err instanceof Error ? err.message : String(err));
      } finally {
        setIsLoadingDetail(false);
      }
    },
    [workspacePath],
  );

  const loadBlame = useCallback(
    async (targetFile: string) => {
      const normalized = targetFile.trim();
      if (!normalized) return;
      setActiveBlameFile(normalized);
      setIsLoadingBlame(true);
      setBlameError(null);
      try {
        const res = await desktopBridge.workspaceGitOp({
          op: 'blame',
          cwd: workspacePath || undefined,
          filePath: normalized,
        });
        if (res.ok && Array.isArray(res.blameLines)) {
          setBlameLines(res.blameLines);
        } else {
          setBlameLines([]);
          setBlameError(
            res.error || t('changes.blameUnavailable'),
          );
        }
      } catch (err) {
        setBlameLines([]);
        setBlameError(err instanceof Error ? err.message : String(err));
      } finally {
        setIsLoadingBlame(false);
      }
    },
    [workspacePath, t],
  );

  const loadIssues = useCallback(async () => {
    setIsLoadingIssues(true);
    setIssuesError(null);
    try {
      const res = await desktopBridge.workspaceGitOp({
        op: 'list-issues',
        cwd: workspacePath || undefined,
        limit: 25,
        state: 'open',
      });
      if (res.ok && Array.isArray(res.issues)) {
        setIssues(res.issues);
      } else {
        setIssues([]);
        setIssuesError(res.error || 'Failed to load repository issues');
      }
    } catch (err) {
      setIssues([]);
      setIssuesError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsLoadingIssues(false);
    }
  }, [workspacePath]);

  const handleStartIssueInWorktree = useCallback(
    async (issue: WorkspaceGitIssueItem) => {
      setStartingIssueNumber(issue.number);
      try {
        const result = await startIssueInWorktree(issue, {
          cwd: workspacePath || undefined,
          workspaceGitOp: (payload) => desktopBridge.workspaceGitOp(payload),
          createLinkedSession: async ({ title, cwd, initialPrompt }) => {
            await updateActiveWorkspace({
              id: `worktree-issue-${issue.number}`,
              name: `issue-${issue.number}`,
              path: cwd,
              createdAt: Date.now(),
            });
            const sessionId = await createNewSession(title);
            attachPinToComposer({
              id: `issue-worktree-${issue.number}-${Date.now()}`,
              number: issue.number,
              note: initialPrompt,
              kind: 'area',
              pageTitle: title,
              pageUrl: issue.url || undefined,
              identity: {
                selector: cwd,
                tagName: 'issue-worktree',
              },
            });
            return sessionId;
          },
        });
        if (result.ok) {
          toast.success(`Worktree ready on ${result.branchName || `issue/${issue.number}`}`);
        } else {
          toast.error(result.error || `Could not start worktree for #${issue.number}`);
        }
      } finally {
        setStartingIssueNumber(null);
      }
    },
    [workspacePath, toast],
  );

  useEffect(() => {
    if (subView === 'issues' && issues.length === 0 && !isLoadingIssues && !issuesError) {
      void loadIssues();
    }
  }, [subView, issues.length, isLoadingIssues, issuesError, loadIssues]);

  useEffect(() => {
    if (subView === 'history' && commits.length === 0 && !isLoadingHistory && !historyError) {
      void loadHistory();
    }
  }, [subView, commits.length, isLoadingHistory, historyError, loadHistory]);

  useEffect(() => {
    const workspaceKey = workspacePath || '__default__';
    if (
      subView === 'blame' &&
      fileTree.length === 0 &&
      !isLoadingTree &&
      hasRequestedTreeRef.current !== workspaceKey
    ) {
      hasRequestedTreeRef.current = workspaceKey;
      void loadWorkspaceFileTree(workspacePath || undefined);
    }
  }, [subView, fileTree.length, isLoadingTree, workspacePath]);

  const flattenedTreeFiles = useMemo(() => flattenFileTree(fileTree), [fileTree]);

  const candidateBlameFiles = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    const pushUnique = (pathValue: string | undefined): void => {
      if (pathValue && !seen.has(pathValue)) {
        seen.add(pathValue);
        list.push(pathValue);
      }
    };

    pushUnique(activeOpenFile?.relativePath);
    for (const openDoc of openFiles) {
      pushUnique(openDoc.relativePath);
    }
    for (const diffItem of diffState?.files ?? []) {
      pushUnique(diffItem.file);
    }
    for (const treeFile of flattenedTreeFiles) {
      pushUnique(treeFile);
    }
    return list;
  }, [activeOpenFile, openFiles, diffState, flattenedTreeFiles]);

  const filteredBlameFiles = useMemo(() => {
    const query = blameSearchQuery.trim().toLowerCase();
    if (!query) return candidateBlameFiles;
    return candidateBlameFiles.filter((filePath) => filePath.toLowerCase().includes(query));
  }, [candidateBlameFiles, blameSearchQuery]);

  useEffect(() => {
    if (subView === 'blame' && !activeBlameFile && candidateBlameFiles.length > 0) {
      const firstCandidate = candidateBlameFiles[0];
      if (firstCandidate) {
        void loadBlame(firstCandidate);
      }
    }
  }, [subView, activeBlameFile, candidateBlameFiles, loadBlame]);

  useEffect(() => {
    if (!isBlamePickerOpen) return;
    blameSearchInputRef.current?.focus();

    const handlePointerDown = (event: MouseEvent) => {
      if (blamePickerRef.current && !blamePickerRef.current.contains(event.target as Node)) {
        setIsBlamePickerOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsBlamePickerOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isBlamePickerOpen]);

  const handleRefresh = () => {
    if (subView === 'working') {
      loadWorkspaceDiff(workspacePath || undefined);
    } else if (subView === 'history') {
      void loadHistory();
      if (selectedCommitSha) {
        void loadCommitDetail(selectedCommitSha);
      }
    } else if (subView === 'blame' && activeBlameFile) {
      void loadBlame(activeBlameFile);
    }
  };

  const allCollapsed =
    diffState && diffState.files.length > 0
      ? diffState.files.every((f) => collapsedFiles[f.file])
      : false;

  const toggleAll = () => {
    if (!diffState) return;
    const newState: Record<string, boolean> = {};
    const nextVal = !allCollapsed;
    for (const f of diffState.files) {
      newState[f.file] = nextVal;
    }
    setCollapsedFiles(newState);
  };

  const toggleFile = (file: string) => {
    setCollapsedFiles((prev) => ({
      ...prev,
      [file]: !prev[file],
    }));
  };

  const handleStage = async (file: string) => {
    try {
      const res = await desktopBridge.workspaceGitOp({
        op: 'stage',
        cwd: workspacePath || undefined,
        filePath: file,
      });
      if (res.ok) {
        loadWorkspaceDiff(workspacePath || undefined);
      } else {
        toast.error(res.error || 'Failed to stage file');
      }
    } catch (err) {
      toast.error(String(err));
    }
  };

  const handleUnstage = async (file: string) => {
    try {
      const res = await desktopBridge.workspaceGitOp({
        op: 'unstage',
        cwd: workspacePath || undefined,
        filePath: file,
      });
      if (res.ok) {
        loadWorkspaceDiff(workspacePath || undefined);
      } else {
        toast.error(res.error || 'Failed to unstage file');
      }
    } catch (err) {
      toast.error(String(err));
    }
  };

  const handleRevert = async (file: string) => {
    clearArmedRevert();
    try {
      const res = await desktopBridge.workspaceGitOp({
        op: 'revert',
        cwd: workspacePath || undefined,
        filePath: file,
      });
      if (res.ok) {
        loadWorkspaceDiff(workspacePath || undefined);
        toast.success(`Reverted ${file}`);
      } else {
        toast.error(res.error || 'Failed to revert file');
      }
    } catch (err) {
      toast.error(String(err));
    }
  };

  const handleCommit = async () => {
    if (!commitMessage.trim()) return;
    setIsCommitting(true);
    try {
      const res = await desktopBridge.workspaceGitOp({
        op: 'commit',
        cwd: workspacePath || undefined,
        message: commitMessage.trim(),
        scope: 'staged',
      });
      if (res.ok) {
        setCommitMessage('');
        loadWorkspaceDiff(workspacePath || undefined);
        if (commits.length > 0) {
          void loadHistory();
        }
        toast.success(`Committed: ${res.commitSha?.slice(0, 7) || 'ok'}`);
      } else {
        toast.error(res.error || 'Commit failed');
      }
    } catch (err) {
      toast.error(String(err));
    } finally {
      setIsCommitting(false);
    }
  };

  const handlePush = async () => {
    setIsPushing(true);
    try {
      const res = await desktopBridge.workspaceGitOp({
        op: 'push',
        cwd: workspacePath || undefined,
        setUpstream: true,
      });
      if (res.ok) {
        toast.success(`Pushed ${res.branch || diffState?.branch || 'branch'}`);
      } else {
        toast.error(res.error || 'Push failed');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setIsPushing(false);
    }
  };

  const handleOpenPrForm = () => {
    setIsPrFormOpen((prev) => {
      const next = !prev;
      if (next && !prTitle.trim()) {
        const defaultTitle = commits[0]?.subject || diffState?.branch || '';
        setPrTitle(defaultTitle);
      }
      return next;
    });
  };

  const handleCreatePr = async () => {
    const trimmedTitle = prTitle.trim();
    if (!trimmedTitle) return;
    setIsCreatingPr(true);
    try {
      const res = await desktopBridge.workspaceGitOp({
        op: 'create-pr',
        cwd: workspacePath || undefined,
        title: trimmedTitle,
        body: prBody.trim() || undefined,
      });
      if (res.ok) {
        setIsPrFormOpen(false);
        setPrTitle('');
        setPrBody('');
        toast.success(res.prUrl ? `PR created: ${res.prUrl}` : 'Pull request created');
      } else {
        toast.error(res.error || 'Failed to create pull request');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setIsCreatingPr(false);
    }
  };

  const handleInspectBlameForFile = (filePath: string) => {
    setSubView('blame');
    setIsBlamePickerOpen(false);
    setBlameSearchQuery('');
    void loadBlame(filePath);
  };

  const graphLayout = useMemo(() => buildCommitGraphLayout(commits), [commits]);

  const totalDiffLines = diffState?.files.reduce((sum, f) => sum + f.hunks.length, 0) ?? 0;
  const isLargeDiff = totalDiffLines > 400 || (diffState?.files.length ?? 0) > 25;
  const isRefreshing =
    (subView === 'working' && isLoading) ||
    (subView === 'history' && (isLoadingHistory || isLoadingDetail)) ||
    (subView === 'blame' && isLoadingBlame);

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-zv-canvas overflow-hidden select-none">
      {/* Tier 1: Branch Badge & Contextual Metrics */}
      <div className="h-9 px-3 bg-zv-canvas flex items-center justify-between gap-2 text-[11px] shrink-0">
        <div className="flex items-center gap-1.5 text-zv-secondary font-medium truncate min-w-0">
          <IconGitBranch size={13} className="text-zv-muted shrink-0" />
          <span className="font-mono text-[11.5px] truncate">{diffState?.branch || 'main'}</span>
        </div>

        <div className="flex items-center gap-2 text-zv-muted shrink-0">
          {subView === 'working' && (
            <>
              <span className="text-zv-muted hidden sm:inline">
                {t('common.filesCount', { count: diffState?.files.length ?? 0 })}
              </span>
              <div className="flex items-center gap-1 font-mono font-medium">
                <span className="text-zv-success">+{diffState?.totalAdditions ?? 0}</span>
                <span className="text-zv-danger">-{diffState?.totalDeletions ?? 0}</span>
              </div>
              <button
                type="button"
                onClick={toggleAll}
                className="p-1 rounded hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
                title={allCollapsed ? t('changes.expandAll') : t('changes.collapseAll')}
                aria-label={allCollapsed ? t('changes.expandAll') : t('changes.collapseAll')}
              >
                {allCollapsed ? <IconChevronDown size={13} /> : <IconChevronUp size={13} />}
              </button>
            </>
          )}

          {subView === 'history' && commits.length > 0 && (
            <span className="text-[10.5px] text-zv-muted font-mono">
              {t('changes.commitsCount', { count: commits.length })}
            </span>
          )}

          {subView === 'blame' && blameLines.length > 0 && (
            <span className="text-[10.5px] text-zv-muted font-mono">
              {t('changes.blameLinesCount', { count: blameLines.length })}
            </span>
          )}

          {diffState && (
            <>
              <button
                type="button"
                data-testid="changes-push-btn"
                onClick={() => void handlePush()}
                disabled={isPushing}
                className="flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-zv-hover hover:text-zv-primary border border-transparent hover:border-zv-line text-[10.5px] transition-colors cursor-pointer disabled:opacity-45"
                title={t('changes.pushTitle')}
                aria-label={t('changes.pushTitle')}
              >
                <IconUpload size={12} className={isPushing ? 'animate-pulse' : ''} />
                <span>{t('changes.push')}</span>
              </button>
              <button
                type="button"
                data-testid="changes-open-pr-btn"
                onClick={handleOpenPrForm}
                className={`flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10.5px] transition-colors cursor-pointer ${
                  isPrFormOpen
                    ? 'bg-zv-raised border-zv-line-strong text-zv-primary'
                    : 'border-transparent hover:bg-zv-hover hover:border-zv-line hover:text-zv-primary'
                }`}
                title={t('changes.openPrTitle')}
                aria-label={t('changes.openPrTitle')}
              >
                <IconGitPullRequest size={12} />
                <span>{t('changes.prShort')}</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={handleRefresh}
            className="p-1 rounded hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
            title={t('workspace.changes.refresh')}
            aria-label={t('workspace.changes.refresh')}
          >
            <IconRefresh size={13} className={isRefreshing ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {isPrFormOpen && (
        <div
          data-testid="changes-pr-form"
          className="px-3 py-2 bg-zv-raised/50 border-b border-zv-line flex flex-col gap-1.5 shrink-0"
        >
          <input
            type="text"
            data-testid="changes-pr-title-input"
            value={prTitle}
            onChange={(e) => setPrTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleCreatePr();
              } else if (e.key === 'Escape') {
                setIsPrFormOpen(false);
              }
            }}
            placeholder={t('changes.prTitlePlaceholder')}
            className="w-full bg-zv-canvas border border-zv-line rounded px-2 py-1 text-[11px] text-zv-primary placeholder-zv-muted outline-none focus:border-zv-line-strong"
          />
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              data-testid="changes-pr-body-input"
              value={prBody}
              onChange={(e) => setPrBody(e.target.value)}
              placeholder={t('changes.prBodyPlaceholder')}
              className="flex-1 bg-zv-canvas border border-zv-line rounded px-2 py-1 text-[11px] text-zv-primary placeholder-zv-muted outline-none focus:border-zv-line-strong"
            />
            <button
              type="button"
              data-testid="changes-pr-submit-btn"
              onClick={() => void handleCreatePr()}
              disabled={!prTitle.trim() || isCreatingPr}
              className="px-2.5 py-1 rounded bg-zv-raised hover:bg-zv-hover border border-zv-line-strong text-zv-primary font-medium text-[11px] transition-colors cursor-pointer disabled:opacity-45"
            >
              {isCreatingPr ? t('changes.startingWorktree') : t('changes.openPr')}
            </button>
            <button
              type="button"
              onClick={() => setIsPrFormOpen(false)}
              className="px-2 py-1 rounded hover:bg-zv-hover text-zv-muted text-[11px] cursor-pointer"
            >
              {t('action.cancel')}
            </button>
          </div>
        </div>
      )}

      {/* Tier 2: Minimalist Underline Sub-Tabs */}
      <div
        role="tablist"
        aria-label={t('changes.viewSwitcher')}
        className="h-8 px-3 bg-zv-canvas border-b border-zv-line flex items-center gap-4 shrink-0"
      >
        <button
          type="button"
          role="tab"
          aria-selected={subView === 'working'}
          data-testid="changes-tab-working"
          onClick={() => setSubView('working')}
          className={`h-full flex items-center text-[11.5px] border-b-2 -mb-px transition-colors cursor-pointer ${
            subView === 'working'
              ? 'border-zv-primary text-zv-primary font-medium'
              : 'border-transparent text-zv-muted hover:text-zv-secondary'
          }`}
        >
          {t('changes.tabWorking')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subView === 'history'}
          data-testid="changes-tab-history"
          onClick={() => setSubView('history')}
          className={`h-full flex items-center text-[11.5px] border-b-2 -mb-px transition-colors cursor-pointer ${
            subView === 'history'
              ? 'border-zv-primary text-zv-primary font-medium'
              : 'border-transparent text-zv-muted hover:text-zv-secondary'
          }`}
        >
          {t('changes.tabHistory')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subView === 'blame'}
          data-testid="changes-tab-blame"
          onClick={() => setSubView('blame')}
          className={`h-full flex items-center text-[11.5px] border-b-2 -mb-px transition-colors cursor-pointer ${
            subView === 'blame'
              ? 'border-zv-primary text-zv-primary font-medium'
              : 'border-transparent text-zv-muted hover:text-zv-secondary'
          }`}
        >
          {t('changes.tabBlame')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subView === 'issues'}
          data-testid="changes-tab-issues"
          onClick={() => setSubView('issues')}
          className={`h-full flex items-center text-[11.5px] border-b-2 -mb-px transition-colors cursor-pointer ${
            subView === 'issues'
              ? 'border-zv-primary text-zv-primary font-medium'
              : 'border-transparent text-zv-muted hover:text-zv-secondary'
          }`}
        >
          {t('changes.tabIssues')}
        </button>
      </div>

      {/* ===================================================================== */}
      {/* SUB-VIEW: WORKING                                                     */}
      {/* ===================================================================== */}
      {subView === 'working' && (
        <>
          {isLargeDiff && (
            <div
              data-testid="large-diff-banner"
              className="px-3 py-1.5 bg-zv-sunken border-b border-zv-line text-zv-secondary flex items-center gap-2 text-[11px] font-mono shrink-0"
            >
              <IconAlertCircle size={13} className="text-zv-secondary shrink-0" />
              <span>
                {t('changes.largeChunkBanner', { lines: totalDiffLines })}
              </span>
            </div>
          )}

          {/* Commit Input Bar (hidden when working tree has no changed files) */}
          {diffState && diffState.files.length > 0 && (
            <div className="px-3 py-1.5 bg-zv-raised/40 border-b border-zv-line flex items-center gap-2 shrink-0">
              <input
                type="text"
                value={commitMessage}
                onChange={(e) => setCommitMessage(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleCommit();
                  }
                }}
                placeholder={t('changes.commitPlaceholder')}
                className="flex-1 bg-zv-canvas border border-zv-line rounded px-2 py-1 text-[11px] text-zv-primary placeholder-zv-muted outline-none focus:border-zv-line-strong"
              />
              <button
                type="button"
                onClick={handleCommit}
                disabled={!commitMessage.trim() || isCommitting}
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-zv-raised hover:bg-zv-hover border border-zv-line-strong text-zv-primary font-medium text-[11px] transition-colors cursor-pointer disabled:opacity-45"
                title={t('changes.commit')}
              >
                <IconSend size={11} className={isCommitting ? 'animate-spin' : ''} />
                <span>{t('changes.commit')}</span>
              </button>
            </div>
          )}

          {/* Changed Files Cards Container */}
          <div className="flex-1 overflow-y-auto p-3 space-y-3 scrollbar-thin scrollbar-thumb-zv-scrollbar">
            {isLoading ? (
              <div className="flex items-center justify-center p-12 text-zv-muted text-[11.5px] gap-2">
                <IconRefresh size={14} className="animate-spin" />
                <span>{t('workspace.changes.calculating')}</span>
              </div>
            ) : diffError ? (
              <div
                data-testid="changes-error"
                className="flex flex-col items-center justify-center p-12 text-center text-zv-muted gap-2"
              >
                <IconAlertCircle size={26} className="text-zv-danger" />
                <p className="text-[12px] font-medium text-zv-primary">{diffError}</p>
                <button
                  type="button"
                  data-testid="changes-retry-btn"
                  onClick={handleRefresh}
                  className="px-3 py-1 rounded bg-zv-raised hover:bg-zv-hover border border-zv-line text-[11px] text-zv-primary cursor-pointer"
                >
                  {t('action.retry')}
                </button>
              </div>
            ) : diffUnavailable || !diffState ? (
              <div
                data-testid="changes-unavailable"
                className="flex flex-col items-center justify-center p-12 text-center text-zv-muted"
              >
                <IconGitBranch size={28} className="text-zv-disabled mb-2" />
                <p className="text-[12px] font-medium text-zv-secondary">
                  {t('statusbar.state.unavailable')}
                </p>
              </div>
            ) : diffState.files.length === 0 ? (
              <div
                data-testid="changes-clean"
                className="flex flex-col items-center justify-center p-12 text-center text-zv-muted"
              >
                <IconCheck size={28} className="text-zv-muted mb-2" />
                <p className="text-[12px] font-medium text-zv-primary">{t('workspace.changes.clean')}</p>
                <p className="text-[11px] text-zv-disabled mt-0.5">{t('workspace.changes.cleanBody')}</p>
              </div>
            ) : (
              diffState.files.map((item) => (
                <FileDiffCard
                  key={item.file}
                  diffItem={item}
                  isCollapsed={Boolean(collapsedFiles[item.file])}
                  isRevertArmed={armedRevertFile === item.file}
                  onToggle={() => toggleFile(item.file)}
                  onStage={handleStage}
                  onUnstage={handleUnstage}
                  onArmRevert={handleArmRevert}
                  onConfirmRevert={(file) => void handleRevert(file)}
                  onCancelRevert={clearArmedRevert}
                />
              ))
            )}
          </div>
        </>
      )}

      {/* ===================================================================== */}
      {/* SUB-VIEW: HISTORY (Multi-lane Canvas Graph + Commit Detail)           */}
      {/* ===================================================================== */}
      {subView === 'history' && (
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          {selectedCommitSha ? (
            <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
              {/* Commit Detail Header */}
              <div className="px-3 py-2 bg-zv-raised/50 border-b border-zv-line flex items-center justify-between gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="history-back-btn"
                  onClick={() => {
                    setSelectedCommitSha(null);
                    setCommitDetail(null);
                    setDetailError(null);
                  }}
                  className="flex items-center gap-1 px-2 py-0.5 rounded bg-zv-sunken hover:bg-zv-hover border border-zv-line text-zv-secondary hover:text-zv-primary text-[11px] transition-colors cursor-pointer"
                >
                  <IconArrowLeft size={12} />
                  <span>{t('changes.backToHistory')}</span>
                </button>
                <span className="font-mono text-[11px] text-zv-secondary">
                  {selectedCommitSha.slice(0, 7)}
                </span>
              </div>

              <div className="flex-1 overflow-y-auto p-3 space-y-3 scrollbar-thin scrollbar-thumb-zv-scrollbar">
                {isLoadingDetail ? (
                  <div className="flex items-center justify-center p-10 text-zv-muted text-[11.5px] gap-2">
                    <IconRefresh size={14} className="animate-spin" />
                    <span>{t('changes.historyLoading')}</span>
                  </div>
                ) : detailError ? (
                  <div className="p-4 rounded-lg bg-zv-raised border border-zv-line text-zv-secondary text-[11.5px] flex items-center gap-2">
                    <IconAlertCircle size={14} className="text-zv-danger shrink-0" />
                    <span>{detailError}</span>
                  </div>
                ) : commitDetail ? (
                  <>
                    <div className="p-3 rounded-lg bg-zv-raised border border-zv-line space-y-1.5 select-text">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-[12.5px] font-medium text-zv-primary leading-snug">
                          {commitDetail.commit.subject}
                        </h3>
                        <span className="font-mono text-[10.5px] px-1.5 py-0.5 rounded bg-zv-sunken border border-zv-line text-zv-secondary shrink-0">
                          {commitDetail.commit.shortSha}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-zv-muted">
                        <span>{commitDetail.commit.author}</span>
                        <span>·</span>
                        <span>{commitDetail.commit.relativeDate}</span>
                        <span>·</span>
                        <span>
                          {t('changes.commitFiles', { count: commitDetail.files.length })}
                        </span>
                      </div>
                      {commitDetail.commit.refs.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1 pt-1">
                          {commitDetail.commit.refs.map((refName) => (
                            <span
                              key={refName}
                              className={`px-1.5 py-0.5 rounded text-[10px] font-mono border ${
                                refName.includes('HEAD')
                                  ? 'bg-zv-raised text-zv-primary border-zv-line-strong'
                                  : 'bg-zv-sunken text-zv-secondary border-zv-line'
                              }`}
                            >
                              {refName}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {commitDetail.files.map((item) => (
                      <FileDiffCard
                        key={item.file}
                        diffItem={item}
                        isCollapsed={Boolean(collapsedCommitFiles[item.file])}
                        isRevertArmed={false}
                        readOnly={true}
                        onToggle={() =>
                          setCollapsedCommitFiles((prev) => ({
                            ...prev,
                            [item.file]: !prev[item.file],
                          }))
                        }
                        onInspectBlame={handleInspectBlameForFile}
                      />
                    ))}
                  </>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
              {graphLayout.rows.length > 0 && (
                <div className="px-3 py-1.5 border-b border-zv-line-subtle bg-zv-canvas text-[11px] text-zv-muted shrink-0">
                  {t('changes.historySubtitle')}
                </div>
              )}

              <div className="flex-1 overflow-y-auto scrollbar-thin scrollbar-thumb-zv-scrollbar">
                {isLoadingHistory ? (
                  <div className="flex items-center justify-center p-12 text-zv-muted text-[11.5px] gap-2">
                    <IconRefresh size={14} className="animate-spin" />
                    <span>{t('changes.historyLoading')}</span>
                  </div>
                ) : historyError ? (
                  <div className="flex flex-col items-center justify-center p-12 text-center text-zv-muted gap-2">
                    <IconHistory size={28} className="text-zv-disabled" />
                    <p className="text-[12px] font-medium text-zv-primary">
                      {t('changes.historyUnavailable')}
                    </p>
                    <p className="text-[11px] text-zv-disabled max-w-xs">{historyError}</p>
                  </div>
                ) : graphLayout.rows.length === 0 ? (
                  <div className="flex flex-col items-center justify-center p-12 text-center text-zv-muted gap-2">
                    <IconGitCommit size={28} className="text-zv-disabled" />
                    <p className="text-[12px] font-medium text-zv-primary">
                      {t('changes.historyEmpty')}
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-zv-line-subtle" data-testid="git-history-list">
                    {graphLayout.rows.map((row) => {
                      const isSelected = selectedCommitSha === row.commit.sha;
                      return (
                        <button
                          key={row.commit.sha}
                          type="button"
                          data-testid={`git-history-row-${row.commit.shortSha}`}
                          onClick={() => void loadCommitDetail(row.commit.sha)}
                          className={`w-full flex items-center text-left px-2 hover:bg-zv-hover transition-colors cursor-pointer border-l-2 ${
                            isSelected
                              ? 'bg-zv-raised border-zv-line-strong'
                              : 'bg-transparent border-transparent'
                          }`}
                          style={{ height: `${GRAPH_ROW_HEIGHT}px` }}
                        >
                          <CommitGraphCell
                            row={row}
                            maxLanes={graphLayout.maxLanes}
                            isSelected={isSelected}
                          />
                          <div className="flex-1 min-w-0 pl-2 pr-1 flex flex-col justify-center">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-mono text-[10.5px] text-zv-secondary shrink-0">
                                {row.commit.shortSha}
                              </span>
                              {row.commit.refs.slice(0, 2).map((refName) => (
                                <span
                                  key={refName}
                                  className={`px-1 py-0 rounded text-[9.5px] font-mono border shrink-0 truncate max-w-[90px] ${
                                    refName.includes('HEAD')
                                      ? 'bg-zv-raised text-zv-primary border-zv-line-strong'
                                      : 'bg-zv-sunken text-zv-secondary border-zv-line'
                                  }`}
                                >
                                  {refName}
                                </span>
                              ))}
                              <span className="text-[11.5px] text-zv-primary font-medium truncate">
                                {row.commit.subject}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 text-[10px] text-zv-muted truncate">
                              <span className="truncate">{row.commit.author}</span>
                              <span>·</span>
                              <span className="shrink-0">{row.commit.relativeDate}</span>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-VIEW: BLAME                                                       */}
      {/* ===================================================================== */}
      {subView === 'blame' && (
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          {/* Interactive Searchable File Selector */}
          <div className="px-3 py-1.5 bg-zv-canvas border-b border-zv-line shrink-0">
            <div ref={blamePickerRef} className="relative">
              <button
                type="button"
                data-testid="blame-file-selector"
                aria-expanded={isBlamePickerOpen}
                aria-haspopup="listbox"
                onClick={() => setIsBlamePickerOpen((prev) => !prev)}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-zv-raised/60 hover:bg-zv-hover border border-zv-line hover:border-zv-line-strong text-left transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {activeBlameFile ? (
                    <>
                      <FileTypeIcon fileName={activeBlameFile} size={13} />
                      <span className="font-mono text-[11.5px] text-zv-primary truncate">
                        {activeBlameFile}
                      </span>
                    </>
                  ) : (
                    <>
                      <IconFileSearch size={13} className="text-zv-muted shrink-0" />
                      <span className="text-[11.5px] text-zv-muted truncate">
                        {t('changes.blameChooseFile')}
                      </span>
                    </>
                  )}
                </div>
                <IconChevronDown
                  size={13}
                  className={`text-zv-muted shrink-0 transition-transform ${
                    isBlamePickerOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isBlamePickerOpen && (
                <div className="absolute left-0 right-0 top-full mt-1 z-30 rounded-lg bg-zv-raised border border-zv-line-strong shadow-lg overflow-hidden flex flex-col max-h-64">
                  <div className="p-1.5 border-b border-zv-line flex items-center gap-1.5 bg-zv-canvas/60">
                    <IconSearch size={12} className="text-zv-muted shrink-0 ml-1" />
                    <input
                      ref={blameSearchInputRef}
                      type="text"
                      value={blameSearchQuery}
                      onChange={(e) => setBlameSearchQuery(e.target.value)}
                      placeholder={t('workspace.files.filter')}
                      data-testid="blame-file-search"
                      className="w-full bg-transparent text-[11.5px] text-zv-primary placeholder:text-zv-muted outline-none"
                    />
                    {blameSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setBlameSearchQuery('')}
                        aria-label={t('action.clearSearch')}
                        className="p-0.5 rounded text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                      >
                        <IconX size={11} />
                      </button>
                    )}
                  </div>

                  <div
                    role="listbox"
                    className="overflow-y-auto py-1 scrollbar-thin scrollbar-thumb-zv-scrollbar"
                  >
                    {filteredBlameFiles.length === 0 ? (
                      <div className="px-3 py-4 text-center text-[11px] text-zv-muted">
                        {t('workspace.files.empty')}
                      </div>
                    ) : (
                      filteredBlameFiles.map((filePath) => {
                        const isCurrent = activeBlameFile === filePath;
                        return (
                          <button
                            key={filePath}
                            type="button"
                            role="option"
                            aria-selected={isCurrent}
                            onClick={() => {
                              setIsBlamePickerOpen(false);
                              setBlameSearchQuery('');
                              void loadBlame(filePath);
                            }}
                            className={`w-full px-2.5 py-1.5 flex items-center gap-2 text-left transition-colors cursor-pointer ${
                              isCurrent
                                ? 'bg-zv-overlay text-zv-primary font-medium'
                                : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
                            }`}
                          >
                            <FileTypeIcon fileName={filePath} size={13} />
                            <span className="font-mono text-[11px] truncate flex-1">{filePath}</span>
                            {isCurrent && <IconCheck size={12} className="text-zv-primary shrink-0" />}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Blame Table Content */}
          <div className="flex-1 overflow-auto scrollbar-thin scrollbar-thumb-zv-scrollbar bg-zv-code select-text">
            {isLoadingBlame ? (
              <div className="flex items-center justify-center p-12 text-zv-muted text-[11.5px] gap-2">
                <IconRefresh size={14} className="animate-spin" />
                <span>{t('changes.blameLoading')}</span>
              </div>
            ) : blameError ? (
              <div className="flex flex-col items-center justify-center p-12 text-center text-zv-muted gap-2">
                <IconFileSearch size={28} className="text-zv-disabled" />
                <p className="text-[12px] font-medium text-zv-primary">
                  {t('changes.blameUnavailable')}
                </p>
                <p className="text-[11px] text-zv-disabled max-w-xs">{blameError}</p>
              </div>
            ) : blameLines.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-12 text-center text-zv-muted gap-2">
                <IconFileSearch size={24} className="text-zv-disabled" />
                <p className="text-[11.5px] text-zv-secondary max-w-xs leading-relaxed">
                  {t('changes.blameEmptyHint')}
                </p>
              </div>
            ) : (
              <table className="w-full border-collapse font-mono text-[11px] leading-[19px]" data-testid="git-blame-table">
                <tbody>
                  {blameLines.map((line, index) => {
                    const prevLine = index > 0 ? blameLines[index - 1] : null;
                    const isSameCommitAsPrev = prevLine?.sha === line.sha;

                    return (
                      <tr
                        key={line.lineNumber}
                        className={`hover:bg-zv-hover/60 ${
                          !isSameCommitAsPrev && index > 0 ? 'border-t border-zv-line-subtle' : ''
                        }`}
                      >
                        <td className="px-2 py-0 text-zv-secondary whitespace-nowrap w-[64px] select-none bg-zv-canvas/60 border-r border-zv-line-subtle">
                          {isSameCommitAsPrev ? '' : line.shortSha}
                        </td>
                        <td className="px-2 py-0 text-zv-secondary whitespace-nowrap max-w-[110px] truncate select-none bg-zv-canvas/60 border-r border-zv-line-subtle">
                          {isSameCommitAsPrev ? '' : line.author}
                        </td>
                        <td className="px-2 py-0 text-zv-muted whitespace-nowrap w-[80px] select-none bg-zv-canvas/60 border-r border-zv-line">
                          {isSameCommitAsPrev ? '' : line.relativeDate}
                        </td>
                        <td className="px-2 py-0 text-right text-zv-disabled select-none w-[40px] bg-zv-code border-r border-zv-line-subtle">
                          {line.lineNumber}
                        </td>
                        <td className="px-2.5 py-0 text-zv-primary whitespace-pre">
                          {line.content || ' '}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {subView === 'issues' && (
        <div className="flex-1 flex flex-col min-h-0 overflow-y-auto p-3 space-y-2 scrollbar-thin scrollbar-thumb-zv-scrollbar">
          {isLoadingIssues ? (
            <div className="flex items-center justify-center p-10 text-zv-muted text-[11.5px] gap-2">
              <IconRefresh size={14} className="animate-spin" />
              <span>{t('changes.issuesLoading')}</span>
            </div>
          ) : issuesError ? (
            <div className="flex flex-col items-center justify-center p-10 text-center text-zv-muted gap-2">
              <IconAlertCircle size={24} className="text-zv-danger" />
              <p className="text-[11.5px] text-zv-secondary max-w-xs">{issuesError}</p>
              <button
                type="button"
                onClick={() => void loadIssues()}
                className="px-3 py-1 rounded bg-zv-raised hover:bg-zv-hover border border-zv-line text-[11px] text-zv-primary cursor-pointer"
              >
                {t('action.retry')}
              </button>
            </div>
          ) : issues.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-10 text-center text-zv-muted gap-1.5">
              <IconCheck size={24} className="text-zv-disabled" />
              <p className="text-[11.5px] text-zv-secondary">{t('changes.issuesEmpty')}</p>
            </div>
          ) : (
            issues.map((issue) => {
              const isStarting = startingIssueNumber === issue.number;
              return (
                <div
                  key={issue.number}
                  data-testid={`changes-issue-card-${issue.number}`}
                  className="rounded-lg border border-zv-line bg-zv-raised/50 px-3 py-2 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-mono text-[10.5px] text-zv-muted shrink-0">
                        #{issue.number}
                      </span>
                      <span className="text-[11.5px] font-medium text-zv-primary truncate">
                        {issue.title}
                      </span>
                    </div>
                    {issue.labels.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {issue.labels.slice(0, 4).map((label) => (
                          <span
                            key={label}
                            className="px-1.5 py-0.5 rounded bg-zv-sunken text-[9.5px] font-mono text-zv-muted"
                          >
                            {label}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    data-testid={`issue-start-worktree-${issue.number}`}
                    disabled={isStarting}
                    onClick={() => void handleStartIssueInWorktree(issue)}
                    className="shrink-0 flex items-center gap-1 px-2 py-1 rounded bg-zv-canvas hover:bg-zv-hover border border-zv-line-strong text-[10.5px] font-medium text-zv-primary transition-colors cursor-pointer disabled:opacity-45"
                  >
                    <IconGitBranch size={11} />
                    <span>{isStarting ? t('changes.startingWorktree') : t('changes.startInWorktree')}</span>
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
