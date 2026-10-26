import { describe, it, expect } from '@jest/globals';
import { readFileSync, existsSync } from 'fs';
import { resolve, join } from 'path';
import { ZavorthFileIcon } from '../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthFileIcon.js';

const appDir = resolve(__dirname, '../../../src/ai-gateway/app');
const componentsDir = join(appDir, '(zavorthControl)/control/zavorth-control/components');

describe('ZavorthFileIcon (SPEC-001 Section 2.1 & Phase 4)', () => {
  it('renders SVG icon elements for various file types and directories', () => {
    const tsIcon = ZavorthFileIcon({ path: 'src/domain/agent.ts' });
    expect(tsIcon.props['aria-label']).toBe('TypeScript File');
    expect(tsIcon.type).toBe('svg');

    const jsIcon = ZavorthFileIcon({ path: 'scripts/build.js' });
    expect(jsIcon.props['aria-label']).toBe('JavaScript File');

    const jsonIcon = ZavorthFileIcon({ path: 'config/settings.json' });
    expect(jsonIcon.props['aria-label']).toBe('JSON File');

    const mdIcon = ZavorthFileIcon({ path: 'README.md' });
    expect(mdIcon.props['aria-label']).toBe('Markdown File');

    const cssIcon = ZavorthFileIcon({ path: 'styles/app.css' });
    expect(cssIcon.props['aria-label']).toBe('CSS File');

    const dockerIcon = ZavorthFileIcon({ path: 'Dockerfile' });
    expect(dockerIcon.props['aria-label']).toBe('Docker File');

    const pdfIcon = ZavorthFileIcon({ path: 'docs/report.pdf' });
    expect(pdfIcon.props['aria-label']).toBe('PDF File');

    const gitIcon = ZavorthFileIcon({ path: '.gitignore' });
    expect(gitIcon.props['aria-label']).toBe('Git File');

    const defaultIcon = ZavorthFileIcon({ path: 'unknown.xyz' });
    expect(defaultIcon.props['aria-label']).toBe('File');

    const closedFolder = ZavorthFileIcon({ path: 'src', isDirectory: true, isOpen: false });
    expect(closedFolder.props['aria-label']).toBe('Folder Closed');

    const openFolder = ZavorthFileIcon({ path: 'src', isDirectory: true, isOpen: true });
    expect(openFolder.props['aria-label']).toBe('Folder Open');
  });
});

describe('ZavorthPdfViewer Structural & Feature Contracts (SPEC-001 Pillar II & Section 4.2)', () => {
  const pdfViewerSrc = readFileSync(join(componentsDir, 'ZavorthPdfViewer.tsx'), 'utf8');

  it('declares comprehensive interface and toolbar features', () => {
    expect(pdfViewerSrc).toContain('export interface ZavorthPdfViewerProps');
    expect(pdfViewerSrc).toContain('readonly url?: string');
    expect(pdfViewerSrc).toContain('readonly bytes?: Uint8Array | ArrayBuffer | string');
    expect(pdfViewerSrc).toContain('readonly fileName?: string');
    expect(pdfViewerSrc).toContain('readonly onMaximize?: () => void');
    expect(pdfViewerSrc).toContain('readonly onClose?: () => void');
  });

  it('implements zoom controls adhering to 50% - 200% zoom range', () => {
    expect(pdfViewerSrc).toContain('handleZoomIn');
    expect(pdfViewerSrc).toContain('Math.min(2.0,');
    expect(pdfViewerSrc).toContain('handleZoomOut');
    expect(pdfViewerSrc).toContain('Math.max(0.5,');
    expect(pdfViewerSrc).toContain('handleResetZoom');
    expect(pdfViewerSrc).toContain('handleToggleFitWidth');
  });

  it('implements search indexing with page jumping and match counter', () => {
    expect(pdfViewerSrc).toContain('searchQuery');
    expect(pdfViewerSrc).toContain('searchResults');
    expect(pdfViewerSrc).toContain('currentMatchIndex');
    expect(pdfViewerSrc).toContain('handleNextMatch');
    expect(pdfViewerSrc).toContain('handlePrevMatch');
    expect(pdfViewerSrc).toContain('Search document text');
  });

  it('adheres to --bcc-* dark theme visual canvas styling', () => {
    expect(pdfViewerSrc).toContain('bg-[#0a0a0c]');
    expect(pdfViewerSrc).toContain('bg-[#131416]');
    expect(pdfViewerSrc).toContain('bg-[#070707]');
    expect(pdfViewerSrc).toContain('zv-pdf-viewer__toolbar');
    expect(pdfViewerSrc).toContain('zv-pdf-viewer__page');
  });
});

describe('ZavorthControlResizableSidebar PDF Slot Integration (SPEC-001 Section 4.2 & ADR-001)', () => {
  const sidebarSrc = readFileSync(join(componentsDir, 'ZavorthControlResizableSidebar.tsx'), 'utf8');

  it('registers pdf as a first-class SidebarSlotId', () => {
    expect(sidebarSrc).toMatch(/export type SidebarSlotId = [^;]*'pdf'/);
    expect(sidebarSrc).toContain("{ id: 'pdf', label: 'PDF Viewer', icon: '📄' }");
  });

  it('renders ZavorthPdfViewer when currentSlot is pdf', () => {
    expect(sidebarSrc).toContain("import { ZavorthPdfViewer } from '../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthPdfViewer'");
    expect(sidebarSrc).toContain("case 'pdf':");
    expect(sidebarSrc).toContain('<ZavorthPdfViewer');
  });

  it('listens for zavorth:open-pdf window events for dynamic chat jump integration', () => {
    expect(sidebarSrc).toContain("window.addEventListener('zavorth:open-pdf', handleOpenPdf)");
    expect(sidebarSrc).toContain("setCurrentSlot('pdf')");
  });
});

describe('ZavorthControlDeveloperWorkspace File Tree & Git Colors (SPEC-001 Section 2.1)', () => {
  const workspaceSrc = readFileSync(join(componentsDir, 'ZavorthControlDeveloperWorkspace.tsx'), 'utf8');

  it('integrates ZavorthFileIcon for hierarchical tree and Quick Open palette', () => {
    expect(workspaceSrc).toContain("import { ZavorthFileIcon } from '../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthFileIcon'");
    expect(workspaceSrc).toContain('<ZavorthFileIcon path={node.name} isDirectory={true}');
    expect(workspaceSrc).toContain('<ZavorthFileIcon path={node.path} size={14}');
    expect(workspaceSrc).toContain('buildTreeFromFiles(openFiles)');
  });

  it('supports expandable folders and agent citation highlights', () => {
    expect(workspaceSrc).toContain('openFolders');
    expect(workspaceSrc).toContain('toggleFolder');
    expect(workspaceSrc).toContain('agentReferencedFiles');
    expect(workspaceSrc).toContain('zv-workspace-tree-item--agent-referenced');
    expect(workspaceSrc).toContain('zv-workspace-tree-item__git-status');
    expect(workspaceSrc).toContain('zv-workspace-tree-item__git-status-dot');
    expect(workspaceSrc).toContain("file.gitStatus === 'modified' ? 'Modified' : 'Untracked'");
  });

  it('provides resizable and collapsible Left Explorer pane', () => {
    expect(workspaceSrc).toContain('explorerWidth');
    expect(workspaceSrc).toContain('isExplorerCollapsed');
    expect(workspaceSrc).toContain('handleExplorerMouseDown');
    expect(workspaceSrc).toContain('zv-workspace-explorer__resizer');
  });
});
