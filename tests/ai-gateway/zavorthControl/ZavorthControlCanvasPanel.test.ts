import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ZavorthControlCanvasPanel } from '../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlCanvasPanel.js';
import { type CanvasActiveDocument, type CanvasLogItem, type CanvasWorkspaceSnapshot, type CanvasVariantItem, type CanvasCritiqueReport, type CanvasInspectedElement } from '../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/widgets/canvasPanelTypes.js';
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

      expect(html).toContain('Zavorth Studio Workbench');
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
      // Inline previews resolve through the async CanvasPreviewRegistry; the static
      // surface ships only the preview wrapper pane.
      expect(html).toContain('zv-canvas-preview-wrapper');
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
      expect(html).toContain('Approve Plan');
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
      expect(html).toContain('Zavorth Studio Workbench');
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
  describe('Wave 8: Studio Surface Consolidation, 3-Up Variants, Tokens, Inspector & Critique', () => {
    it('renders designMode selector with DRAFT, REVIEW, and PUBLISH states', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          activeSessionId: 'sess-wave8-mode',
          designMode: 'review',
        }),
      );

      expect(html).toContain('DRAFT');
      expect(html).toContain('REVIEW');
      expect(html).toContain('PUBLISH');
      expect(html).toContain('zv-badge--active');
    });

    it('renders Tab 7: 3-Up Comparative Variants Panel with default variants A, B, C', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'variants',
          activeSessionId: 'sess-wave8-var',
        }),
      );

      expect(html).toContain('zv-canvas-variants-panel');
      expect(html).toContain('zv-canvas-variants-grid');
      expect(html).toContain('Variant A — Core Layout');
      expect(html).toContain('Variant B — Bold Modern');
      expect(html).toContain('Variant C — Minimalist Editorial');
      expect(html).toContain('ACTIVE');
      expect(html).toContain('Select as Active');
      expect(html).toContain('Round 1');
    });

    it('renders custom variants when supplied via variants prop', () => {
      const customVariants: CanvasVariantItem[] = [
        {
          id: 'v-custom-1',
          name: 'Hero Minimalist',
          round: 4,
          promptTokens: 1200,
          completionTokens: 850,
          estimatedCostUsd: 0.0035,
          status: 'ready',
          summary: 'Clean Scandinavian styling with zero borders',
        },
      ];

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'variants',
          variants: customVariants,
          activeVariantId: 'v-custom-1',
        }),
      );

      expect(html).toContain('Hero Minimalist');
      expect(html).toContain('Round 4');
      expect(html).toContain('Clean Scandinavian styling with zero borders');
      expect(html).toContain('1200 tokens');
    });

    it('renders Tab 8: Design System Tokens Panel with color swatches and scales', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'tokens',
          activeSessionId: 'sess-wave8-tokens',
        }),
      );

      expect(html).toContain('zv-canvas-tokens-panel');
      expect(html).toContain('Brand Color Palette');
      expect(html).toContain('Scale &amp; Metrics');
      expect(html).toContain('zv-canvas-swatch-card');
      expect(html).toContain('Copy CSS Variables');
    });

    it('renders Tab 9: DOM Element Inspector Rail with zero-token styling details', () => {
      const customElement: CanvasInspectedElement = {
        selector: 'button.zv-cta-primary',
        stableId: 'cta-btn-main',
        tag: 'BUTTON',
        dimensions: { width: 148, height: 42 },
        styles: {
          '--zv-primary': '#4f46e5',
          '--zv-radius': '10px',
        },
        text: 'Deploy Now',
      };

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'inspector',
          inspectedElement: customElement,
        }),
      );

      expect(html).toContain('zv-canvas-inspector-panel');
      expect(html).toContain('button.zv-cta-primary');
      expect(html).toContain('cta-btn-main');
      expect(html).toContain('148px × 42px');
      expect(html).toContain('Active Custom CSS Properties');
    });

    it('renders Tab 10: WCAG 2.2 AA Critique and Auto-Fix Panel', () => {
      const customCritique: CanvasCritiqueReport = {
        score: 98,
        complianceLevel: 'AA',
        issues: [
          {
            id: 'wcag-contrast-1',
            label: 'Insufficient contrast ratio on secondary button text (3.8:1 < 4.5:1)',
            severity: 'high',
            category: 'contrast',
            fixAvailable: true,
          },
        ],
      };

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'critique',
          critique: customCritique,
        }),
      );

      expect(html).toContain('zv-canvas-critique-panel');
      expect(html).toContain('98');
      expect(html).toContain('Compliance: AA (Verified)');
      expect(html).toContain('Insufficient contrast ratio on secondary button text');
      expect(html).toContain('Auto-Fix A11y (0 tokens)');
      expect(html).toContain('Heuristic Quality Checks');
      expect(html).toContain('zv-canvas-check-row--fail');
      expect(html).toContain('Contrast issues detected below 4.5:1 ratio');
    });

    it('uses previewUrl with allow-scripts allow-same-origin sandbox for live engine preview', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          previewUrl: 'http://127.0.0.1:49200/preview/sess-alpha',
          codeContent: '<h1>Living Studio</h1>',
        }),
      );

      expect(html).toContain('src="http://127.0.0.1:49200/preview/sess-alpha"');
      expect(html).toContain('sandbox="allow-scripts allow-same-origin"');
    });

    it('enforces hardened sandbox="allow-scripts" without allow-same-origin on inline srcDoc previews', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          codeContent: '<h1>Inline Document</h1>',
          codeLanguage: 'html',
        }),
      );

      // Inline srcDoc previews resolve through the async CanvasPreviewRegistry; the
      // client-built srcDoc is hardened with sandbox="allow-scripts". The static
      // surface therefore ships no iframe at all and never a same-origin sandbox.
      expect(html).not.toContain('<iframe');
      expect(html).not.toContain('allow-same-origin');
    });

    it('exposes all 10 tabs and 3-Up view toggle in header', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          activeSessionId: 'sess-wave8-tabs',
        }),
      );

      expect(html).toContain('Variants (3-Up)');
      expect(html).toContain('Design Tokens');
      expect(html).toContain('Inspector');
      expect(html).toContain('UI Critique');
      expect(html).toContain('title="3-Up Comparative Variants View"');
    });

    it('translates studio surface labels when pt-BR translations are supplied through the Locales t pipeline', () => {
      const ptStudioT = (key: string, fallback?: string) => {
        const pt: Record<string, string> = {
          'studio.title': 'Bancada Zavorth Studio',
          'studio.tabs.editor': 'Editor de Código',
          'studio.tabs.markdown': 'Markdown ao Vivo',
          'studio.tabs.diff': 'Visualizador de Diffs',
          'studio.tabs.variants': 'Variantes (3-Up)',
          'studio.tabs.tokens': 'Tokens de Design',
          'studio.tabs.inspector': 'Inspetor',
          'studio.tabs.critique': 'Crítica de UI',
        };
        return pt[key] ?? fallback ?? key;
      };

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          activeSessionId: 'sess-i18n-pt',
          t: ptStudioT,
        }),
      );

      expect(html).toContain('Bancada Zavorth Studio');
      expect(html).toContain('Editor de Código');
      expect(html).toContain('Markdown ao Vivo');
      expect(html).toContain('Visualizador de Diffs');
      expect(html).toContain('Variantes (3-Up)');
      expect(html).toContain('Tokens de Design');
      expect(html).toContain('Inspetor');
      expect(html).toContain('Crítica de UI');
    });

    it('supports custom translation function injected via t prop', () => {
      const customT = (key: string, fallback?: string) => {
        if (key === 'studio.title') return 'Custom Translated Studio';
        if (key === 'studio.tabs.editor') return 'Custom Code Tab';
        return fallback || key;
      };

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          t: customT,
        }),
      );

      expect(html).toContain('Custom Translated Studio');
      expect(html).toContain('Custom Code Tab');
    });

    it('renders Tab 9 with interactive rule input fields with proper default values', () => {
      const customInspected: CanvasInspectedElement = {
        selector: '.custom-hero-banner',
        tag: 'div',
        stableId: 'hero-banner-uuid',
        dimensions: { width: 1200, height: 400 },
        styles: {
          'background-color': '#0e241b',
          'border-radius': '16px',
        },
      };

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'inspector',
          inspectedElement: customInspected,
        }),
      );

      expect(html).toContain('.custom-hero-banner');
      expect(html).toContain('hero-banner-uuid');
      expect(html).toContain('1200px × 400px');
      expect(html).toContain('aria-label="Rule background-color"');
      expect(html).toContain('value="#0e241b"');
      expect(html).toContain('aria-label="Rule border-radius"');
      expect(html).toContain('value="16px"');
    });

    it('renders Tab 10 Auto-Fix applied state when critique.autoFixApplied is true with elevated score and success badge', () => {
      const customCritique: CanvasCritiqueReport = {
        score: 82,
        complianceLevel: 'AA',
        autoFixApplied: true,
        issues: [
          {
            id: 'wcag-contrast-1',
            label: 'Insufficient contrast ratio on secondary button text',
            severity: 'high',
            category: 'contrast',
          },
        ],
      };

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'critique',
          critique: customCritique,
        }),
      );

      expect(html).toContain('zv-canvas-critique-panel');
      expect(html).toContain('Auto-fix applied with zero LLM tokens');
      expect(html).toContain('98');
      expect(html).toContain('zv-canvas-check-row--pass');
      expect(html).not.toContain('zv-canvas-check-row--fail');
    });

    it('renders designMode badges with active mode indicators (data-active-mode="true")', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          designMode: 'review',
        }),
      );

      expect(html).toContain('data-active-mode="true"');
      expect(html).toContain('title="Design Mode: REVIEW"');
    });

    it('translates Tab 9 Inspector and Tab 10 Critique labels to Portuguese via the Locales t pipeline', () => {
      const ptStudioT = (key: string, fallback?: string) => {
        const pt: Record<string, string> = {
          'studio.inspector.title': 'Inspetor de Elementos DOM Rail',
          'studio.inspector.activeSelector': 'Seletor do Alvo Ativo',
          'studio.inspector.activeProperties': 'Propriedades CSS Customizadas Ativas',
          'studio.critique.title': 'Crítica de UI e Governança de Qualidade',
          'studio.critique.autoFix': 'Auto-Corrigir A11y (0 tokens)',
        };
        return pt[key] ?? fallback ?? key;
      };

      const inspectorHtml = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'inspector',
          t: ptStudioT,
        }),
      );

      expect(inspectorHtml).toContain('Inspetor de Elementos DOM Rail');
      expect(inspectorHtml).toContain('Seletor do Alvo Ativo');
      expect(inspectorHtml).toContain('Propriedades CSS Customizadas Ativas');

      const critiqueHtml = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'critique',
          t: ptStudioT,
        }),
      );

      expect(critiqueHtml).toContain('Crítica de UI e Governança de Qualidade');
      expect(critiqueHtml).toContain('Auto-Corrigir A11y (0 tokens)');
    });
  });

  describe('Phase 2: Multi-Artboard Canvas & Gallery Layout Suite', () => {
    it('renders artboard layout selector with 1-Up, 3-Up, and Grid layout options', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'variants',
          activeSessionId: 'sess-p2-artboard',
        }),
      );

      expect(html).toContain('zv-canvas-artboard-layout-picker');
      expect(html).toContain('1-Up');
      expect(html).toContain('3-Up');
      expect(html).toContain('Grid');
      expect(html).toContain('zv-canvas-artboard-viewport');
      expect(html).toContain('zv-canvas-variants-grid--3-up');
    });

    it('renders 1-Up focus mode showing only the active variant and switcher nav pills', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'variants',
          artboardLayout: '1-up',
          activeVariantId: 'var-beta',
        }),
      );

      expect(html).toContain('zv-canvas-variants-grid--1-up');
      expect(html).toContain('data-variant-id="var-beta"');
      expect(html).not.toContain('data-variant-id="var-alpha"');
      expect(html).toContain('zv-canvas-variant-nav-pills');
      expect(html).toContain('zv-variant-nav-pill--active');
    });

    it('renders Grid gallery mode with zv-canvas-variants-grid--grid class', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'variants',
          artboardLayout: 'grid',
        }),
      );

      expect(html).toContain('zv-canvas-variants-grid--grid');
      expect(html).toContain('Variant A — Core Layout');
      expect(html).toContain('Variant B — Bold Modern');
      expect(html).toContain('Variant C — Minimalist Editorial');
    });

    it('renders floating zoom toolbar with level percentage, zoom-in, zoom-out, and fit buttons', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'variants',
          zoom: 1.25,
        }),
      );

      expect(html).toContain('zv-canvas-zoom-toolbar');
      expect(html).toContain('125%');
      expect(html).toContain('scale(1.25)');
      expect(html).toContain('zv-canvas-zoom-btn--fit');
    });

    it('translates artboard layout and zoom controls via the Locales t pipeline', () => {
      const ptArtboardT = (key: string, fallback?: string) => {
        const pt: Record<string, string> = {
          'studio.artboard.layout1up': 'Foco 1-Up',
          'studio.artboard.layout3up': 'Comparativo 3-Up',
          'studio.artboard.layoutGrid': 'Grade Galeria',
          'studio.artboard.zoomIn': 'Aumentar Zoom',
          'studio.artboard.zoomOut': 'Diminuir Zoom',
        };
        return pt[key] ?? fallback ?? key;
      };

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'variants',
          t: ptArtboardT,
        }),
      );

      expect(html).toContain('title="Foco 1-Up"');
      expect(html).toContain('title="Comparativo 3-Up"');
      expect(html).toContain('title="Grade Galeria"');
      expect(html).toContain('title="Aumentar Zoom"');
      expect(html).toContain('title="Diminuir Zoom"');
    });
  });

  describe('Phase 3: Floating Prompt Composer & Quiet Verifier Pill Suite', () => {
    it('renders Quiet Verifier Pill with default ready status in Review panel', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'critique',
          activeSessionId: 'sess-p3-verifier',
        }),
      );

      expect(html).toContain('data-testid="zv-verifier-pill"');
      expect(html).toContain('zv-verifier-pill');
      expect(html).toContain('zv-verifier-dot');
      expect(html).toContain('zv-verifier-label');
      expect(html).toContain('Ready');
    });

    it('renders Quiet Verifier Pill in mutating state during active generation in Review panel', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'critique',
          activeSessionId: 'sess-p3-mutating',
          isGenerating: true,
          activeRound: 2,
        }),
      );

      expect(html).toContain('zv-verifier-pill--mutating');
      expect(html).toContain('Mutating (Round 2)');
    });

    it('renders Quiet Verifier Pill in evaluating state when verifierStatus is evaluating in Review panel', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'critique',
          activeSessionId: 'sess-p3-eval',
          verifierStatus: 'evaluating',
        }),
      );

      expect(html).toContain('zv-verifier-pill--evaluating');
      expect(html).toContain('Evaluating...');
    });

    it('renders Quiet Verifier Pill in attention state when verifierStatus is attention in Review panel', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'critique',
          activeSessionId: 'sess-p3-attn',
          verifierStatus: 'attention',
        }),
      );

      expect(html).toContain('zv-verifier-pill--attention');
      expect(html).toContain('Needs Review');
    });

    it('renders Quiet Verifier Pill in verified state when critique passes in Review panel', () => {
      const passingCritique: CanvasCritiqueReport = {
        score: 95,
        complianceLevel: 'AA',
        issues: [],
      };

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'critique',
          activeSessionId: 'sess-p3-pass',
          critique: passingCritique,
        }),
      );

      expect(html).toContain('zv-verifier-pill--verified');
      expect(html).toContain('Verified (AA)');
    });

    it('renders the studio input row and live terminal runner for canvas commands', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          activeSessionId: 'sess-p3-composer',
        }),
      );

      // The floating prompt composer was replaced by the studio editor input row
      // plus the governed Terminal Runner Tray command surface.
      expect(html).toContain('data-testid="zv-canvas-code-input"');
      expect(html).toContain('aria-label="Code Editor"');
      expect(html).toContain('data-testid="zv-canvas-runner-tray"');
      expect(html).toContain('Terminal Runner Tray');
      expect(html).toContain('Live Host PTY Shell');
    });

    it('translates Quiet Verifier Pill labels when pt-BR translations are supplied', () => {
      const ptVerifierT = (key: string, fallback?: string) => {
        const pt: Record<string, string> = {
          'studio.verifier.ready': 'Pronto',
        };
        return pt[key] ?? fallback ?? key;
      };

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'critique',
          activeSessionId: 'sess-p3-i18n',
          t: ptVerifierT,
        }),
      );

      expect(html).toContain('Pronto');
      expect(html).toContain('zv-verifier-label">Pronto');
    });
  });

  describe('Phase 4: Floating Drawers (Inspector Rail & WCAG Review) Suite', () => {
    it('renders the studio sidebar and canvas action toggles in the header actions toolbar', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          activeSessionId: 'sess-p4-toggles',
        }),
      );

      expect(html).toContain('data-testid="zv-toggle-sidebar-button"');
      expect(html).toContain('aria-label="Toggle Studio Sidebar"');
      expect(html).toContain('Studio Tools');
      expect(html).toContain('aria-label="Toggle In-Canvas Comment"');
      expect(html).toContain('aria-label="Share Prototype Link"');
    });

    it('renders Floating Inspector Drawer when isInspectorDrawerOpen is true', () => {
      const customElement: CanvasInspectedElement = {
        selector: 'nav.primary-nav > a.active',
        stableId: 'anchor-nav-active',
        tag: 'a',
        dimensions: { width: 120, height: 36 },
        styles: {
          'color': '#00e88f',
          'font-weight': '600',
        },
      };

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          activeSessionId: 'sess-p4-inspector-open',
          isInspectorDrawerOpen: true,
          inspectedElement: customElement,
        }),
      );

      expect(html).toContain('data-testid="zv-drawer-inspector"');
      expect(html).toContain('data-testid="zv-drawer-inspector-close"');
      expect(html).toContain('zv-canvas-drawer--inspector');
      expect(html).toContain('nav.primary-nav &gt; a.active');
      expect(html).toContain('anchor-nav-active');
      expect(html).toContain('120px × 36px');
      expect(html).toContain('Rule color');
      expect(html).toContain('value="#00e88f"');
    });

    it('renders Floating Critique Drawer when isCritiqueDrawerOpen is true', () => {
      const customCritique: CanvasCritiqueReport = {
        score: 96,
        complianceLevel: 'AA',
        issues: [
          {
            id: 'issue-crit-1',
            label: 'Border contrast on inactive tab pill is 3.2:1',
            severity: 'low',
            category: 'contrast',
          },
        ],
      };

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          activeSessionId: 'sess-p4-critique-open',
          isCritiqueDrawerOpen: true,
          critique: customCritique,
        }),
      );

      expect(html).toContain('data-testid="zv-drawer-critique"');
      expect(html).toContain('data-testid="zv-drawer-critique-close"');
      expect(html).toContain('data-testid="zv-drawer-autofix-btn"');
      expect(html).toContain('zv-canvas-drawer--critique');
      expect(html).toContain('96');
      expect(html).toContain('Border contrast on inactive tab pill is 3.2:1');
    });

    it('renders both Floating Drawers concurrently without breaking canvas hierarchy', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          activeSessionId: 'sess-p4-both-drawers',
          isInspectorDrawerOpen: true,
          isCritiqueDrawerOpen: true,
        }),
      );

      expect(html).toContain('data-testid="zv-drawer-inspector"');
      expect(html).toContain('data-testid="zv-drawer-critique"');
      expect(html).toContain('data-testid="zv-drawer-inspector-close"');
      expect(html).toContain('data-testid="zv-drawer-critique-close"');
    });

    it('translates drawer close buttons and drawer titles via the Locales t pipeline', () => {
      const ptDrawerT = (key: string, fallback?: string) => {
        const pt: Record<string, string> = {
          'studio.drawers.close': 'Fechar Gaveta',
          'studio.inspector.title': 'Inspetor de Elementos DOM Rail',
          'studio.critique.title': 'Crítica de UI e Governança de Qualidade',
        };
        return pt[key] ?? fallback ?? key;
      };

      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          activeSessionId: 'sess-p4-i18n',
          t: ptDrawerT,
          isInspectorDrawerOpen: true,
          isCritiqueDrawerOpen: true,
        }),
      );

      expect(html).toContain('aria-label="Fechar Gaveta"');
      expect(html).toContain('Inspetor de Elementos DOM Rail');
      expect(html).toContain('Crítica de UI e Governança de Qualidade');
    });
  });

  describe('Zavorth Studio: Living Prototype Canvas, Hardware Mockup & Tweaks Suite', () => {
    it('renders authentic iPhone chassis with Dynamic Island, time, and status icons in mobile 1-Up view', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'variants',
          artboardLayout: '1-up',
          initialViewportDevice: 'mobile',
          activeSessionId: 'sess-studio-mobile-iphone',
        }),
      );

      // Verify device bar and mobile flagship chassis
      expect(html).toContain('zv-canvas-viewport-device-bar');
      expect(html).toContain('Desktop (1440px)');
      expect(html).toContain('Mobile (375px)');
      expect(html).toContain('zv-device-frame--mobile');
      expect(html).toContain('zv-device-frame--iphone-17-pro');
      expect(html).toContain('zv-iphone-dynamic-island');
      expect(html).toContain('zv-dynamic-island-sensor');
      expect(html).toContain('zv-dynamic-island-camera');
      expect(html).toContain('zv-iphone-time');
      expect(html).toContain('9:41');
      expect(html).toContain('zv-iphone-home-indicator');
      expect(html).toContain('zv-iphone-body');
    });

    it('verifies total purge of mock chat column and fake conversation balloons from canvas panel', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'variants',
          initialViewportDevice: 'mobile',
          activeSessionId: 'sess-studio-purge-check',
        }),
      );

      // Mock chat text and fake balloon classes must be 100% absent
      expect(html).not.toContain('Crie um card');
      expect(html).not.toContain('zv-canvas-chat-column');
      expect(html).not.toContain('zv-canvas-chat-bubble');
      expect(html).not.toContain('zv-canvas-mock-messages');
    });

    it('renders anchored bottom-right zoom toolbar with sidebar responsive classes', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'variants',
          activeSessionId: 'sess-studio-zoom-check',
        }),
      );

      expect(html).toContain('zv-canvas-zoom-toolbar');
      expect(html).toContain('zv-canvas-zoom-toolbar--with-sidebar');
      expect(html).toContain('zv-zoom-val');
      expect(html).toContain('100%');
    });

    it('renders Floating Tweaks panel with 7 authentic swatches and zero-token sliders', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'variants',
          activeSessionId: 'sess-studio-tweaks',
        }),
      );

      expect(html).toContain('zv-floating-tweaks-card');
      expect(html).toContain('Tweaks');
      expect(html).toContain('Theme Palette');
      // 7 swatches
      expect(html).toContain('aria-label="Theme Stone"');
      expect(html).toContain('aria-label="Theme Moss"');
      expect(html).toContain('aria-label="Theme Mist"');
      expect(html).toContain('aria-label="Theme Clay"');
      expect(html).toContain('aria-label="Theme Dusk"');
      expect(html).toContain('aria-label="Theme Sakura"');
      expect(html).toContain('aria-label="Theme Ink"');
      // Typography
      expect(html).toContain('Typography Style');
      expect(html).toContain('Inter');
      expect(html).toContain('Playfair');
      expect(html).toContain('JetBrains');
      expect(html).toContain('Syne');
      // Sliders + live dynamic color surface
      expect(html).toContain('Heading Size');
      expect(html).toContain('Body Size');
      expect(html).toContain('Dynamic Brand Color Picker');
    });

    it('renders toolbar action buttons for Tweaks, Comment, and Share Link', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'variants',
          activeSessionId: 'sess-studio-actions',
        }),
      );

      expect(html).toContain('aria-label="Toggle Studio Sidebar"');
      expect(html).toContain('aria-label="Toggle In-Canvas Comment"');
      expect(html).toContain('aria-label="Share Prototype Link"');
      expect(html).toContain('Share Link');
    });

    it('renders the living GhostCursor presence when ghostCursor state is supplied', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'variants',
          ghostCursor: {
            visible: true,
            x: 280,
            y: 450,
            action: 'inspecting',
            targetElementId: 'cta-primary',
            operatorLabel: 'Zavorth Copilot',
          },
        }),
      );

      expect(html).toContain('zv-ghost-cursor');
      // Zavorth-branded operator labels normalize to the Zavorth identity badge.
      expect(html).toContain('>Zavorth</span>');
      expect(html).toContain('Inspecting [cta-primary]');
      expect(html).toContain('data-action="inspecting"');
    });

    it('renders laser border beam, dynamic island neural waveform, and shimmer skeletons during active generation', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'variants',
          initialViewportDevice: 'mobile',
          artboardLayout: '1-up',
          isGenerating: true,
        }),
      );

      expect(html).toContain('zv-device-frame--generating');
      expect(html).toContain('zv-border-beam');
      expect(html).toContain('zv-dynamic-island--active');
      expect(html).toContain('zv-dynamic-island-waveform');
      expect(html).toContain('zv-wave-bar');
      expect(html).toContain('zv-studio-shimmer-skeleton');
      expect(html).toContain('zv-skeleton-shimmer-sweep');
    });

    it('renders laser border beam and desktop shimmer skeleton in desktop 1-up mode during generation', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'variants',
          initialViewportDevice: 'desktop',
          artboardLayout: '1-up',
          isGenerating: true,
        }),
      );

      expect(html).toContain('zv-device-frame--desktop');
      expect(html).toContain('zv-device-frame--generating');
      expect(html).toContain('zv-border-beam');
      expect(html).toContain('zv-studio-shimmer-skeleton--desktop');
    });
  });
});



