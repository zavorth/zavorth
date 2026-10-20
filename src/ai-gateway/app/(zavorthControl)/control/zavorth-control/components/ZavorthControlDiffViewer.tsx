import React, { useState, useMemo } from 'react';

export type ZavorthDiffHunkStatus = 'pending' | 'accepted' | 'rejected';
export type DiffChangeType = 'add' | 'delete' | 'normal' | 'context';

export interface DiffHunkChange {
  type: DiffChangeType;
  content: string;
  oldLineNumber?: number;
  newLineNumber?: number;
}

export interface DiffHunk {
  id: string | number;
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  header: string;
  changes?: DiffHunkChange[];
  lines?: Array<DiffHunkChange | {
    type: DiffChangeType;
    content: string;
    oldLineNumber?: number;
    newLineNumber?: number;
  }> | string[];
  status?: ZavorthDiffHunkStatus;
}

export type ZavorthDiffHunk = DiffHunk;

export interface ZavorthControlDiffViewerProps {
  filePath?: string;
  filename?: string;
  oldPath?: string;
  fileStatus?: 'modified' | 'created' | 'added' | 'deleted' | 'renamed';
  status?: 'modified' | 'created' | 'added' | 'deleted' | 'renamed';
  oldCode?: string;
  newCode?: string;
  patchText?: string;
  diffText?: string;
  hunks?: DiffHunk[];
  viewMode?: 'unified' | 'split';
  allowHunkActions?: boolean;
  onViewModeChange?: (mode: 'unified' | 'split') => void;
  onToggleViewMode?: (mode: 'unified' | 'split') => void;
  onAcceptHunk?: (hunkId: string | number) => void;
  onRejectHunk?: (hunkId: string | number) => void;
  onAcceptAll?: () => void;
  onRejectAll?: () => void;
  /** Bridge callback to persist surgical hunk application to disk/workspace (SPEC-001 Pillar V). */
  onApplyHunkToWorkspace?: (hunkId: string | number, accept: boolean) => Promise<void> | void;
}

export interface NormalizedDiffHunk {
  id: string;
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  header: string;
  changes: DiffHunkChange[];
  status: ZavorthDiffHunkStatus;
}

/**
 * Parses a raw unified diff or patch text into strongly-typed diff hunks.
 */
export function parseUnifiedDiff(rawDiff: string): NormalizedDiffHunk[] {
  if (!rawDiff || !rawDiff.trim()) {
    return [];
  }

  const hunks: NormalizedDiffHunk[] = [];
  const lines = rawDiff.split(/\r?\n/);
  let currentHunk: NormalizedDiffHunk | null = null;
  let oldLineCounter = 1;
  let newLineCounter = 1;
  let hunkIndex = 0;

  for (const line of lines) {
    const hunkHeaderMatch = line.match(/^@@\s+-(\d+)(?:,(\d+))?\s+\+(\d+)(?:,(\d+))?\s+@@(.*)$/);
    if (hunkHeaderMatch) {
      if (currentHunk) {
        hunks.push(currentHunk);
      }
      hunkIndex += 1;
      const oldStart = parseInt(hunkHeaderMatch[1], 10) || 1;
      const oldLines = hunkHeaderMatch[2] !== undefined ? parseInt(hunkHeaderMatch[2], 10) : 1;
      const newStart = parseInt(hunkHeaderMatch[3], 10) || 1;
      const newLines = hunkHeaderMatch[4] !== undefined ? parseInt(hunkHeaderMatch[4], 10) : 1;

      oldLineCounter = oldStart;
      newLineCounter = newStart;

      currentHunk = {
        id: `hunk-${hunkIndex}`,
        oldStart,
        oldLines,
        newStart,
        newLines,
        header: line.trim(),
        changes: [],
        status: 'pending',
      };
      continue;
    }

    if (!currentHunk) {
      continue;
    }

    if (line.startsWith('+')) {
      currentHunk.changes.push({
        type: 'add',
        content: line.slice(1),
        newLineNumber: newLineCounter++,
      });
    } else if (line.startsWith('-')) {
      currentHunk.changes.push({
        type: 'delete',
        content: line.slice(1),
        oldLineNumber: oldLineCounter++,
      });
    } else if (line.startsWith(' ') || line === '') {
      currentHunk.changes.push({
        type: 'normal',
        content: line.startsWith(' ') ? line.slice(1) : line,
        oldLineNumber: oldLineCounter++,
        newLineNumber: newLineCounter++,
      });
    } else if (!line.startsWith('\\')) {
      // Unmarked context line
      currentHunk.changes.push({
        type: 'normal',
        content: line,
        oldLineNumber: oldLineCounter++,
        newLineNumber: newLineCounter++,
      });
    }
  }

  if (currentHunk) {
    hunks.push(currentHunk);
  }

  return hunks;
}

