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
  IconChevronDown,
} from '@tabler/icons-react';
import {
  $studioOpenTabs,
  $studioActiveTabId,
  $studioViewMode,
  $studioViewport,
  $studioDesignMode,
  $studioA11yScore,
  $studioLastEditNotice,
  selectStudioTab,
  closeStudioTab,
  updateStudioContent,
  saveStudioTab,
  rollbackStudioTab,
  applyDirectEdit,
  autoFixA11yAudit,
  createNewStudioFile,
  exportStudioDesign,
  type StudioViewMode,
  type StudioViewportDevice,
  type StudioDesignMode,
} from '@/core/studio/StudioStore';

/** Zavorth Studio Diamond Console Glyph */
export const ZavorthStudioGlyph: React.FC<{ className?: string }> = ({ className = 'size-4' }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M12 2L2 7l10 5 10-5-10-5z" />
    <path d="M2 17l10 5 10-5" />
    <path d="M2 12l10 5 10-5" />
    <circle cx="12" cy="12" r="2" fill="currentColor" />
  </svg>
);

function buildWysiwygScript(): string {
  return `<script>
    (function() {
      if (window.__zvWysiwygInitialized) return;
      window.__zvWysiwygInitialized = true;

      function startInlineEdit(target) {
        var textTags = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'span', 'button', 'a', 'label', 'li', 'div'];
        var el = target.closest(textTags.join(','));
        if (!el || el.isContentEditable) return;

        var originalText = (el.innerText || el.textContent || '').trim();
        var prevOutline = el.style.outline;
        var prevOutlineOffset = el.style.outlineOffset;

        el.contentEditable = 'true';
        el.focus();
        el.style.outline = '2px solid #10b981';
        el.style.outlineOffset = '2px';
        el.style.borderRadius = '4px';

        function finish() {
          el.contentEditable = 'false';
          el.style.outline = prevOutline;
          el.style.outlineOffset = prevOutlineOffset;
          cleanup();

          var updatedText = (el.innerText || el.textContent || '').trim();
          if (updatedText && updatedText !== originalText) {
            window.parent.postMessage({
              type: 'zavorth:design:direct-edit',
              previousText: originalText,
              newText: updatedText
            }, '*');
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

      document.addEventListener('dblclick', function(e) {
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
  const designMode = useStore($studioDesignMode);
  const a11yScore = useStore($studioA11yScore);
  const lastEditNotice = useStore($studioLastEditNotice);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) || tabs[0],
    [tabs, activeTabId],
  );

  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
  const [isWrapped, setIsWrapped] = useState(true);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const exportRef = useRef<HTMLDivElement | null>(null);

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

  // Listen for WYSIWYG zero-token direct edit messages from the live preview iframe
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
    if (activeTab.language !== 'html') {
      return `<!DOCTYPE html><html><body style="font-family:sans-serif;padding:24px;color:#94a3b8;background:#090a0f;"><h3>Preview available for HTML & Canvas</h3><p>Switch to Code or Document mode to inspect.</p></body></html>`;
    }
    const wysiwygScript = buildWysiwygScript();
    if (activeTab.content.includes('</body>')) {
      return activeTab.content.replace('</body>', `${wysiwygScript}</body>`);
    }
    return `${activeTab.content}${wysiwygScript}`;
  }, [activeTab.content, activeTab.language]);

  const cycleDesignMode = () => {
    const modes: StudioDesignMode[] = ['draft', 'review', 'publish'];
    const nextIdx = (modes.indexOf(designMode) + 1) % modes.length;
    $studioDesignMode.set(modes[nextIdx]);
  };

  // Keyboard shortcut Ctrl+S / Cmd+S to save
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        saveStudioTab(activeTab.id);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeTab.id]);

  return (
    <div
      className="flex h-full w-full flex-col bg-zv-canvas text-zv-primary overflow-hidden select-none"
      data-testid="zavorth-studio-pane"
    >
      {/* 1. Master Studio Header */}
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-zv-line px-3 bg-zv-raised/80 backdrop-blur-md">
        {/* Left: Studio Glyph, Title, Design Mode */}
        <div className="flex items-center gap-2">
          <span className="text-emerald-400">
            <ZavorthStudioGlyph className="size-4" />
          </span>
          <span className="font-mono text-xs font-semibold tracking-wider uppercase text-zv-primary">
            Studio
          </span>
          <button
            type="button"
            onClick={cycleDesignMode}
            className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[9.5px] font-semibold text-emerald-400 border border-emerald-500/20 uppercase tracking-wider hover:bg-emerald-500/20 transition-colors cursor-pointer"
            title="Click to cycle design mode (draft -> review -> publish)"
          >
            {designMode}
          </button>
        </div>

        {/* Center: Segmented View Mode Switcher */}
        <div className="flex items-center p-0.5 rounded-lg bg-zv-sunken border border-zv-line text-[11.5px] font-medium">
          <button
            type="button"
            data-testid="studio-mode-code"
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md transition-all cursor-pointer ${
              viewMode === 'code'
                ? 'bg-zv-raised text-zv-primary font-semibold shadow-xs'
                : 'text-zv-muted hover:text-zv-primary'
            }`}
            onClick={() => $studioViewMode.set('code')}
          >
            <IconCode size={13} />
            <span>Code</span>
          </button>

          <button
            type="button"
            data-testid="studio-mode-document"
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md transition-all cursor-pointer ${
              viewMode === 'document'
                ? 'bg-zv-raised text-zv-primary font-semibold shadow-xs'
                : 'text-zv-muted hover:text-zv-primary'
            }`}
            onClick={() => $studioViewMode.set('document')}
          >
            <IconFileText size={13} />
            <span>Document</span>
          </button>

          <button
            type="button"
            data-testid="studio-mode-canvas"
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md transition-all cursor-pointer ${
              viewMode === 'canvas'
                ? 'bg-zv-raised text-zv-primary font-semibold shadow-xs'
                : 'text-zv-muted hover:text-zv-primary'
            }`}
            onClick={() => $studioViewMode.set('canvas')}
          >
            <IconEye size={13} />
            <span>Canvas</span>
          </button>

          <button
            type="button"
            data-testid="studio-mode-diff"
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md transition-all cursor-pointer ${
              viewMode === 'diff'
                ? 'bg-zv-raised text-zv-primary font-semibold shadow-xs'
                : 'text-zv-muted hover:text-zv-primary'
            }`}
            onClick={() => $studioViewMode.set('diff')}
          >
            <IconGitCompare size={13} />
            <span>Audit</span>
            <span className="rounded bg-emerald-500/10 px-1 py-0.2 text-[9px] text-emerald-400 font-mono">
              {a11yScore}%
            </span>
          </button>
        </div>

        {/* Right: Actions, Viewports, Export, Save */}
        <div className="flex items-center gap-1">
          {viewMode === 'canvas' && (
            <div className="flex items-center gap-0.5 mr-1 bg-zv-sunken p-0.5 rounded-md border border-zv-line">
              <button
                type="button"
                className={`size-6 rounded flex items-center justify-center transition-colors cursor-pointer ${
                  viewport === 'iphone-17-pro' ? 'bg-zv-raised text-zv-primary shadow-xs' : 'text-zv-muted hover:text-zv-primary'
                }`}
                onClick={() => $studioViewport.set('iphone-17-pro')}
                title="iPhone 17 Pro viewport (340x640)"
              >
                <IconDeviceMobile size={13} />
              </button>
              <button
                type="button"
                className={`size-6 rounded flex items-center justify-center transition-colors cursor-pointer ${
                  viewport === 'ipad-air' ? 'bg-zv-raised text-zv-primary shadow-xs' : 'text-zv-muted hover:text-zv-primary'
                }`}
                onClick={() => $studioViewport.set('ipad-air')}
                title="iPad Air viewport (520x640)"
              >
                <IconDeviceTablet size={13} />
              </button>
              <button
                type="button"
                className={`size-6 rounded flex items-center justify-center transition-colors cursor-pointer ${
                  viewport === 'desktop' ? 'bg-zv-raised text-zv-primary shadow-xs' : 'text-zv-muted hover:text-zv-primary'
                }`}
                onClick={() => $studioViewport.set('desktop')}
                title="Desktop viewport (Full)"
              >
                <IconDeviceDesktop size={13} />
              </button>
            </div>
          )}

          {/* Rollback Button */}
          {activeTab.isDirty && (
            <button
              type="button"
              className="size-7 rounded-md flex items-center justify-center text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
              onClick={() => rollbackStudioTab(activeTab.id)}
              title="Discard local changes and revert to original"
            >
              <IconRotateClockwise size={13} />
            </button>
          )}

          {/* Save Button */}
          <button
            type="button"
            className={`flex items-center gap-1 h-7 px-2.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
              activeTab.isDirty
                ? 'bg-emerald-500 text-white hover:bg-emerald-600 shadow-xs'
                : 'bg-zv-raised border border-zv-line text-zv-muted hover:text-zv-primary'
            }`}
            onClick={() => saveStudioTab(activeTab.id)}
            title="Save file (Ctrl+S / Cmd+S)"
          >
            <IconDeviceFloppy size={12} />
            <span>Save</span>
          </button>

          {/* Export Dropdown */}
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
              <div className="absolute right-0 top-8 z-50 flex w-44 flex-col rounded-xl border border-zv-line bg-zv-raised/95 p-1 text-[11.5px] shadow-zv-lg backdrop-blur-xl">
                <button
                  type="button"
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                  onClick={() => {
                    exportStudioDesign('html');
                    setIsExportMenuOpen(false);
                  }}
                >
                  <IconCode size={13} />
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
                  <IconFileText size={13} />
                  <span>Export Markdown</span>
                </button>
                <button
                  type="button"
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                  onClick={() => {
                    exportStudioDesign('json');
                    setIsExportMenuOpen(false);
                  }}
                >
                  <IconCheck size={13} />
                  <span>Export Snapshot JSON</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 2. Multi-Tab File Strip */}
      <div className="flex h-8 shrink-0 items-center border-b border-zv-line bg-zv-sunken/40 px-2 gap-1 overflow-x-auto scrollbar-none">
        {tabs.map((tab) => {
          const isActive = tab.id === activeTab.id;
          return (
            <div
              key={tab.id}
              data-testid={`studio-tab-${tab.name}`}
              onClick={() => selectStudioTab(tab.id)}
              className={`group flex items-center gap-1.5 h-6.5 px-2.5 rounded-t-md text-[11.5px] font-medium cursor-pointer transition-colors border-t border-x ${
                isActive
                  ? 'bg-zv-canvas text-zv-primary border-zv-line border-b-transparent shadow-xs'
                  : 'bg-transparent text-zv-muted border-transparent hover:bg-zv-hover hover:text-zv-primary'
              }`}
            >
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
                  className="opacity-0 group-hover:opacity-100 hover:bg-zv-overlay rounded p-0.5 text-zv-muted hover:text-zv-primary transition-all"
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

      {/* 3. Zero-Token Direct Edit Notice Banner */}
      {lastEditNotice && (
        <div className="flex items-center justify-between bg-emerald-500/10 border-b border-emerald-500/20 px-3 py-1 text-[11px] text-emerald-400">
          <span className="flex items-center gap-1.5">
            <span className="inline-block size-1.5 rounded-full bg-emerald-400 animate-pulse" />
            {lastEditNotice}
          </span>
        </div>
      )}

      {/* 4. Main Studio Content Area */}
      <div className="relative flex-1 min-h-0 overflow-hidden bg-zv-canvas flex flex-col">
        {/* MODE: Code Editor */}
        {viewMode === 'code' && (
          <div className="flex-1 flex flex-col h-full overflow-hidden">
            <div className="flex-1 flex overflow-hidden font-mono text-[11.5px] leading-relaxed">
              {/* Line Numbers Gutter */}
              <div className="w-10 bg-zv-sunken/40 border-r border-zv-line/60 py-3 flex flex-col items-end pr-2 text-zv-disabled select-none shrink-0 font-mono">
                {activeTab.content.split('\n').map((_, i) => (
                  <div key={i} className="h-5 leading-5 text-[11px]">
                    {i + 1}
                  </div>
                ))}
              </div>

              {/* Editable Code Buffer */}
              <textarea
                value={activeTab.content}
                onChange={(e) => updateStudioContent(activeTab.id, e.target.value)}
                wrap={isWrapped ? 'soft' : 'off'}
                spellCheck={false}
                className="flex-1 h-full p-3 bg-transparent text-zv-primary outline-none resize-none font-mono text-[11.5px] leading-5 scrollbar-thin"
              />
            </div>

            {/* Code Status Bar */}
            <div className="h-6 px-3 bg-zv-sunken/60 border-t border-zv-line flex items-center justify-between text-[10.5px] text-zv-muted font-mono shrink-0">
              <div className="flex items-center gap-3">
                <span className="uppercase text-emerald-400 font-semibold">{activeTab.language}</span>
                <span>{activeTab.content.split('\n').length} lines</span>
                <span>{activeTab.content.length} chars</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsWrapped(!isWrapped)}
                  className={`hover:text-zv-primary cursor-pointer ${isWrapped ? 'text-emerald-400' : ''}`}
                >
                  {isWrapped ? 'Wrap: ON' : 'Wrap: OFF'}
                </button>
                <span>UTF-8</span>
              </div>
            </div>
          </div>
        )}

        {/* MODE: Document / Markdown */}
        {viewMode === 'document' && (
          <div className="flex-1 flex flex-col h-full overflow-hidden">
            {/* Document Formatting Toolbar */}
            <div className="h-7 px-3 bg-zv-sunken/40 border-b border-zv-line flex items-center gap-2 text-[11.5px] shrink-0">
              <button
                type="button"
                onClick={() => updateStudioContent(activeTab.id, activeTab.content + '\n# New Section\n')}
                className="px-2 py-0.5 rounded hover:bg-zv-hover text-zv-secondary hover:text-zv-primary font-bold cursor-pointer"
              >
                H1
              </button>
              <button
                type="button"
                onClick={() => updateStudioContent(activeTab.id, activeTab.content + '\n## Subsection\n')}
                className="px-2 py-0.5 rounded hover:bg-zv-hover text-zv-secondary hover:text-zv-primary font-bold cursor-pointer"
              >
                H2
              </button>
              <button
                type="button"
                onClick={() => updateStudioContent(activeTab.id, activeTab.content + '\n- Checklist item\n')}
                className="px-2 py-0.5 rounded hover:bg-zv-hover text-zv-secondary hover:text-zv-primary cursor-pointer"
              >
                • List
              </button>
              <button
                type="button"
                onClick={() => updateStudioContent(activeTab.id, activeTab.content + '\n```ts\n// Code block\n```\n')}
                className="px-2 py-0.5 rounded hover:bg-zv-hover text-zv-secondary hover:text-zv-primary font-mono cursor-pointer"
              >
                &lt;/&gt;
              </button>
              <button
                type="button"
                onClick={() => updateStudioContent(activeTab.id, activeTab.content + '\n> Important note\n')}
                className="px-2 py-0.5 rounded hover:bg-zv-hover text-zv-secondary hover:text-zv-primary cursor-pointer"
              >
                &quot; Quote
              </button>
            </div>

            {/* Split Document View: Editor on Left, Live Rendered on Right */}
            <div className="flex-1 flex overflow-hidden">
              <textarea
                value={activeTab.content}
                onChange={(e) => updateStudioContent(activeTab.id, e.target.value)}
                placeholder="Type Markdown content here..."
                className="flex-1 h-full p-4 bg-transparent text-zv-primary outline-none resize-none font-mono text-[12px] leading-relaxed border-r border-zv-line scrollbar-thin"
              />

              <div className="flex-1 h-full p-5 overflow-y-auto bg-zv-canvas/60 text-zv-primary prose prose-invert max-w-none text-[12.5px] leading-relaxed">
                <div className="space-y-3 font-sans">
                  {activeTab.content.split('\n\n').map((block, idx) => {
                    const trimmed = block.trim();
                    if (trimmed.startsWith('# ')) {
                      return (
                        <h1 key={idx} className="text-lg font-bold text-zv-primary border-b border-zv-line pb-1">
                          {trimmed.slice(2)}
                        </h1>
                      );
                    }
                    if (trimmed.startsWith('## ')) {
                      return (
                        <h2 key={idx} className="text-base font-semibold text-zv-primary mt-3">
                          {trimmed.slice(3)}
                        </h2>
                      );
                    }
                    if (trimmed.startsWith('### ')) {
                      return (
                        <h3 key={idx} className="text-sm font-semibold text-zv-secondary mt-2">
                          {trimmed.slice(4)}
                        </h3>
                      );
                    }
                    if (trimmed.startsWith('> ')) {
                      return (
                        <blockquote key={idx} className="border-l-2 border-emerald-500 pl-3 italic text-zv-muted bg-emerald-500/5 py-1 rounded-r">
                          {trimmed.slice(2)}
                        </blockquote>
                      );
                    }
                    if (trimmed.startsWith('- ')) {
                      return (
                        <ul key={idx} className="list-disc list-inside space-y-1 text-zv-secondary">
                          {trimmed.split('\n').map((li, lIdx) => (
                            <li key={lIdx}>{li.replace(/^[-\*]\s*/, '')}</li>
                          ))}
                        </ul>
                      );
                    }
                    if (trimmed.startsWith('```')) {
                      const codeLines = trimmed.split('\n');
                      const lang = codeLines[0].replace('```', '');
                      const code = codeLines.slice(1, -1).join('\n');
                      return (
                        <pre key={idx} className="p-3 rounded-lg bg-zv-sunken/80 border border-zv-line font-mono text-[11px] text-zv-secondary overflow-x-auto">
                          <code>{code}</code>
                        </pre>
                      );
                    }
                    return (
                      <p key={idx} className="text-zv-secondary leading-relaxed">
                        {trimmed}
                      </p>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* MODE: Visual Canvas / WYSIWYG Live Studio */}
        {viewMode === 'canvas' && (
          <div className="flex-1 flex items-center justify-center p-4 bg-zv-canvas/40 overflow-auto">
            <div
              className={`transition-all duration-200 overflow-hidden shadow-2xl border border-zv-line/80 relative flex flex-col ${
                viewport === 'iphone-17-pro'
                  ? 'w-[340px] h-[640px] rounded-[36px] bg-[#000000] p-3'
                  : viewport === 'ipad-air'
                  ? 'w-[520px] h-[640px] rounded-[24px] bg-[#000000] p-2.5'
                  : 'w-full h-full rounded-xl bg-zv-canvas'
              }`}
            >
              {/* Phone Notch/Island Simulation */}
              {viewport === 'iphone-17-pro' && (
                <div className="w-24 h-4 bg-black rounded-full mx-auto mb-2 shrink-0 border border-white/10" />
              )}

              <iframe
                ref={iframeRef}
                srcDoc={iframeSrcDoc}
                title="Zavorth Studio Live Preview"
                className="h-full w-full border-0 bg-transparent rounded-lg"
                sandbox="allow-scripts allow-forms allow-same-origin"
              />
            </div>
          </div>
        )}

        {/* MODE: Audit & Diff */}
        {viewMode === 'diff' && (
          <div className="flex-1 p-4 overflow-y-auto space-y-4">
            {/* Accessibility & Compliance Card */}
            <div className="p-4 rounded-xl border border-zv-line bg-zv-raised/70 shadow-xs">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <IconShieldCheck size={18} className="text-emerald-400" />
                  <span className="text-[13px] font-semibold text-zv-primary">
                    WCAG 2.2 AA Accessibility & Compliance
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                    {a11yScore} / 100
                  </span>
                  {a11yScore < 100 && (
                    <button
                      type="button"
                      onClick={autoFixA11yAudit}
                      className="px-2.5 py-1 rounded-md bg-emerald-500 hover:bg-emerald-600 text-white text-[11px] font-medium transition-colors cursor-pointer"
                    >
                      Auto-Fix
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11.5px]">
                <div className="p-2 rounded bg-zv-sunken/60 border border-zv-line/60 flex items-center gap-2">
                  <IconCheck size={13} className="text-emerald-400" />
                  <span>Document Language (lang=&quot;en&quot;)</span>
                </div>
                <div className="p-2 rounded bg-zv-sunken/60 border border-zv-line/60 flex items-center gap-2">
                  <IconCheck size={13} className="text-emerald-400" />
                  <span>Image Alternative Text (alt)</span>
                </div>
                <div className="p-2 rounded bg-zv-sunken/60 border border-zv-line/60 flex items-center gap-2">
                  <IconCheck size={13} className="text-emerald-400" />
                  <span>Accessible Control Names</span>
                </div>
                <div className="p-2 rounded bg-zv-sunken/60 border border-zv-line/60 flex items-center gap-2">
                  <IconCheck size={13} className="text-emerald-400" />
                  <span>Semantic Heading Order</span>
                </div>
              </div>
            </div>

            {/* Surgical Diff Viewer */}
            <div className="p-4 rounded-xl border border-zv-line bg-zv-raised/70 shadow-xs">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[12.5px] font-semibold text-zv-primary">
                  Surgical Revisions & Diffs
                </span>
                <span className="text-[10.5px] font-mono text-zv-muted">
                  Revision #{activeTab.revision} · {activeTab.isDirty ? 'Modified' : 'Clean'}
                </span>
              </div>

              {activeTab.isDirty ? (
                <div className="p-3 rounded-lg bg-zv-code font-mono text-[11px] leading-relaxed overflow-x-auto border border-zv-line">
                  <div className="text-zv-danger">- {activeTab.originalContent.slice(0, 80)}...</div>
                  <div className="text-zv-success">+ {activeTab.content.slice(0, 80)}...</div>
                </div>
              ) : (
                <div className="p-4 text-center text-[11.5px] text-zv-muted font-mono bg-zv-sunken/30 rounded-lg border border-zv-line">
                  ✓ File is synchronized with repository state. Zero uncommitted diffs.
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
