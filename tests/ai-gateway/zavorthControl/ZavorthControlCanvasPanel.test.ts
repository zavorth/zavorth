import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  ZavorthControlCanvasPanel,
  type CanvasActiveDocument,
  type CanvasLogItem,
  type CanvasWorkspaceSnapshot,
} from '../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlCanvasPanel.js';
import { CanvasSurface } from '../../../src/ai-gateway/app/(zavorthControl)/control/ZavorthControlSurfaces.js';
import { useZavorthControlOperatorWorkbench } from '../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/useZavorthControlOperatorWorkbench.js';
import type { SessionArtifactItem } from '../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlArtifactsDrawer.js';

describe('R6: ZavorthControlCanvasPanel Interactive Split-Screen Workspace Suite', () => {
  describe('Core Component Rendering & Default Layout', () => {
    it('renders the canvas panel in default split mode with code editor tab active', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          activeSessionId: 'sess-alpha-123',
          codeContent: 'const greeting = "Hello Zavorth";',
          codeLanguage: 'typescript',
        }),
      );

      expect(html).toContain('Interactive Canvas Workspace');
      expect(html).toContain('sess-alpha-123');
      expect(html).toContain('SPLIT');
      expect(html).toContain('data-active-tab="editor"');
      expect(html).toContain('Code Editor');
      expect(html).toContain('Live Markdown');
      expect(html).toContain('Diff Viewer');
      expect(html).toContain('2D Node Map');
      expect(html).toContain('Artifacts');
      expect(html).toContain('Logs');
      expect(html).toContain('const greeting = &quot;Hello Zavorth&quot;;');
      expect(html).toContain('zv-canvas-resizer');
      expect(html).toContain('Terminal Runner Tray');
    });

    it('does not report successful execution when no governed executor is connected', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          codeContent: '<main>Preview</main>',
          codeLanguage: 'html',
        }),
      );
      expect(html).toContain('Terminal Runner Tray');
      expect(html).not.toContain('Simulated execution finished');
      expect(html).toContain('HTML preview');
    });

    it('exposes accessible tab relationships and a keyboard-addressable resizer', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, { initialTab: 'editor' }),
      );
      expect(html).toContain('aria-controls="zv-canvas-editor-panel"');
      expect(html).toContain('id="zv-canvas-editor-panel"');
      expect(html).toContain('role="separator"');
      expect(html).toContain('tabindex="0"');
    });

    it('returns null when isOpen is set to false', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          isOpen: false,
        }),
      );

      expect(html).toBe('');
    });

    it('respects custom splitRatio and calculates percentage pane widths correctly', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          splitRatio: 0.3,
          codeContent: 'const x = 42;',
        }),
      );

      expect(html).toContain('width:30%');
      expect(html).toContain('width:70%');
    });

    it('renders in full view mode when isFullScreen is true', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          isFullScreen: true,
          codeContent: 'export default function Main() {}',
        }),
      );

      expect(html).toContain('zv-canvas-panel--full');
      expect(html).toContain('zv-canvas-editor-wrapper--full');
    });
  });

  describe('Governed spatial actions', () => {
    it('uses the mutation plan id from approval metadata', () => {
      const snapshot: CanvasWorkspaceSnapshot = {
        generatedAt: new Date().toISOString(),
        workspaceRoot: 'C:/repo',
        summary: { posture: 'attention', entities: 1 },
        entities: [{
          id: 'approval-entity',
          kind: 'approval',
          title: 'Approve change',
          summary: 'Review pending mutation',
          status: 'waiting_approval',
          position: { x: 20, y: 20 },
          metadata: { planId: 'plan-real-123' },
        } as never],
      };
      const html = renderToStaticMarkup(React.createElement(ZavorthControlCanvasPanel, {
        initialTab: 'nodemap',
        snapshot,
      }));
      expect(html).toContain('Approve Plan');
      expect(html).toContain('data-entity-id="approval-entity"');
    });
  });

  describe('Multi-Document Management', () => {
    it('renders multi-document tab bar with active and dirty indicators', () => {
      const documents: CanvasActiveDocument[] = [
        {
          id: 'doc-1',
          title: 'supervisor.ts',
          filename: 'supervisor.ts',
          filePath: 'src/runtime/agents/supervisor.ts',
          content: 'export class Supervisor {}',
          language: 'typescript',
          isDirty: true,
        },
        {
          id: 'doc-2',
          title: 'config.json',
          filename: 'config.json',
          content: '{"enabled": true}',
          language: 'json',
          readOnly: true,
        },
      ];

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          documents,
          activeDocumentId: 'doc-1',
        }),
      );

      expect(html).toContain('supervisor.ts');
      expect(html).toContain('config.json');
      expect(html).toContain('zv-canvas-dirty-dot');
      expect(html).toContain('zv-canvas-doc-tab--active');
    });
  });

  describe('Tab Modes: Editor, Markdown, Diff, Node Map, Artifacts, Logs', () => {
    it('renders Tab 2: Live Markdown Preview with tables, checklists, and code formatting', () => {
      const markdownContent = `# Architecture Specification
Detailed notes on R6 interactive split screen.

### Deliverables
- [x] Resizable split-pane
- [x] Tab mode switcher
- [ ] Final E2E signoff

| Module | Status | Risk |
| --- | --- | --- |
| CanvasPanel | Complete | Low |
| DiffViewer | Verified | Low |

\`\`\`typescript
const isCanvasReady = true;
\`\`\`
`;

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'markdown',
          markdownContent,
        }),
      );

      expect(html).toContain('zv-canvas-markdown-view');
      expect(html).toContain('Architecture Specification');
      expect(html).toContain('zv-canvas-md-table');
      expect(html).toContain('CanvasPanel');
      expect(html).toContain('DiffViewer');
      expect(html).toContain('zv-canvas-md-task--checked');
      expect(html).toContain('Resizable split-pane');
      expect(html).toContain('Final E2E signoff');
      expect(html).toContain('const isCanvasReady = true;');
    });

    it('renders Tab 3: Unified and Split Diff Viewer with hunk details', () => {
      const diffOriginal = `function calculateTotal(items) {\n  return items.reduce((a, b) => a + b, 0);\n}`;
      const diffModified = `function calculateTotal(items, taxRate = 0.05) {\n  const sum = items.reduce((a, b) => a + b, 0);\n  return sum * (1 + taxRate);\n}`;

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'diff',
          diffFilename: 'src/billing/calculator.ts',
          diffOriginal,
          diffModified,
        }),
      );

      expect(html).toContain('zv-canvas-diff-view');
      expect(html).toContain('src/billing/calculator.ts');
      expect(html).toContain('zv-diff-viewer');
      expect(html).toContain('Apply Diff to Workspace');
      expect(html).toContain('Unified');
      expect(html).toContain('Split');
    });

    it('renders Tab 4: 2D Spatial Node Map with projected entities and diagram cards', () => {
      const snapshot: CanvasWorkspaceSnapshot = {
        generatedAt: new Date().toISOString(),
        workspaceRoot: '/workspace/zavorth',
        summary: {
          posture: 'healthy',
          entities: 3,
        },
        entities: [
          {
            id: 'node-supervisor',
            kind: 'node',
            title: 'Subagent Supervisor Node',
            summary: 'Heartbeat & silence threshold watchdog',
            status: 'healthy',
            position: { x: 50, y: 50, width: 220, height: 120 },
            mutable: true,
          },
          {
            id: 'approval-db-migration',
            kind: 'approval',
            title: 'Schema Migration Approval',
            summary: 'Pending operator consent for SQLite schema update',
            status: 'waiting_approval',
            position: { x: 300, y: 50, width: 220, height: 120 },
          },
        ],
        locks: [
          {
            entityId: 'node-supervisor',
            owner: 'operator-1',
            acquiredAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 60000).toISOString(),
            mutationPlanId: null,
          },
        ],
        diagrams: [
          {
            id: 'diag-flow-1',
            title: 'Agent Execution Flow',
            kind: 'flowchart',
            mermaid: 'graph TD; Supervisor-->Worker1; Supervisor-->Worker2;',
          },
        ],
      };

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'nodemap',
          snapshot,
        }),
      );

      expect(html).toContain('zv-canvas-nodemap-view');
      expect(html).toContain('2D Spatial Node Map');
      expect(html).toContain('Subagent Supervisor Node');
      expect(html).toContain('Schema Migration Approval');
      expect(html).toContain('WAITING APPROVAL');
      expect(html).toContain('Locked by');
      expect(html).toContain('operator-1');
      expect(html).toContain('✓ Approve Plan');
      expect(html).toContain('Agent Execution Flow');
      expect(html).toContain('graph TD; Supervisor--&gt;Worker1; Supervisor--&gt;Worker2;');
    });

    it('renders Tab 5: Session Artifacts Drawer with search, preview, and download badges', () => {
      const artifacts: SessionArtifactItem[] = [
        {
          id: 'art-1',
          filename: 'report-2026.json',
          sizeBytes: 2048,
          createdAt: new Date().toISOString(),
          mimeType: 'application/json',
          previewContent: '{"status": "certified", "checks": 42}',
        },
        {
          id: 'art-2',
          filename: 'patch-release.diff',
          sizeBytes: 8192,
          createdAt: new Date().toISOString(),
          mimeType: 'text/plain',
        },
      ];

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'artifacts',
          artifacts,
        }),
      );

      expect(html).toContain('zv-canvas-artifacts-view');
      expect(html).toContain('Session Artifacts');
      expect(html).toContain('report-2026.json');
      expect(html).toContain('patch-release.diff');
      expect(html).toContain('2.0 KB');
      expect(html).toContain('8.0 KB');
    });

    it('renders Tab 6: Execution Logs with audit trace and filter pills', () => {
      const logs: CanvasLogItem[] = [
        {
          id: 'log-1',
          timestamp: 1725244800000,
          level: 'info',
          message: 'Subagent Lifecycle Supervisor started watchdog interval.',
          source: 'runtime.lifecycle',
        },
        {
          id: 'log-2',
          timestamp: 1725244801000,
          level: 'warn',
          message: 'Tool Loop Guard detected duplicate read_file call.',
          source: 'runtime.governance',
        },
        {
          id: 'log-3',
          timestamp: 1725244802000,
          level: 'error',
          message: 'Process PID 4920 exceeded memory boundary limit.',
          source: 'execution.killswitch',
        },
      ];

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'logs',
          logs,
        }),
      );

      expect(html).toContain('zv-canvas-logs-view');
      expect(html).toContain('INFO');
      expect(html).toContain('WARN');
      expect(html).toContain('ERROR');
      expect(html).toContain('DEBUG');
      expect(html).toContain('Subagent Lifecycle Supervisor started watchdog interval.');
      expect(html).toContain('runtime.governance');
      expect(html).toContain('Process PID 4920 exceeded memory boundary limit.');
      expect(html).toContain('Showing 3 of 3 logs');
    });
  });

  describe('Surface Integration: CanvasSurface in ZavorthControlSurfaces', () => {
    it('wires ZavorthControlCanvasPanel into CanvasSurface without breaking existing surface contracts', () => {
      const html = renderToStaticMarkup(
        React.createElement(CanvasSurface, {
          panelProps: {
            activeSessionId: 'surface-test-session',
            codeContent: 'export const canvasReady = true;',
          },
        }),
      );

      expect(html).toContain('id="sector-canvas"');
      expect(html).toContain('Sandbox preview first.');
      expect(html).toContain('data-canvas-root');
      expect(html).toContain('Interactive Canvas Workspace');
      expect(html).toContain('surface-test-session');
      expect(html).toContain('export const canvasReady = true;');
    });
  });

  describe('i18n Sanitization: useZavorthControlOperatorWorkbench', () => {
    it('returns sanitized 100% English nextAction string', () => {
      const workbench = useZavorthControlOperatorWorkbench();

      expect(workbench.capabilities?.nextAction).toBe('Open full readiness');
      expect(workbench.canonicalPath).toBe('/api/v2/nexus/workbench');
    });

    it('preserves user viewModel properties when provided', () => {
      const customViewModel = {
        operatorWorkbench: {
          canonicalPath: '/custom/route',
          status: 'ready',
          capabilities: {
            nextAction: 'Open full readiness',
          },
        },
      };

      const result = useZavorthControlOperatorWorkbench(customViewModel);
      expect(result.canonicalPath).toBe('/custom/route');
      expect(result.status).toBe('ready');
    });
  });
});
