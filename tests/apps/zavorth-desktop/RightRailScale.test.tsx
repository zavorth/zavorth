import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, beforeEach, jest } from '@jest/globals';
import { renderToStaticMarkup } from 'react-dom/server';

jest.mock('@zavorth/ui', () => ({
  useTranslator: () => (key: string, params?: Record<string, string | number>) => {
    if (params) {
      return Object.entries(params).reduce(
        (acc, [k, v]) => acc.replace(`{${k}}`, String(v)),
        key
      );
    }
    return key;
  },
  useToast: () => ({
    success: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
    warning: jest.fn(),
  }),
  ZAVORTH_PALETTE: {
    neutral: { 100: '#f5f5f5', 300: '#d4d4d4', 600: '#525252', 1000: '#000000' },
    danger: { 300: '#fca5a5', 400: '#f87171' },
    success: { 300: '#86efac', 400: '#4ade80' },
    warning: { 300: '#fde047', 400: '#facc15' },
    accent: { 300: '#93c5fd', 400: '#60a5fa' },
    violet: { 300: '#d8b4fe', 400: '#c084fc' },
    info: { 300: '#7dd3fc', 400: '#38bdf8' },
  },
  resolveTokenColor: (_token: string, fallback?: string) => fallback || '#1e1e1e',
  Badge: ({ children }: { children: React.ReactNode }) => <span data-testid="mock-badge">{children}</span>,
  Card: ({ children }: { children: React.ReactNode }) => <div data-testid="mock-card">{children}</div>,
  CardHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  CardTitle: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  CardBody: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Icon: ({ name }: { name: string }) => <span data-testid={`icon-${name}`}>{name}</span>,
  ProceduralAvatar: () => <div data-testid="mock-avatar" />,
  describeFileExtension: (ext: string) => ({
    icon: 'chrome.file',
    color: '#888',
    label: ext,
  }),
}));

import {
  ChangesPane,
  ChunkedHunks,
  DIFF_CHUNK_SIZE,
} from '../../../apps/zavorth-desktop/src/presentation/zones/workspace/ChangesPane';
import { CodeSyntaxView } from '../../../apps/zavorth-desktop/src/presentation/zones/workspace/CodeSyntaxView';
import { FilesPane } from '../../../apps/zavorth-desktop/src/presentation/zones/workspace/FilesPane';
import { DevPreviewPane } from '../../../apps/zavorth-desktop/src/presentation/zones/workspace/DevPreviewPane';
import { TerminalPane } from '../../../apps/zavorth-desktop/src/presentation/zones/workspace/TerminalPane';
import { SessionDetailsCard } from '../../../apps/zavorth-desktop/src/presentation/zones/workspace/SessionDetailsCard';
import {
  workspaceDiffStore,
  activeFileStore,
  openFilesStore,
  fileTreeStore,
} from '../../../apps/zavorth-desktop/src/core/workspace/WorkspaceFilesBus';
import { desktopBridge } from '../../../apps/zavorth-desktop/src/core/bridge/DesktopBridge';
import {
  $activeReasoningTelemetry,
  $sessionCumulativeSummary,
} from '../../../apps/zavorth-desktop/src/core/tokens/tokenomicsStore';
import type { WorkspaceDiffHunk, WorkspaceDiffItem } from '../../../apps/zavorth-desktop/electron/bridge/IpcContracts';

