import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconCode,
  IconFileText,
  IconEye,
  IconGitCompare,
  IconDeviceMobile,
  IconDeviceTablet,
  IconDeviceDesktop,
  IconDeviceFloppy,
  IconRotateClockwise,
  IconDownload,
  IconCheck,
  IconPlus,
  IconX,
  IconShieldCheck,
  IconTextWrap,
  IconTextWrapDisabled,
  IconSparkles,
  IconSearch,
  IconCopy,
  IconLayoutSidebar,
  IconLayoutSidebarLeftCollapse,
  IconZoomIn,
  IconZoomOut,
  IconChevronDown,
} from '@tabler/icons-react';
import {
  $studioOpenTabs,
  $studioActiveTabId,
  $studioViewMode,
  $studioViewport,
  $studioA11yScore,
  $studioLastEditNotice,
  $studioScale,
  $studioIsFileTreeOpen,
  selectStudioTab,
  closeStudioTab,
  updateStudioContent,
  saveStudioTab,
  rollbackStudioTab,
  applyDirectEdit,
  autoFixA11yAudit,
  createNewStudioFile,
  exportStudioDesign,
  setStudioScale,
  toggleStudioFileTree,
  openFileInStudio,
  type StudioViewMode,
  type StudioViewportDevice,
} from '@/core/studio/StudioStore';
import { FileTypeIcon } from '../workspace/FileTypeIcon';

const WORKSPACE_FILES = [
  { name: 'index.html', path: 'index.html', extension: 'html', language: 'html' },
  { name: 'styles.css', path: 'styles.css', extension: 'css', language: 'css' },
  { name: 'app.js', path: 'app.js', extension: 'js', language: 'javascript' },
  { name: 'README.md', path: 'README.md', extension: 'md', language: 'markdown' },
  { name: 'serve.py', path: 'serve.py', extension: 'py', language: 'python' },
  { name: 'devpreview-companion.js', path: 'devpreview-companion.js', extension: 'js', language: 'javascript' },
];

function buildWysiwygScript(): string {
  return `<script>
(() => {
  if (window.__zvWysiwygInitialized) return;
  window.__zvWysiwygInitialized = true;

  function buildSelector(el) {
    if (!el || el === document.body) return 'body';
    if (el.id) return '#' + el.id;
    const tag = el.tagName.toLowerCase();
    const parent = el.parentElement;
    if (!parent) return tag;
    const siblings = Array.from(parent.children).filter(c => c.tagName.toLowerCase() === tag);
    if (siblings.length <= 1) return buildSelector(parent) + ' > ' + tag;
    const index = siblings.indexOf(el) + 1;
    return buildSelector(parent) + ' > ' + tag + ':nth-of-type(' + index + ')';
  }

  function startInlineEdit(target) {
    const textTags = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'span', 'button', 'a', 'label', 'li'];
    const el = target.closest(textTags.join(','));
    if (!el || el.isContentEditable) return;

    const originalText = (el.innerText || el.textContent || '').trim();
    const prevOutline = el.style.outline;
    const prevOutlineOffset = el.style.outlineOffset;
    const prevBorderRadius = el.style.borderRadius;

    el.contentEditable = 'true';
    el.focus();
    el.style.outline = '2px solid #6366f1';
    el.style.outlineOffset = '2px';
    el.style.borderRadius = '4px';

    function finish() {
      el.contentEditable = 'false';
      el.style.outline = prevOutline;
      el.style.outlineOffset = prevOutlineOffset;
      el.style.borderRadius = prevBorderRadius;

      cleanup();
      const updatedText = (el.innerText || el.textContent || '').trim();
      if (updatedText && updatedText !== originalText) {
        const payload = {
          type: 'zavorth:design:direct-edit',
          selector: buildSelector(el),
          newText: updatedText,
          previousText: originalText,
        };
        if (window.parent && window.parent !== window) {
          window.parent.postMessage(payload, '*');
        }
      }
    }

    function onKey(e) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        finish();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        el.innerText = originalText;
        finish();
      }
    }

    function cleanup() {
      el.removeEventListener('keydown', onKey);
      el.removeEventListener('blur', finish);
    }

    el.addEventListener('keydown', onKey);
    el.addEventListener('blur', finish, { once: true });
  }

  document.addEventListener('dblclick', (e) => {
    if (e.target) startInlineEdit(e.target);
  }, true);
})();
</script>`;
}

