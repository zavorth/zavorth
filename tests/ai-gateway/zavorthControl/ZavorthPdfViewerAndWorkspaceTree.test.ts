import { describe, it, expect } from '@jest/globals';
import { readFileSync } from 'fs';
import { resolve, join } from 'path';
import { renderToStaticMarkup } from 'react-dom/server';
import { ZavorthFileIcon } from '../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthFileIcon.js';

const appDir = resolve(__dirname, '../../../src/ai-gateway/app');
const componentsDir = join(appDir, '(zavorthControl)/control/zavorth-control/components');

describe('ZavorthFileIcon (SPEC-001 Section 2.1 & Phase 4)', () => {
  it('renders SVG icon elements for various file types and directories', () => {
    const tsIcon = ZavorthFileIcon({ path: 'src/domain/agent.ts' });
    expect(tsIcon.props['aria-label']).toBe('Source File');

    // The shared icon set renders a real <svg>, not a bare tag name.
    const tsMarkup = renderToStaticMarkup(tsIcon);
    expect(tsMarkup).toContain('<svg');
    expect(tsMarkup).toContain('aria-label="Source File"');

    const jsIcon = ZavorthFileIcon({ path: 'scripts/build.js' });
    expect(jsIcon.props['aria-label']).toBe('Source File');

    const jsonIcon = ZavorthFileIcon({ path: 'config/settings.json' });
    expect(jsonIcon.props['aria-label']).toBe('JSON File');

    const mdIcon = ZavorthFileIcon({ path: 'README.md' });
    expect(mdIcon.props['aria-label']).toBe('Markdown File');

    const cssIcon = ZavorthFileIcon({ path: 'styles/app.css' });
    expect(cssIcon.props['aria-label']).toBe('Style Sheet');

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

describe('ZavorthControlResizableSidebar slot contract (SPEC-001 Section 4.2)', () => {
  const sidebarSrc = readFileSync(join(componentsDir, 'ZavorthControlResizableSidebar.tsx'), 'utf8');

  it('registers the four first-class sidebar slots', () => {
    expect(sidebarSrc).toMatch(/export type SidebarSlotId = 'studio' \| 'terminal' \| 'skills' \| 'inspect'/);
    expect(sidebarSrc).toContain("{ id: 'studio', label: 'Studio Canvas'");
    expect(sidebarSrc).toContain("{ id: 'terminal', label: 'IconTerminal'");
    expect(sidebarSrc).toContain("{ id: 'skills', label: 'Skills'");
    expect(sidebarSrc).toContain("{ id: 'inspect', label: 'Inspector'");
  });

  it('renders the live content pane for each slot', () => {
    expect(sidebarSrc).toContain("case 'studio':");
    expect(sidebarSrc).toContain('<CanvasWorkspaceClient {...canvasClientProps} />');
    expect(sidebarSrc).toContain("case 'terminal':");
    expect(sidebarSrc).toContain('<ZavorthControlDeveloperWorkspace model={model} />');
    expect(sidebarSrc).toContain("case 'skills':");
    expect(sidebarSrc).toContain('<ZavorthControlSkillCatalog viewModel={viewModel} />');
    expect(sidebarSrc).toContain("case 'inspect':");
    expect(sidebarSrc).toContain('<ZavorthControlContextRail');
  });

  it('keeps the pane resizable by pointer and keyboard within its bounds', () => {
    expect(sidebarSrc).toContain('role="separator"');
    expect(sidebarSrc).toContain('onMouseDown={handleMouseDown}');
    expect(sidebarSrc).toContain('onKeyDown={handleKeyDown}');
    expect(sidebarSrc).toContain('aria-valuenow={width}');
    expect(sidebarSrc).toContain('Math.max(minWidth, Math.min(maxWidth,');
    expect(sidebarSrc).toContain('zv-resizable-sidebar--expanded');
  });
});

describe('ZavorthControlDeveloperWorkspace host contract (SPEC-001 Section 2.1)', () => {
  const workspaceSrc = readFileSync(join(componentsDir, 'ZavorthControlDeveloperWorkspace.tsx'), 'utf8');

  it('projects the developer workspace model into the host shell', () => {
    expect(workspaceSrc).toContain('export function ZavorthControlDeveloperWorkspace');
    expect(workspaceSrc).toContain('bcc-developer-workspace');
    expect(workspaceSrc).toContain('ptyProfiles');
    expect(workspaceSrc).toContain('processes');
    expect(workspaceSrc).toContain('hooks');
  });

  it('requires approval for mutating workspace actions', () => {
    expect(workspaceSrc).toContain('handleDeveloperWorkspaceAction');
    expect(workspaceSrc).toContain("action?.risk === 'mutation' ? 'approval_required' : 'preview'");
  });

  it('renders no simulated telemetry', () => {
    expect(workspaceSrc).toContain('approval_required');
    expect(workspaceSrc).not.toContain('Math.random');
    expect(workspaceSrc).not.toContain('docker');
  });
});