/**
 * Creates simple diff hunks when comparing raw oldCode and newCode strings.
 */
function createDiffFromTexts(oldCode: string, newCode: string): NormalizedDiffHunk[] {
  const oldLines = oldCode ? oldCode.split(/\r?\n/) : [];
  const newLines = newCode ? newCode.split(/\r?\n/) : [];

  const changes: DiffHunkChange[] = [];
  const maxLines = Math.max(oldLines.length, newLines.length);

  let oldCounter = 1;
  let newCounter = 1;

  for (let i = 0; i < maxLines; i++) {
    const oldLine = oldLines[i];
    const newLine = newLines[i];

    if (oldLine === newLine && oldLine !== undefined) {
      changes.push({
        type: 'normal',
        content: oldLine,
        oldLineNumber: oldCounter++,
        newLineNumber: newCounter++,
      });
    } else {
      if (oldLine !== undefined) {
        changes.push({
          type: 'delete',
          content: oldLine,
          oldLineNumber: oldCounter++,
        });
      }
      if (newLine !== undefined) {
        changes.push({
          type: 'add',
          content: newLine,
          newLineNumber: newCounter++,
        });
      }
    }
  }

  if (changes.length === 0) return [];

  return [
    {
      id: 'hunk-1',
      oldStart: 1,
      oldLines: oldLines.length,
      newStart: 1,
      newLines: newLines.length,
      header: `@@ -1,${oldLines.length} +1,${newLines.length} @@`,
      changes,
      status: 'pending',
    },
  ];
}

/**
 * Normalizes user-provided hunks or raw props into a standard array of NormalizedDiffHunk.
 */
function normalizeHunks(
  propsHunks?: DiffHunk[],
  patchText?: string,
  diffText?: string,
  oldCode?: string,
  newCode?: string,
): NormalizedDiffHunk[] {
  if (propsHunks && propsHunks.length > 0) {
    return propsHunks.map((hunk, idx) => {
      let normalizedChanges: DiffHunkChange[] = [];

      if (hunk.changes && Array.isArray(hunk.changes)) {
        normalizedChanges = hunk.changes.map((c) => ({
          type: c.type === 'context' ? 'normal' : c.type,
          content: c.content,
          oldLineNumber: c.oldLineNumber,
          newLineNumber: c.newLineNumber,
        }));
      } else if (hunk.lines && Array.isArray(hunk.lines)) {
        let oldNum = hunk.oldStart;
        let newNum = hunk.newStart;

        normalizedChanges = hunk.lines.map((item): DiffHunkChange => {
          if (typeof item === 'string') {
            if (item.startsWith('+')) {
              return { type: 'add', content: item.slice(1), newLineNumber: newNum++ };
            }
            if (item.startsWith('-')) {
              return { type: 'delete', content: item.slice(1), oldLineNumber: oldNum++ };
            }
            const clean = item.startsWith(' ') ? item.slice(1) : item;
            return { type: 'normal', content: clean, oldLineNumber: oldNum++, newLineNumber: newNum++ };
          }
          const itemType = (item.type === 'context' ? 'normal' : item.type) as DiffChangeType;
          return {
            type: itemType,
            content: item.content,
            oldLineNumber: item.oldLineNumber !== undefined ? item.oldLineNumber : (itemType === 'add' ? undefined : oldNum++),
            newLineNumber: item.newLineNumber !== undefined ? item.newLineNumber : (itemType === 'delete' ? undefined : newNum++),
          };
        });
      }

      return {
        id: String(hunk.id || `hunk-${idx + 1}`),
        oldStart: hunk.oldStart,
        oldLines: hunk.oldLines,
        newStart: hunk.newStart,
        newLines: hunk.newLines,
        header: hunk.header || `@@ -${hunk.oldStart},${hunk.oldLines} +${hunk.newStart},${hunk.newLines} @@`,
        changes: normalizedChanges,
        status: hunk.status || 'pending',
      };
    });
  }

  const raw = patchText || diffText;
  if (raw) {
    return parseUnifiedDiff(raw);
  }

  if (oldCode !== undefined || newCode !== undefined) {
    return createDiffFromTexts(oldCode || '', newCode || '');
  }

  return [];
}