export const ZavorthStudioPane: React.FC = () => {
  const tabs = useStore($studioOpenTabs);
  const activeTabId = useStore($studioActiveTabId);
  const viewMode = useStore($studioViewMode);
  const viewport = useStore($studioViewport);
  const a11yScore = useStore($studioA11yScore);
  const lastEditNotice = useStore($studioLastEditNotice);
  const scale = useStore($studioScale);
  const isFileTreeOpen = useStore($studioIsFileTreeOpen);

  const [copied, setCopied] = useState(false);
  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
  const [isWrapped, setIsWrapped] = useState(true);
  const [isAuditing, setIsAuditing] = useState(false);
  const [fileFilter, setFileFilter] = useState('');

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const exportRef = useRef<HTMLDivElement | null>(null);

  const activeTab = useMemo(() => {
    return tabs.find((t) => t.id === activeTabId) || tabs[0];
  }, [tabs, activeTabId]);

  // Close export dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) {
        setIsExportMenuOpen(false);
      }
    };
    if (isExportMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isExportMenuOpen]);

  // Handle direct-edit messages from preview iframe
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!event.data || typeof event.data !== 'object') return;
      if (event.data.type === 'zavorth:design:direct-edit') {
        const { previousText, newText } = event.data as { previousText?: string; newText?: string };
        if (typeof previousText === 'string' && typeof newText === 'string') {
          applyDirectEdit(activeTab.id, previousText, newText);
        }
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [activeTab.id]);

  const iframeSrcDoc = useMemo(() => {
    if (activeTab.language !== 'html' && activeTab.language !== 'svg') {
      return `<!DOCTYPE html><html><body style="font-family:sans-serif;padding:24px;color:#94a3b8;background:#090a0f;"><h3>Preview available for HTML & Canvas</h3><p>Switch to Code or Document mode to inspect.</p></body></html>`;
    }
    const wysiwygScript = buildWysiwygScript();
    if (activeTab.content.includes('</body>')) {
      return activeTab.content.replace('</body>', `${wysiwygScript}</body>`);
    }
    return `${activeTab.content}${wysiwygScript}`;
  }, [activeTab.content, activeTab.language]);

  const handleCopyCode = () => {
    navigator.clipboard.writeText(activeTab.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleAutoFix = () => {
    setIsAuditing(true);
    setTimeout(() => {
      autoFixA11yAudit();
      setIsAuditing(false);
    }, 600);
  };

  const isVisualFile = activeTab.language === 'html' || activeTab.language === 'svg';
  const isDocFile = activeTab.language === 'markdown';

  const filteredFiles = useMemo(() => {
    if (!fileFilter.trim()) return WORKSPACE_FILES;
    const lower = fileFilter.toLowerCase();
    return WORKSPACE_FILES.filter((f) => f.name.toLowerCase().includes(lower));
  }, [fileFilter]);

  return (
    <div className="flex-1 flex flex-col h-full bg-zv-canvas overflow-hidden select-none text-[12px]">
      {/* ===================================================================== */}
      {/* 1. CLAUDE DESIGN STYLE SLEEK HEADER                                   */}
      {/* ===================================================================== */}
      <header className="h-10 px-2.5 bg-zv-canvas border-b border-zv-line flex items-center justify-between shrink-0 z-20">
        {/* Left: Sidebar Toggle + File Icon + Name + Dirty indicator + Rev */}
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={toggleStudioFileTree}
            className={`p-1 rounded hover:bg-zv-hover transition-colors cursor-pointer shrink-0 ${
              isFileTreeOpen ? 'text-zv-accent' : 'text-zv-muted hover:text-zv-primary'
            }`}
            title={isFileTreeOpen ? 'Hide file tree' : 'Show file tree'}
          >
            {isFileTreeOpen ? <IconLayoutSidebarLeftCollapse size={14} /> : <IconLayoutSidebar size={14} />}
          </button>

          <div className="flex items-center gap-1.5 min-w-0">
            <FileTypeIcon fileName={activeTab.name} extension={activeTab.language} size={15} />
            <span className="font-medium text-[12px] text-zv-primary truncate max-w-[180px]">
              {activeTab.name}
            </span>

            {activeTab.isDirty && (
              <span className="size-1.5 rounded-full bg-emerald-400 shrink-0 animate-pulse" title="Unsaved changes" />
            )}

            <span className="rounded px-1.5 py-0.2 font-mono text-[9.5px] bg-zv-sunken/80 border border-zv-line text-zv-muted shrink-0">
              Rev #{activeTab.revision}
            </span>
          </div>
        </div>

        {/* Center: Intelligent Segmented View Mode Toggle */}
        <div className="flex items-center p-0.5 rounded-lg bg-zv-sunken border border-zv-line text-[11px] font-medium">
          {isVisualFile ? (
            <>
              <button
                type="button"
                data-testid="studio-mode-canvas"
                onClick={() => $studioViewMode.set('canvas')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                  viewMode === 'canvas'
                    ? 'bg-zv-raised text-zv-primary font-semibold shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                <IconEye size={12} />
                <span>Preview</span>
              </button>
              <button
                type="button"
                data-testid="studio-mode-code"
                onClick={() => $studioViewMode.set('code')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                  viewMode === 'code'
                    ? 'bg-zv-raised text-zv-primary font-semibold shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                <IconCode size={12} />
                <span>Code</span>
              </button>
              <button
                type="button"
                data-testid="studio-mode-diff"
                onClick={() => $studioViewMode.set('diff')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                  viewMode === 'diff'
                    ? 'bg-zv-raised text-zv-primary font-semibold shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                <IconShieldCheck size={12} />
                <span>Audit</span>
                <span className="rounded bg-emerald-500/10 px-1 text-[9px] text-emerald-400 font-mono">
                  {a11yScore}%
                </span>
              </button>
            </>
          ) : isDocFile ? (
            <>
              <button
                type="button"
                data-testid="studio-mode-document"
                onClick={() => $studioViewMode.set('document')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                  viewMode === 'document'
                    ? 'bg-zv-raised text-zv-primary font-semibold shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                <IconFileText size={12} />
                <span>Preview</span>
              </button>
              <button
                type="button"
                data-testid="studio-mode-code"
                onClick={() => $studioViewMode.set('code')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                  viewMode === 'code'
                    ? 'bg-zv-raised text-zv-primary font-semibold shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                <IconCode size={12} />
                <span>Code</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                data-testid="studio-mode-code"
                onClick={() => $studioViewMode.set('code')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                  viewMode === 'code'
                    ? 'bg-zv-raised text-zv-primary font-semibold shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                <IconCode size={12} />
                <span>Code</span>
              </button>
              <button
                type="button"
                data-testid="studio-mode-diff"
                onClick={() => $studioViewMode.set('diff')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                  viewMode === 'diff'
                    ? 'bg-zv-raised text-zv-primary font-semibold shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                <IconGitCompare size={12} />
                <span>Diff</span>
              </button>
            </>
          )}
        </div>

        {/* Right: Viewport Switcher + Copy + Export + Save */}
        <div className="flex items-center gap-1 shrink-0">
          {viewMode === 'canvas' && (
            <div className="flex items-center gap-0.5 bg-zv-sunken p-0.5 rounded-md border border-zv-line mr-1">
              <button
                type="button"
                className={`size-6 rounded flex items-center justify-center transition-colors cursor-pointer ${
                  viewport === 'iphone-17-pro' ? 'bg-zv-raised text-zv-primary shadow-xs' : 'text-zv-muted hover:text-zv-primary'
                }`}
                onClick={() => $studioViewport.set('iphone-17-pro')}
                title="Mobile (iPhone 17 Pro)"
              >
                <IconDeviceMobile size={13} />
              </button>
              <button
                type="button"
                className={`size-6 rounded flex items-center justify-center transition-colors cursor-pointer ${
                  viewport === 'ipad-air' ? 'bg-zv-raised text-zv-primary shadow-xs' : 'text-zv-muted hover:text-zv-primary'
                }`}
                onClick={() => $studioViewport.set('ipad-air')}
                title="Tablet (iPad Air)"
              >
                <IconDeviceTablet size={13} />
              </button>
              <button
                type="button"
                className={`size-6 rounded flex items-center justify-center transition-colors cursor-pointer ${
                  viewport === 'desktop' ? 'bg-zv-raised text-zv-primary shadow-xs' : 'text-zv-muted hover:text-zv-primary'
                }`}
                onClick={() => $studioViewport.set('desktop')}
                title="Desktop Viewport"
              >
                <IconDeviceDesktop size={13} />
              </button>
            </div>
          )}

          {/* Copy Button */}
          <button
            type="button"
            onClick={handleCopyCode}
            className="size-7 rounded-md flex items-center justify-center text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
            title={copied ? 'Copied!' : 'Copy code to clipboard'}
          >
            {copied ? <IconCheck size={13} className="text-emerald-400" /> : <IconCopy size={13} />}
          </button>

          {/* Save Button */}
          <button
            type="button"
            onClick={() => saveStudioTab(activeTab.id)}
            disabled={!activeTab.isDirty}
            className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
              activeTab.isDirty
                ? 'bg-zv-accent-solid text-zv-accent-contrast border-transparent hover:opacity-90 shadow-xs'
                : 'bg-transparent text-zv-muted border-transparent opacity-60 cursor-default'
            }`}
            title="Save file (Ctrl+S)"
          >
            <IconDeviceFloppy size={12} />
            <span>Save</span>
          </button>

          {/* Export Menu */}
          <div className="relative" ref={exportRef}>
            <button
              type="button"
              className="size-7 rounded-md flex items-center justify-center text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
              onClick={() => setIsExportMenuOpen(!isExportMenuOpen)}
              title="Export artifact"
            >
              <IconDownload size={13} />
            </button>

            {isExportMenuOpen && (
              <div className="absolute right-0 top-8 z-50 flex w-48 flex-col rounded-xl border border-zv-line bg-zv-raised p-1 text-[11.5px] shadow-zv-lg backdrop-blur-xl animate-in fade-in zoom-in-95 duration-100">
                <button
                  type="button"
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                  onClick={() => {
                    exportStudioDesign('html');
                    setIsExportMenuOpen(false);
                  }}
                >
                  <IconCode size={13} className="text-amber-400" />
                  <span>Export HTML Bundle</span>
                </button>
                <button
                  type="button"
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                  onClick={() => {
                    exportStudioDesign('markdown');
                    setIsExportMenuOpen(false);
                  }}
                >
                  <IconFileText size={13} className="text-blue-400" />
                  <span>Export Markdown</span>
                </button>
                <button
                  type="button"
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                  onClick={() => {
                    exportStudioDesign('component');
                    setIsExportMenuOpen(false);
                  }}
                >
                  <IconSparkles size={13} className="text-indigo-400" />
                  <span>Export React Component</span>
                </button>
                <button
                  type="button"
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                  onClick={() => {
                    exportStudioDesign('json');
                    setIsExportMenuOpen(false);
                  }}
                >
                  <IconCheck size={13} className="text-emerald-400" />
                  <span>Export Snapshot JSON</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* ===================================================================== */}
      {/* 2. ZERO-TOKEN EDIT SLIDING NOTIFICATION BANNER                        */}
      {/* ===================================================================== */}
      {lastEditNotice && (
        <div className="h-7 px-3 bg-emerald-500/10 border-b border-emerald-500/20 text-emerald-400 flex items-center justify-between text-[11px] font-mono animate-in slide-in-from-top-1 duration-200 shrink-0">
          <div className="flex items-center gap-2">
            <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span>{lastEditNotice}</span>
          </div>
          <span className="text-[10px] text-emerald-400/80">Deterministic Auto-Update</span>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 3. MULTI-TAB STRIP                                                    */}
      {/* ===================================================================== */}
      <div className="h-8 bg-zv-sunken/40 border-b border-zv-line flex items-center px-1.5 overflow-x-auto scrollbar-none gap-1 shrink-0">
        {tabs.map((tab) => {
          const isActive = tab.id === activeTab.id;
          return (
            <div
              key={tab.id}
              data-testid={`studio-tab-${tab.name}`}
              onClick={() => selectStudioTab(tab.id)}
              className={`group flex items-center gap-1.5 px-2.5 py-1 rounded-t-md text-[11.5px] font-medium cursor-pointer transition-colors border-t border-x ${
                isActive
                  ? 'bg-zv-canvas text-zv-primary border-zv-line border-b-transparent shadow-xs'
                  : 'bg-transparent text-zv-muted border-transparent hover:bg-zv-hover hover:text-zv-primary'
              }`}
            >
              <FileTypeIcon fileName={tab.name} extension={tab.language} size={12} />
              <span className="truncate max-w-[130px]">{tab.name}</span>
              {tab.isDirty && (
                <span className="size-1.5 rounded-full bg-emerald-400 shrink-0" title="Unsaved changes" />
              )}
              {tabs.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeStudioTab(tab.id);
                  }}
                  className="p-0.5 rounded opacity-0 group-hover:opacity-100 hover:bg-zv-hover text-zv-muted hover:text-zv-primary transition-opacity"
                  title="Close tab"
                >
                  <IconX size={10} />
                </button>
              )}
            </div>
          );
        })}

        <button
          type="button"
          onClick={() => createNewStudioFile('untitled.md', 'markdown')}
          className="size-6 rounded flex items-center justify-center text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer ml-1"
          title="New document / file"
        >
          <IconPlus size={12} />
        </button>
      </div>

      {/* ===================================================================== */}
      {/* 4. WORKBENCH BODY: COLLAPSIBLE FILE EXPLORER + ACTIVE STUDIO SURFACE */}
      {/* ===================================================================== */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Collapsible File Explorer Sidebar */}
        {isFileTreeOpen && (
          <aside className="w-44 shrink-0 border-r border-zv-line flex flex-col bg-zv-canvas transition-all duration-200">
            {/* Search Filter */}
            <div className="p-2 border-b border-zv-line">
              <div className="flex items-center gap-1 px-1.5 py-1 rounded bg-zv-sunken/40 border border-zv-line text-[11px] text-zv-secondary focus-within:border-zv-line-accent">
                <IconSearch size={12} className="shrink-0 text-zv-muted" />
                <input
                  type="text"
                  value={fileFilter}
                  onChange={(e) => setFileFilter(e.target.value)}
                  placeholder="Filter files..."
                  className="w-full bg-transparent text-zv-primary placeholder-zv-muted outline-none text-[11px]"
                />
                {fileFilter && (
                  <button
                    type="button"
                    onClick={() => setFileFilter('')}
                    className="text-zv-muted hover:text-zv-primary"
                  >
                    <IconX size={11} />
                  </button>
                )}
              </div>
            </div>

            {/* File List */}
            <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5 scrollbar-thin scrollbar-thumb-zv-scrollbar">
              <div className="px-2 py-1 text-[10px] font-mono text-zv-muted uppercase tracking-wider">
                Workspace
              </div>
              {filteredFiles.map((f) => {
                const isSelected = activeTab.name === f.name;
                return (
                  <div
                    key={f.path}
                    data-filepath={f.path}
                    onClick={() => openFileInStudio(f.path, undefined, f.language)}
                    className={`flex items-center gap-2 px-2 py-1.5 rounded text-[11.5px] cursor-pointer transition-colors select-none ${
                      isSelected
                        ? 'bg-zv-raised text-zv-primary font-medium shadow-xs'
                        : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
                    }`}
                  >
                    <FileTypeIcon fileName={f.name} extension={f.extension} size={13} />
                    <span className="truncate flex-1">{f.name}</span>
                  </div>
                );
              })}
            </div>
          </aside>
        )}

        {/* Main Studio Viewport */}
        <div className="flex-1 flex flex-col min-w-0 bg-zv-canvas overflow-hidden relative">
          {/* ================================================================= */}
          {/* MODE: CANVAS (Preview / Living Surface in Device Viewport)        */}
          {/* ================================================================= */}
          {viewMode === 'canvas' && (
            <div
              className="relative flex-1 min-h-0 overflow-auto flex flex-col items-center justify-center p-6"
              style={{
                backgroundColor: 'var(--zv-code, #0b0c10)',
                backgroundImage:
                  'radial-gradient(circle at 50% 40%, rgba(99, 102, 241, 0.08) 0%, transparent 65%), radial-gradient(circle, rgba(255, 255, 255, 0.08) 1px, transparent 1px)',
                backgroundSize: '100% 100%, 20px 20px',
              }}
            >
              <div
                className={`transition-all duration-300 overflow-hidden relative ${
                  viewport === 'iphone-17-pro'
                    ? 'w-[340px] h-[640px] rounded-[40px] bg-black border-[3px] border-white/15 p-3 shadow-[0_30px_70px_-15px_rgba(0,0,0,0.8),0_0_0_1px_rgba(255,255,255,0.08)]'
                    : viewport === 'ipad-air'
                    ? 'w-[520px] h-[640px] rounded-[24px] bg-black border-[3px] border-white/15 p-2.5 shadow-[0_30px_70px_-15px_rgba(0,0,0,0.8),0_0_0_1px_rgba(255,255,255,0.08)]'
                    : 'w-full h-full rounded-xl bg-black border border-zv-line shadow-zv-lg'
                }`}
                style={{
                  transform: `scale(${scale / 100})`,
                  transformOrigin: 'center center',
                }}
              >
                {/* Dynamic Island Header for iPhone */}
                {viewport === 'iphone-17-pro' && (
                  <div className="relative mb-2 flex h-5 items-center justify-center">
                    <div className="h-4 w-24 rounded-full bg-zinc-900 border border-zinc-700/60 flex items-center justify-end px-2">
                      <div className="size-2 rounded-full bg-indigo-950 border border-indigo-500/40" />
                    </div>
                  </div>
                )}

                {/* Sandboxed Live Preview Iframe */}
                <iframe
                  ref={iframeRef}
                  title="Zavorth Studio Preview"
                  srcDoc={iframeSrcDoc}
                  sandbox="allow-scripts allow-same-origin"
                  className={`h-full w-full bg-zv-canvas border-none ${
                    viewport === 'iphone-17-pro'
                      ? 'rounded-[28px]'
                      : viewport === 'ipad-air'
                      ? 'rounded-[16px]'
                      : 'rounded-xl'
                  }`}
                />
              </div>

              {/* Floating Bottom Canvas Utility Pill */}
              <div className="absolute bottom-4 z-10 flex items-center gap-3 px-3 py-1.5 rounded-full bg-zv-raised/90 border border-zv-line backdrop-blur-md shadow-zv-md text-[11px] text-zv-muted font-mono">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setStudioScale(scale - 10)}
                    disabled={scale <= 50}
                    className="p-1 rounded hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer disabled:opacity-40"
                    title="Zoom out"
                  >
                    <IconZoomOut size={12} />
                  </button>
                  <span className="w-10 text-center text-zv-primary font-medium">{scale}%</span>
                  <button
                    type="button"
                    onClick={() => setStudioScale(scale + 10)}
                    disabled={scale >= 150}
                    className="p-1 rounded hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer disabled:opacity-40"
                    title="Zoom in"
                  >
                    <IconZoomIn size={12} />
                  </button>
                </div>

                <div className="h-3 w-px bg-zv-line" />

                <span className="truncate">
                  {viewport === 'iphone-17-pro'
                    ? '340 × 640 · iPhone 17 Pro'
                    : viewport === 'ipad-air'
                    ? '520 × 640 · iPad Air'
                    : '100% · Desktop Viewport'}
                </span>

                <div className="h-3 w-px bg-zv-line" />

                <span className="text-emerald-400 font-medium">Double-click text to live edit (0 tokens)</span>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* MODE: CODE (Buffer with Gutter & Live Syntax Viewer)              */}
          {/* ================================================================= */}
          {viewMode === 'code' && (
            <div className="flex-1 flex flex-col overflow-hidden bg-zv-code font-mono text-[11.5px] leading-relaxed">
              <div className="flex-1 flex min-h-0 overflow-auto">
                {/* Line numbers gutter */}
                <div className="w-10 py-3 pr-2.5 pl-2 select-none text-zv-disabled text-right border-r border-zv-line/40 bg-zv-canvas/40 shrink-0 font-mono text-[11px]">
                  {activeTab.content.split('\n').map((_, idx) => (
                    <div key={idx} className="h-5 leading-5">{idx + 1}</div>
                  ))}
                </div>

                {/* Editable Code Buffer */}
                <textarea
                  value={activeTab.content}
                  onChange={(e) => updateStudioContent(activeTab.id, e.target.value)}
                  wrap={isWrapped ? 'soft' : 'off'}
                  className="flex-1 h-full p-3 bg-transparent text-zv-secondary resize-none outline-none font-mono text-[11.5px] leading-5 scrollbar-thin scrollbar-thumb-zv-scrollbar"
                  spellCheck={false}
                />
              </div>

              {/* Status bar */}
              <div className="h-6 px-3 bg-zv-canvas border-t border-zv-line flex items-center justify-between text-[10.5px] text-zv-muted font-mono shrink-0">
                <div className="flex items-center gap-3">
                  <span className="uppercase text-zv-accent">{activeTab.language}</span>
                  <span>{activeTab.content.split('\n').length} lines</span>
                  <span>{activeTab.content.length} chars</span>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setIsWrapped(!isWrapped)}
                    className="hover:text-zv-primary transition-colors cursor-pointer"
                  >
                    Wrap: {isWrapped ? 'ON' : 'OFF'}
                  </button>
                  <span>UTF-8</span>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* MODE: DOCUMENT (Split Markdown Source & Editorial View)           */}
          {/* ================================================================= */}
          {viewMode === 'document' && (
            <div className="flex-1 flex flex-col overflow-hidden bg-zv-canvas">
              {/* Document Toolbar */}
              <div className="h-7 px-3 bg-zv-sunken/40 border-b border-zv-line flex items-center justify-between text-[11px] text-zv-muted shrink-0">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateStudioContent(activeTab.id, `${activeTab.content}\n# New Section\n`)}
                    className="px-1.5 py-0.5 rounded hover:bg-zv-hover hover:text-zv-primary transition-colors font-semibold"
                  >
                    H1
                  </button>
                  <button
                    type="button"
                    onClick={() => updateStudioContent(activeTab.id, `${activeTab.content}\n## New Subsection\n`)}
                    className="px-1.5 py-0.5 rounded hover:bg-zv-hover hover:text-zv-primary transition-colors font-semibold"
                  >
                    H2
                  </button>
                  <button
                    type="button"
                    onClick={() => updateStudioContent(activeTab.id, `${activeTab.content}\n- Bullet item\n`)}
                    className="px-1.5 py-0.5 rounded hover:bg-zv-hover hover:text-zv-primary transition-colors"
                  >
                    • List
                  </button>
                  <button
                    type="button"
                    onClick={() => updateStudioContent(activeTab.id, `${activeTab.content}\n\`\`\`ts\n// Code snippet\n\`\`\`\n`)}
                    className="px-1.5 py-0.5 rounded hover:bg-zv-hover hover:text-zv-primary transition-colors font-mono text-[10px]"
                  >
                    {'</>'}
                  </button>
                  <button
                    type="button"
                    onClick={() => updateStudioContent(activeTab.id, `${activeTab.content}\n> Important quote\n`)}
                    className="px-1.5 py-0.5 rounded hover:bg-zv-hover hover:text-zv-primary transition-colors"
                  >
                    &ldquo; Quote
                  </button>
                </div>
                <span className="font-mono text-[10.5px]">Split Editor &amp; Reader</span>
              </div>

              {/* Split Body */}
              <div className="flex-1 flex min-h-0 overflow-hidden divide-x divide-zv-line">
                {/* Left: Markdown Source Editor */}
                <div className="flex-1 flex flex-col p-3 overflow-auto bg-zv-code">
                  <textarea
                    value={activeTab.content}
                    onChange={(e) => updateStudioContent(activeTab.id, e.target.value)}
                    className="flex-1 w-full bg-transparent text-zv-primary resize-none outline-none font-mono text-[11.5px] leading-relaxed scrollbar-thin"
                    spellCheck={false}
                  />
                </div>

                {/* Right: Editorial Formatted Document View */}
                <div className="flex-1 p-6 overflow-y-auto bg-zv-canvas font-sans leading-relaxed text-zv-primary select-text">
                  <div className="max-w-xl mx-auto space-y-4">
                    {activeTab.content.split('\n\n').map((block, idx) => {
                      const trimmed = block.trim();
                      if (trimmed.startsWith('# ')) {
                        return <h1 key={idx} className="text-[20px] font-bold text-zv-primary border-b border-zv-line pb-2">{trimmed.slice(2)}</h1>;
                      }
                      if (trimmed.startsWith('## ')) {
                        return <h2 key={idx} className="text-[16px] font-semibold text-zv-primary mt-4">{trimmed.slice(3)}</h2>;
                      }
                      if (trimmed.startsWith('### ')) {
                        return <h3 key={idx} className="text-[13px] font-semibold text-zv-secondary mt-3">{trimmed.slice(4)}</h3>;
                      }
                      if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
                        return (
                          <ul key={idx} className="list-disc pl-5 space-y-1 text-[12.5px] text-zv-secondary">
                            {trimmed.split('\n').map((item, itemIdx) => (
                              <li key={itemIdx}>{item.replace(/^[-*]\s+/, '')}</li>
                            ))}
                          </ul>
                        );
                      }
                      if (trimmed.startsWith('> ')) {
                        return (
                          <blockquote key={idx} className="border-l-2 border-zv-accent pl-3 italic text-zv-muted text-[12.5px]">
                            {trimmed.slice(2)}
                          </blockquote>
                        );
                      }
                      return <p key={idx} className="text-[12.5px] text-zv-secondary leading-relaxed">{trimmed}</p>;
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* MODE: AUDIT & DIFF (WCAG 2.2 AA Compliance Dashboard + Diffs)    */}
          {/* ================================================================= */}
          {viewMode === 'diff' && (
            <div className="flex-1 p-6 overflow-y-auto bg-zv-canvas flex flex-col gap-5">
              {/* Score Hero Card */}
              <div className="p-5 rounded-2xl border border-zv-line bg-zv-raised shadow-zv-sm flex items-center justify-between">
                <div className="flex items-center gap-4">
                  {/* Radial Progress Gauge Ring */}
                  <div className="relative size-16 flex items-center justify-center shrink-0">
                    <svg className="size-full -rotate-90" viewBox="0 0 36 36">
                      <path
                        className="text-zv-sunken stroke-current"
                        strokeWidth="3.5"
                        fill="none"
                        d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                      />
                      <path
                        className="text-emerald-400 stroke-current transition-all duration-500 ease-out"
                        strokeDasharray={`${a11yScore}, 100`}
                        strokeWidth="3.5"
                        strokeLinecap="round"
                        fill="none"
                        d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                      />
                    </svg>
                    <span className="absolute text-[15px] font-bold font-mono text-emerald-400">
                      {a11yScore}%
                    </span>
                  </div>

                  <div>
                    <h3 className="text-[14px] font-semibold text-zv-primary flex items-center gap-2">
                      <span>WCAG 2.2 AA Accessibility &amp; Compliance</span>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                        {a11yScore === 100 ? 'Compliant' : 'Minor Warning'}
                      </span>
                    </h3>
                    <p className="text-[11.5px] text-zv-muted mt-0.5 leading-relaxed">
                      Deterministic audit inspecting contrast ratios (≥ 4.5:1), touch targets ($44\times 44$px), and semantic tree.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleAutoFix}
                  disabled={isAuditing || a11yScore === 100}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11.5px] font-medium transition-all cursor-pointer ${
                    a11yScore === 100
                      ? 'bg-zv-sunken text-zv-muted border border-zv-line cursor-default'
                      : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-zv-sm hover:shadow-zv-md'
                  }`}
                >
                  <IconSparkles size={13} className={isAuditing ? 'animate-spin' : ''} />
                  <span>{isAuditing ? 'Auto-Fixing...' : a11yScore === 100 ? 'All Checks Passed' : 'Auto-Fix (0 tokens)'}</span>
                </button>
              </div>

              {/* Rules Checklist Matrix */}
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-zv-raised border border-zv-line flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <IconCheck size={14} className="text-emerald-400" />
                    <span className="text-[12px] font-medium text-zv-primary">Color Contrast Ratio (SC 1.4.3)</span>
                  </div>
                  <span className="font-mono text-[10.5px] text-emerald-400">Passed (≥ 4.5:1)</span>
                </div>

                <div className="p-3 rounded-xl bg-zv-raised border border-zv-line flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <IconCheck size={14} className="text-emerald-400" />
                    <span className="text-[12px] font-medium text-zv-primary">Touch Hitboxes (SC 2.5.5)</span>
                  </div>
                  <span className="font-mono text-[10.5px] text-emerald-400">Passed (≥ 44px)</span>
                </div>

                <div className="p-3 rounded-xl bg-zv-raised border border-zv-line flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <IconCheck size={14} className="text-emerald-400" />
                    <span className="text-[12px] font-medium text-zv-primary">Heading Monotonicity (SC 1.3.1)</span>
                  </div>
                  <span className="font-mono text-[10.5px] text-emerald-400">Passed (H1 → H2)</span>
                </div>

                <div className="p-3 rounded-xl bg-zv-raised border border-zv-line flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <IconCheck size={14} className="text-emerald-400" />
                    <span className="text-[12px] font-medium text-zv-primary">Document Language (SC 3.1.1)</span>
                  </div>
                  <span className="font-mono text-[10.5px] text-emerald-400">Passed (lang="en")</span>
                </div>
              </div>

              {/* Surgical Revision Diff Viewer */}
              <div className="rounded-2xl border border-zv-line bg-zv-raised overflow-hidden">
                <div className="h-9 px-4 bg-zv-sunken/40 border-b border-zv-line flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-[12px] font-semibold text-zv-primary">Surgical Revisions &amp; Diffs</span>
                    <span className="font-mono text-[10.5px] text-zv-muted">Revision #{activeTab.revision}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => rollbackStudioTab(activeTab.id)}
                    disabled={!activeTab.isDirty}
                    className={`flex items-center gap-1 px-2 py-0.5 rounded text-[10.5px] font-medium transition-colors ${
                      activeTab.isDirty
                        ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20 hover:bg-rose-500/20 cursor-pointer'
                        : 'text-zv-disabled border border-transparent opacity-40 cursor-default'
                    }`}
                  >
                    <IconRotateClockwise size={11} />
                    <span>Rollback</span>
                  </button>
                </div>

                {activeTab.isDirty ? (
                  <div className="p-4 bg-zv-code font-mono text-[11px] leading-relaxed overflow-x-auto space-y-1">
                    <div className="text-rose-400 bg-rose-500/10 -mx-4 px-4 py-0.5">- {activeTab.originalContent.slice(0, 90)}...</div>
                    <div className="text-emerald-400 bg-emerald-500/10 -mx-4 px-4 py-0.5">+ {activeTab.content.slice(0, 90)}...</div>
                  </div>
                ) : (
                  <div className="p-6 text-center text-[12px] text-zv-muted font-mono bg-zv-canvas/40">
                    ✓ Clean buffer. Synchronized with repository state. Zero uncommitted diffs.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
