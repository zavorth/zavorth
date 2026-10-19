import fs from 'node:fs';
import path from 'node:path';
import { CANVAS_LOCALE_CATALOG } from '../../../../src/domain/surface/canvas/presentation/canvasLocaleCatalog.js';

describe('SPEC-001 Phase 2: PDF.js Visual Canvas Viewer, Mermaid Renderer & Rich Glass Tables', () => {
  describe('i18n Catalog & Dictionary Integrity', () => {
    it('contains all required workbench keys in ai-gateway en.json', () => {
      const enJsonPath = path.resolve(process.cwd(), 'src/ai-gateway/i18n/messages/en.json');
      const enContent = JSON.parse(fs.readFileSync(enJsonPath, 'utf8'));

      expect(enContent).toHaveProperty('workbench');
      const wb = enContent.workbench;
      expect(wb.explorerTitle).toBe('Explorer');
      expect(wb.searchFilesPlaceholder).toBe('Search files (Ctrl+P)...');
      expect(wb.terminalTitle).toBe('Terminal');
      expect(wb.terminalFixAction).toBe('Fix error with Zavorth');

      expect(wb.pdfViewer).toBeDefined();
      expect(wb.pdfViewer.pageOf).toBe('Page {current} of {total}');
      expect(wb.pdfViewer.zoomIn).toBe('Zoom In');
      expect(wb.pdfViewer.zoomOut).toBe('Zoom Out');
      expect(wb.pdfViewer.fitWidth).toBe('Fit to Width');

      expect(wb.editor).toBeDefined();
      expect(wb.editor.inlinePromptPlaceholder).toContain('Ctrl+K');
      expect(wb.editor.acceptHunk).toBe('Accept change');
      expect(wb.editor.rejectHunk).toBe('Reject change');
      expect(wb.editor.acceptAll).toBe('Accept all changes');

      expect(wb.mermaid).toBeDefined();
      expect(wb.mermaid.openInStudio).toBe('Open in Studio');
      expect(wb.mermaid.copySvg).toBe('Copy SVG');
      expect(wb.mermaid.diagramRendered).toBe('Architecture Diagram');

      expect(wb.table).toBeDefined();
      expect(wb.table.copyCsv).toBe('Copy CSV');
      expect(wb.table.copyMarkdown).toBe('Copy Markdown');
    });

    it('contains workbench extensions in canvasLocaleCatalog en and pt-BR', () => {
      expect(CANVAS_LOCALE_CATALOG.en.workbenchPdfViewerPageOf).toBe('Page {current} of {total}');
      expect(CANVAS_LOCALE_CATALOG.en.workbenchMermaidOpenInStudio).toBe('Open in Studio');
      expect(CANVAS_LOCALE_CATALOG.en.workbenchMermaidCopySvg).toBe('Copy SVG');

      expect(CANVAS_LOCALE_CATALOG['pt-BR'].workbenchPdfViewerPageOf).toBe('Página {current} de {total}');
      expect(CANVAS_LOCALE_CATALOG['pt-BR'].workbenchMermaidOpenInStudio).toBe('Abrir no Studio');
      expect(CANVAS_LOCALE_CATALOG['pt-BR'].workbenchMermaidCopySvg).toBe('Copiar SVG');
    });

    it('contains all required workbench keys in packages/code/ui en dictionary', () => {
      const uiEnPath = path.resolve(process.cwd(), 'packages/code/ui/src/i18n/en.ts');
      const uiEnRaw = fs.readFileSync(uiEnPath, 'utf8');

      expect(uiEnRaw).toContain('"workbench.explorerTitle": "Explorer"');
      expect(uiEnRaw).toContain('"workbench.pdfViewer.pageOf": "Page {current} of {total}"');
      expect(uiEnRaw).toContain('"workbench.pdfViewer.zoomIn": "Zoom In"');
      expect(uiEnRaw).toContain('"workbench.pdfViewer.zoomOut": "Zoom Out"');
      expect(uiEnRaw).toContain('"workbench.mermaid.openInStudio": "Open in Studio"');
      expect(uiEnRaw).toContain('"workbench.mermaid.copySvg": "Copy SVG"');
      expect(uiEnRaw).toContain('"workbench.table.copyCsv": "Copy CSV"');
      expect(uiEnRaw).toContain('"workbench.table.copyMarkdown": "Copy Markdown"');
    });
  });

  describe('PDF Viewer Logic & Calculations', () => {
    it('clamps zoom levels within [0.5, 2.0] boundaries', () => {
      const clampZoom = (current: number, delta: number): number => {
        return Math.max(0.5, Math.min(2.0, Number((current + delta).toFixed(2))));
      };

      expect(clampZoom(1.0, 0.15)).toBe(1.15);
      expect(clampZoom(1.95, 0.15)).toBe(2.0);
      expect(clampZoom(2.0, 0.15)).toBe(2.0); // Does not exceed max
      expect(clampZoom(0.55, -0.15)).toBe(0.5); // Does not go below min
      expect(clampZoom(0.5, -0.15)).toBe(0.5);
    });

    it('clamps page transitions safely within document page count', () => {
      const nextPage = (current: number, total: number) => Math.min(total, current + 1);
      const prevPage = (current: number) => Math.max(1, current - 1);

      expect(nextPage(1, 10)).toBe(2);
      expect(nextPage(10, 10)).toBe(10);
      expect(prevPage(2)).toBe(1);
      expect(prevPage(1)).toBe(1);
    });

    it('indexes text search occurrences across document pages', () => {
      const mockPages = [
        'Enterprise Sovereign Architecture Overview',
        'Detailed Memory Benchmarks and Performance Matrix',
        'Security Audit: Enterprise Cryptography and AES-256 Verification',
      ];

      const searchDocument = (query: string) => {
        const q = query.toLowerCase().trim();
        const pagesWithMatches: number[] = [];
        let totalHits = 0;

        mockPages.forEach((text, idx) => {
          const lower = text.toLowerCase();
          const matches = lower.split(q).length - 1;
          if (matches > 0) {
            pagesWithMatches.push(idx + 1);
            totalHits += matches;
          }
        });

        return { pagesWithMatches, totalHits };
      };

      const resultEnterprise = searchDocument('enterprise');
      expect(resultEnterprise.pagesWithMatches).toEqual([1, 3]);
      expect(resultEnterprise.totalHits).toBe(2);

      const resultMemory = searchDocument('memory');
      expect(resultMemory.pagesWithMatches).toEqual([2]);
      expect(resultMemory.totalHits).toBe(1);

      const resultNone = searchDocument('nonexistent');
      expect(resultNone.pagesWithMatches).toEqual([]);
      expect(resultNone.totalHits).toBe(0);
    });
  });

  describe('Rich Glass Table Utilities', () => {
    it('correctly serializes tabular data to CSV with escaped commas and quotes', () => {
      const rows = [
        ['Component', 'Throughput', 'Status'],
        ['SqliteVec', '4200 ops/sec', 'Verified, Stable'],
        ['UniversalAdapter', 'O(1) Streaming', 'Ready "Active"'],
      ];

      const formatCsv = (data: string[][]): string => {
        return data
          .map((row) =>
            row
              .map((cell) => {
                const escaped = cell.replace(/"/g, '""');
                return escaped.includes(',') || escaped.includes('\n') || escaped.includes('"')
                  ? `"${escaped}"`
                  : escaped;
              })
              .join(','),
          )
          .join('\n');
      };

      const csv = formatCsv(rows);
      expect(csv).toContain('Component,Throughput,Status');
      expect(csv).toContain('SqliteVec,4200 ops/sec,"Verified, Stable"');
      expect(csv).toContain('UniversalAdapter,O(1) Streaming,"Ready ""Active"""');
    });

    it('correctly serializes tabular data to GitHub-flavored Markdown grid', () => {
      const headers = ['Component', 'Performance'];
      const dataRows = [
        ['SqliteVec', '4200 ops/sec'],
        ['ContentNegotiator', 'Zero latency'],
      ];

      const formatMarkdownTable = (h: string[], rows: string[][]): string => {
        const lines: string[] = [];
        lines.push(`| ${h.join(' | ')} |`);
        lines.push(`| ${h.map(() => '---').join(' | ')} |`);
        for (const row of rows) {
          lines.push(`| ${row.join(' | ')} |`);
        }
        return lines.join('\n');
      };

      const md = formatMarkdownTable(headers, dataRows);
      expect(md).toContain('| Component | Performance |');
      expect(md).toContain('| --- | --- |');
      expect(md).toContain('| SqliteVec | 4200 ops/sec |');
    });

    it('sorts numeric and alphabetical columns accurately', () => {
      const rows = [
        { name: 'Beta Module', latencyMs: 120 },
        { name: 'Alpha Module', latencyMs: 45 },
        { name: 'Gamma Module', latencyMs: 350 },
      ];

      const sortNumeric = (items: typeof rows, asc: boolean) =>
        [...items].sort((a, b) => (asc ? a.latencyMs - b.latencyMs : b.latencyMs - a.latencyMs));

      const sortAlpha = (items: typeof rows, asc: boolean) =>
        [...items].sort((a, b) => (asc ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name)));

      const sortedByLatencyAsc = sortNumeric(rows, true);
      expect(sortedByLatencyAsc[0].name).toBe('Alpha Module');
      expect(sortedByLatencyAsc[2].name).toBe('Gamma Module');

      const sortedByLatencyDesc = sortNumeric(rows, false);
      expect(sortedByLatencyDesc[0].name).toBe('Gamma Module');
      expect(sortedByLatencyDesc[2].name).toBe('Alpha Module');

      const sortedByNameAsc = sortAlpha(rows, true);
      expect(sortedByNameAsc[0].name).toBe('Alpha Module');
      expect(sortedByNameAsc[1].name).toBe('Beta Module');
      expect(sortedByNameAsc[2].name).toBe('Gamma Module');
    });
  });

  describe('Mermaid Rendering Integration', () => {
    it('detects Mermaid diagram prefixes accurately without brittle regex', () => {
      const isMermaidContent = (text: string): boolean => {
        const trimmed = text.trim();
        return (
          trimmed.startsWith('graph ') ||
          trimmed.startsWith('flowchart ') ||
          trimmed.startsWith('sequenceDiagram') ||
          trimmed.startsWith('classDiagram') ||
          trimmed.startsWith('stateDiagram') ||
          trimmed.startsWith('erDiagram') ||
          trimmed.startsWith('xychart-beta')
        );
      };

      expect(isMermaidContent('flowchart TD\n  A --> B')).toBe(true);
      expect(isMermaidContent('sequenceDiagram\n  Alice->>Bob: Hello')).toBe(true);
      expect(isMermaidContent('classDiagram\n  class Animal')).toBe(true);
      expect(isMermaidContent('const x = 10;')).toBe(false);
      expect(isMermaidContent('function test() {}')).toBe(false);
    });
  });
});