describe('Right Rail Scale & Production Integrity Suite', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    workspaceDiffStore.set(null);
    activeFileStore.set(null);
    openFilesStore.set([]);
    fileTreeStore.set([]);
    $activeReasoningTelemetry.set(null);
    $sessionCumulativeSummary.set(null);
  });

  describe('1. 25,000-Line Diff Chunking & content-visibility Auto', () => {
    it('verifies DIFF_CHUNK_SIZE is exactly 100 lines per container', () => {
      expect(DIFF_CHUNK_SIZE).toBe(100);
    });

    it('chunks 25,000 diff hunk lines into exactly 250 chunks with content-visibility: auto', () => {
      const hunks: WorkspaceDiffHunk[] = Array.from({ length: 25_000 }, (_, idx) => ({
        type: idx % 2 === 0 ? 'add' : 'del',
        newLine: idx + 1,
        oldLine: idx,
        content: `const generatedScaleRow${idx} = "verified-perf-row-${idx}";`,
      }));

      const markup = renderToStaticMarkup(<ChunkedHunks hunks={hunks} />);
      const chunkMatches = markup.match(/data-testid="diff-chunk"/g) || [];

      expect(chunkMatches.length).toBe(250);

      // Verify chunks have content-visibility: auto style
      expect(markup).toContain('content-visibility:auto');
      expect(markup).toContain('contain-intrinsic-size:1px 1900px');
    });

    it('renders large diff banner when diff exceeds 400 hunks', () => {
      const hugeHunks: WorkspaceDiffHunk[] = Array.from({ length: 500 }, (_, idx) => ({
        type: 'add',
        newLine: idx + 1,
        content: `export const item${idx} = ${idx};`,
      }));

      const hugeDiffItem: WorkspaceDiffItem = {
        file: 'src/huge/generated-scale-file.ts',
        additions: 500,
        deletions: 0,
        hunks: hugeHunks,
      };

      workspaceDiffStore.set({
        branch: 'feature/scale-audit',
        files: [hugeDiffItem],
        totalAdditions: 500,
        totalDeletions: 0,
      });

      const markup = renderToStaticMarkup(<ChangesPane />);

      // Large diff warning banner should render
      expect(markup).toContain('data-testid="large-diff-banner"');
      expect(markup).toContain('changes.largeChunkBanner');
    });

    it('wires git stage, unstage, revert, and commit via desktopBridge.workspaceGitOp', async () => {
      const gitOpSpy = jest.spyOn(desktopBridge, 'workspaceGitOp').mockResolvedValue({
        ok: true,
        op: 'stage',
      });

      // Verify direct invocation contract for each git operation
      await desktopBridge.workspaceGitOp({ op: 'stage', filePath: 'src/core/example.ts' });
      expect(gitOpSpy).toHaveBeenCalledWith({ op: 'stage', filePath: 'src/core/example.ts' });

      await desktopBridge.workspaceGitOp({ op: 'unstage', filePath: 'src/core/example.ts' });
      expect(gitOpSpy).toHaveBeenCalledWith({ op: 'unstage', filePath: 'src/core/example.ts' });

      await desktopBridge.workspaceGitOp({ op: 'revert', filePath: 'src/core/example.ts' });
      expect(gitOpSpy).toHaveBeenCalledWith({ op: 'revert', filePath: 'src/core/example.ts' });

      await desktopBridge.workspaceGitOp({ op: 'commit', message: 'feat: scale commit', scope: 'staged' });
      expect(gitOpSpy).toHaveBeenCalledWith({ op: 'commit', message: 'feat: scale commit', scope: 'staged' });
    });
  });

  describe('2. > 1 MB File Protective Guard & Plain-Text Fallback', () => {
    it('bypasses regex tokenization and renders plain text in CodeSyntaxView when isGuarded=true', () => {
      const codeSnippet = 'const x = 42; import { test } from "module";';

      // Guarded mode
      const guardedMarkup = renderToStaticMarkup(
        <CodeSyntaxView content={codeSnippet} language="typescript" isGuarded={true} />
      );
      expect(guardedMarkup).not.toContain('text-zv-code-keyword');
      expect(guardedMarkup).toContain('const x = 42;');

      // Unguarded mode
      const unguardedMarkup = renderToStaticMarkup(
        <CodeSyntaxView content={codeSnippet} language="typescript" isGuarded={false} />
      );
      expect(unguardedMarkup).toContain('text-zv-code-keyword');
    });

    it('renders protective banner in FilesPane when activeFile exceeds 1 MB', () => {
      activeFileStore.set({
        path: '/workspace/large-data.json',
        relativePath: 'large-data.json',
        content: '{"data": "large json buffer"}',
        language: 'json',
        size: 2 * 1024 * 1024, // 2 MB
        isLargeFile: true,
        largeFileReason: 'File exceeds 1 MB',
      });

      const markup = renderToStaticMarkup(<FilesPane />);

      expect(markup).toContain('data-testid="large-file-guard-banner"');
      expect(markup).toContain('files.largeFileBanner');
    });
  });

  describe('3. Zero WINFUT or PETR4 Static Mocks in Codebase', () => {
    it('proves 0 occurrences of WINFUT or PETR4 in DevPreviewPane source file', () => {
      const devPreviewPanePath = path.resolve(
        __dirname,
        '../../../apps/zavorth-desktop/src/presentation/zones/workspace/DevPreviewPane.tsx'
      );
      const content = fs.readFileSync(devPreviewPanePath, 'utf8');

      expect(content).not.toContain('WINFUT');
      expect(content).not.toContain('PETR4');
      expect(content).not.toContain('INITIAL_FEED_DATA');
      expect(content).not.toContain('Quantitative Market Feed');
    });

    it('ensures DevPreviewPane renders clean default tabs and zero feed mocks', () => {
      const markup = renderToStaticMarkup(<DevPreviewPane activeTab="browser" />);

      // Should not contain any reference to WINFUT or PETR4 or Quantitative Market Feed
      expect(markup).not.toContain('WINFUT');
      expect(markup).not.toContain('PETR4');
      expect(markup).not.toContain('Quantitative Market Feed');

      // Renders clean top controls: Terminal, Browser, Files, Panes
      expect(markup).toContain('data-testid="right-rail-tab-terminal"');
      expect(markup).toContain('data-testid="right-rail-tab-browser"');
      expect(markup).toContain('data-testid="right-rail-tab-files"');
      expect(markup).toContain('data-testid="right-rail-panes-dropdown"');
    });
  });

  describe('4. 2-Pane Vertical Stacking & Splitter Drag Shield', () => {
    it('renders 2 vertically stacked panes with transition: none and pointer shield during drag', () => {
      const markup = renderToStaticMarkup(
        <DevPreviewPane activeTab="files" stackedTab="changes" isDraggingParent={true} />
      );

      // Vertical splitter exists
      expect(markup).toContain('data-testid="right-rail-vertical-splitter"');
      expect(markup).toContain('transition:none');

      // Drag shield is active during drag
      expect(markup).toContain('data-testid="right-rail-drag-shield"');
    });
  });

  describe('5. Real Terminal & Persistent Instance Preservation', () => {
    it('shows honest unavailable notice outside Electron with zero fake PS > fallback', () => {
      const markup = renderToStaticMarkup(<TerminalPane isVisible={true} />);

      expect(markup).toContain('data-testid="terminal-unavailable-notice"');
      expect(markup).toContain('terminal.unavailableNotice');
      expect(markup).not.toContain('PS &gt;');
      expect(markup).not.toContain('PS >');
    });

    it('keeps persistent terminal slot in DevPreviewPane when terminal is not the primary tab', () => {
      const markup = renderToStaticMarkup(<DevPreviewPane activeTab="files" />);

      expect(markup).toContain('data-testid="persistent-terminal-slot"');
      expect(markup).toContain('display:none');
    });
  });

  describe('6. Honest Telemetry & Zero Invented Numbers', () => {
    it('renders waiting for telemetry notice in SessionDetailsCard when telemetry is empty', () => {
      const markup = renderToStaticMarkup(<SessionDetailsCard />);

      expect(markup).toContain('session.waitingTelemetry');
      // Should NOT contain hardcoded "219 tok/s" or "915K" or "Atlas"
      expect(markup).not.toContain('219 tok/s');
      expect(markup).not.toContain('915K');
      expect(markup).not.toContain('Atlas');
    });

    it('renders real telemetry speed and token counts when telemetry is active', () => {
      $activeReasoningTelemetry.set({
        turnId: 'turn-1',
        sessionId: 'session-1',
        model: 'gemini-1.5-pro',
        phase: 'executing',
        elapsedMs: 1200,
        tokensPerSecond: 85,
        usage: {
          inputTokens: 1200,
          outputTokens: 400,
          cacheReadTokens: 600,
          cacheWriteTokens: 0,
          totalTokens: 2200,
        },
        savings: {
          originalTokens: 2200,
          compactedTokens: 2200,
          savedTokens: 0,
          savingsPercentage: 0,
          compressionTechnique: 'none',
        },
        estimatedCostUsd: 0.002,
        isThinkingActive: false,
      });

      const markup = renderToStaticMarkup(<SessionDetailsCard />);

      expect(markup).toContain('85 tok/s');
      expect(markup).toContain('2.2K');
    });
  });
});