export function ZavorthControlDiffViewer({
  filePath,
  filename,
  oldPath,
  fileStatus,
  status,
  oldCode,
  newCode,
  patchText,
  diffText,
  hunks: initialHunks,
  viewMode: controlledViewMode,
  allowHunkActions = true,
  onViewModeChange,
  onToggleViewMode,
  onAcceptHunk,
  onRejectHunk,
  onAcceptAll,
  onRejectAll,
  onApplyHunkToWorkspace,
}: ZavorthControlDiffViewerProps) {
  const [internalViewMode, setInternalViewMode] = useState<'unified' | 'split'>(controlledViewMode || 'unified');
  const [hunkStatuses, setHunkStatuses] = useState<Record<string, ZavorthDiffHunkStatus>>({});

  const activeViewMode = controlledViewMode || internalViewMode;
  const displayFileName = filePath || filename || 'diff.patch';
  const effectiveFileStatus = fileStatus || status || 'modified';

  const normalizedHunks = useMemo(() => {
    return normalizeHunks(initialHunks, patchText, diffText, oldCode, newCode);
  }, [initialHunks, patchText, diffText, oldCode, newCode]);

  // Aggregate stats
  const { addedCount, deletedCount } = useMemo(() => {
    let added = 0;
    let deleted = 0;
    for (const hunk of normalizedHunks) {
      for (const change of hunk.changes) {
        if (change.type === 'add') added += 1;
        if (change.type === 'delete') deleted += 1;
      }
    }
    return { addedCount: added, deletedCount: deleted };
  }, [normalizedHunks]);

  const handleModeToggle = (mode: 'unified' | 'split') => {
    setInternalViewMode(mode);
    onViewModeChange?.(mode);
    onToggleViewMode?.(mode);
  };

  const handleHunkStatusChange = (hunkId: string, newStatus: ZavorthDiffHunkStatus) => {
    setHunkStatuses((prev) => ({ ...prev, [hunkId]: newStatus }));
    if (newStatus === 'accepted') {
      onAcceptHunk?.(hunkId);
      void onApplyHunkToWorkspace?.(hunkId, true);
    } else if (newStatus === 'rejected') {
      onRejectHunk?.(hunkId);
      void onApplyHunkToWorkspace?.(hunkId, false);
    }
  };

  const handleAcceptAll = () => {
    const updated: Record<string, ZavorthDiffHunkStatus> = {};
    for (const hunk of normalizedHunks) {
      updated[hunk.id] = 'accepted';
    }
    setHunkStatuses(updated);
    onAcceptAll?.();
  };

  const handleRejectAll = () => {
    const updated: Record<string, ZavorthDiffHunkStatus> = {};
    for (const hunk of normalizedHunks) {
      updated[hunk.id] = 'rejected';
    }
    setHunkStatuses(updated);
    onRejectAll?.();
  };

  if (normalizedHunks.length === 0) {
    return (
      <div className="zv-diff-viewer zv-diff-viewer--empty" data-testid="zv-diff-viewer">
        <header className="zv-diff-viewer__header">
          <span className="zv-diff-viewer__filename">📄 {displayFileName}</span>
          <span className={`zv-diff-status-badge zv-diff-status-badge--${effectiveFileStatus}`}>
            {effectiveFileStatus.toUpperCase()}
          </span>
        </header>
        <div className="zv-diff-viewer__empty-message">No changes detected</div>
      </div>
    );
  }

  return (
    <div
      className={`zv-diff-viewer zv-diff-viewer--${activeViewMode}`}
      data-testid="zv-diff-viewer"
      data-view-mode={activeViewMode}
      data-file-status={effectiveFileStatus}
    >
      {/* Diff Header */}
      <header className="zv-diff-viewer__header">
        <div className="zv-diff-viewer__file-info">
          <span className="zv-diff-icon">📄</span>
          <strong className="zv-diff-viewer__filename" title={displayFileName}>
            {displayFileName}
          </strong>
          {oldPath && oldPath !== displayFileName ? (
            <span className="zv-diff-viewer__oldpath" title={oldPath}>
              (was {oldPath})
            </span>
          ) : null}
          <span className={`zv-diff-status-badge zv-diff-status-badge--${effectiveFileStatus}`}>
            {effectiveFileStatus.toUpperCase()}
          </span>
          <div className="zv-diff-stats">
            <span className="zv-diff-stat zv-diff-stat--added">+{addedCount}</span>
            <span className="zv-diff-stat zv-diff-stat--deleted">-{deletedCount}</span>
          </div>
        </div>

        <div className="zv-diff-viewer__header-actions">
          {/* View Mode Switcher */}
          <div className="zv-diff-view-mode-toggle" role="group" aria-label="Diff view mode">
            <button
              type="button"
              className={`zv-btn zv-btn--xs ${activeViewMode === 'unified' ? 'zv-btn--primary' : 'zv-btn--ghost'}`}
              onClick={() => handleModeToggle('unified')}
              aria-pressed={activeViewMode === 'unified'}
            >
              Unified
            </button>
            <button
              type="button"
              className={`zv-btn zv-btn--xs ${activeViewMode === 'split' ? 'zv-btn--primary' : 'zv-btn--ghost'}`}
              onClick={() => handleModeToggle('split')}
              aria-pressed={activeViewMode === 'split'}
            >
              Split
            </button>
          </div>

          {/* Batch Actions */}
          {allowHunkActions ? (
            <div className="zv-diff-batch-actions">
              <button
                type="button"
                className="zv-btn zv-btn--xs zv-btn--success"
                onClick={handleAcceptAll}
                title="Accept all hunks"
              >
                ✓ Accept All
              </button>
              <button
                type="button"
                className="zv-btn zv-btn--xs zv-btn--danger"
                onClick={handleRejectAll}
                title="Reject all hunks"
              >
                ✕ Reject All
              </button>
            </div>
          ) : null}
        </div>
      </header>

      {/* Diff Body with Hunks */}
      <div className="zv-diff-viewer__body">
        {normalizedHunks.map((hunk, hunkIdx) => {
          const hunkStatus = hunkStatuses[hunk.id] || hunk.status || 'pending';

          return (
            <section
              key={hunk.id || hunkIdx}
              className={`zv-diff-hunk zv-diff-hunk--${hunkStatus}`}
              data-hunk-id={hunk.id}
              data-hunk-status={hunkStatus}
            >
              {/* Hunk Header */}
              <div className="zv-diff-hunk__header">
                <div className="zv-diff-hunk__meta">
                  <span className="zv-diff-hunk__index-badge">Hunk {hunkIdx + 1}</span>
                  <code className="zv-diff-hunk__range">{hunk.header}</code>
                  {hunkStatus !== 'pending' ? (
                    <span className={`zv-hunk-status-badge zv-hunk-status-badge--${hunkStatus}`}>
                      {hunkStatus === 'accepted' ? '✓ Accepted' : '✕ Rejected'}
                    </span>
                  ) : null}
                </div>

                {allowHunkActions ? (
                  <div className="zv-diff-hunk__actions">
                    <button
                      type="button"
                      className={`zv-btn zv-btn--xs ${hunkStatus === 'accepted' ? 'zv-btn--success' : 'zv-btn--ghost'}`}
                      onClick={() => handleHunkStatusChange(hunk.id, 'accepted')}
                      title="Accept this hunk"
                    >
                      ✓ Accept
                    </button>
                    <button
                      type="button"
                      className={`zv-btn zv-btn--xs ${hunkStatus === 'rejected' ? 'zv-btn--danger' : 'zv-btn--ghost'}`}
                      onClick={() => handleHunkStatusChange(hunk.id, 'rejected')}
                      title="Reject this hunk"
                    >
                      ✕ Reject
                    </button>
                  </div>
                ) : null}
              </div>

              {/* Hunk Lines Rendering */}
              {activeViewMode === 'unified' ? (
                /* Unified View */
                <div className="zv-diff-table zv-diff-table--unified">
                  {hunk.changes.map((change, lineIdx) => {
                    const isAdd = change.type === 'add';
                    const isDelete = change.type === 'delete';
                    const marker = isAdd ? '+' : isDelete ? '-' : ' ';

                    return (
                      <div
                        key={lineIdx}
                        className={`zv-diff-row ${
                          isAdd
                            ? 'zv-diff-row--add zv-diff-line--add'
                            : isDelete
                            ? 'zv-diff-row--delete zv-diff-line--delete'
                            : 'zv-diff-row--context zv-diff-line--context'
                        }`}
                      >
                        <span className="zv-diff-line-no zv-diff-line-no--old">
                          {change.oldLineNumber !== undefined ? change.oldLineNumber : ''}
                        </span>
                        <span className="zv-diff-line-no zv-diff-line-no--new">
                          {change.newLineNumber !== undefined ? change.newLineNumber : ''}
                        </span>
                        <span className="zv-diff-marker">{marker}</span>
                        <span className="zv-diff-content">
                          <code>{change.content || ' '}</code>
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                /* Split (Side-by-Side) View */
                <div className="zv-diff-table zv-diff-table--split">
                  {hunk.changes.map((change, lineIdx) => {
                    const isAdd = change.type === 'add';
                    const isDelete = change.type === 'delete';

                    return (
                      <div
                        key={lineIdx}
                        className={`zv-diff-split-row ${
                          isAdd
                            ? 'zv-diff-split-row--add'
                            : isDelete
                            ? 'zv-diff-split-row--delete'
                            : 'zv-diff-split-row--context'
                        }`}
                      >
                        {/* Left Side (Old) */}
                        <div
                          className={`zv-diff-split-side zv-diff-split-side--old ${
                            isDelete ? 'zv-diff-row--delete zv-diff-line--delete' : isAdd ? 'zv-diff-split-side--empty' : ''
                          }`}
                        >
                          <span className="zv-diff-line-no zv-diff-line-no--old">
                            {!isAdd && change.oldLineNumber !== undefined ? change.oldLineNumber : ''}
                          </span>
                          <span className="zv-diff-marker">{isDelete ? '-' : !isAdd ? ' ' : ''}</span>
                          <span className="zv-diff-content">
                            <code>{!isAdd ? change.content || ' ' : ''}</code>
                          </span>
                        </div>

                        {/* Right Side (New) */}
                        <div
                          className={`zv-diff-split-side zv-diff-split-side--new ${
                            isAdd ? 'zv-diff-row--add zv-diff-line--add' : isDelete ? 'zv-diff-split-side--empty' : ''
                          }`}
                        >
                          <span className="zv-diff-line-no zv-diff-line-no--new">
                            {!isDelete && change.newLineNumber !== undefined ? change.newLineNumber : ''}
                          </span>
                          <span className="zv-diff-marker">{isAdd ? '+' : !isDelete ? ' ' : ''}</span>
                          <span className="zv-diff-content">
                            <code>{!isDelete ? change.content || ' ' : ''}</code>
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
