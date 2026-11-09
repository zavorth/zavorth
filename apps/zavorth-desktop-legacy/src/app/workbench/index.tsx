import { useStore } from '@nanostores/react'
import {
  IconChevronDown,
  IconColumns,
  IconDots,
  IconGitBranch,
  IconLayoutBottombar,
  IconLayoutSidebar,
  IconLayoutSidebarRight,
  IconMinus,
  IconPlayerPlay,
  IconSettings,
  IconSquare,
  IconX
} from '@tabler/icons-react'
import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react'

import { setTreeSideCollapsed } from '@/components/pane-shell/tree/store'
import { readDesktopFileText, writeDesktopFileText } from '@/lib/desktop-fs'
import { cn } from '@/lib/utils'
import { closeBotScreen } from '@/store/bot-screen'
import { $revealInTreeRequest, setFileBrowserOpen, setSidebarOpen } from '@/store/layout'
import { notify, notifyError } from '@/store/notifications'
import { closeReview } from '@/store/review'
import { $currentCwd } from '@/store/session'
import { closeStudio } from '@/store/studio'

import type { WorkbenchTab } from './types'
import { WorkbenchAgentPane } from './workbench-agent'
import { WorkbenchEditor } from './workbench-editor'
import { WorkbenchExplorer } from './workbench-explorer'
import { WorkbenchTabs } from './workbench-tabs'
import { WorkbenchTerminal } from './workbench-terminal'

export function WorkbenchView() {
  const rawCwd = useStore($currentCwd).trim()
  const currentCwd = rawCwd || 'C:/DEV WORKSPACE/Projetos/Zavorth'
  const [tabs, setTabs] = useState<WorkbenchTab[]>([])
  const [activeTabId, setActiveTabId] = useState<string | null>(null)
  const [isTerminalOpen, setIsTerminalOpen] = useState(true)
  const [terminalHeight, setTerminalHeight] = useState(190)
  const [isExplorerOpen, setIsExplorerOpen] = useState(true)
  const [explorerWidth, setExplorerWidth] = useState(240)
  const [isAgentOpen, setIsAgentOpen] = useState(true)
  const [agentWidth, setAgentWidth] = useState(380)
  const [isSaving, setIsSaving] = useState(false)

  // Collapse external navigation rails when entering workbench so IDE has 100% full screen bleed
  useEffect(() => {
    setSidebarOpen(false)
    setFileBrowserOpen(false)
    closeStudio()
    closeBotScreen()
    closeReview()
    setTreeSideCollapsed('right', true)
  }, [])

  const activeTab = tabs.find(tab => tab.id === activeTabId) ?? null

  const handleOpenFile = useCallback(async (filePath: string) => {
    const existing = tabs.find(t => t.path === filePath)
    if (existing) {
      setActiveTabId(existing.id)
      $revealInTreeRequest.set(filePath)
      return
    }

    try {
      const isPdf = filePath.toLowerCase().endsWith('.pdf')
      let text = ''
      let dataUrl: string | undefined
      let byteSize: number | undefined
      let language = 'json'

      if (isPdf) {
        language = 'pdf'
        const desktop = window.zavorthDesktop
        if (desktop?.readFileDataUrl) {
          dataUrl = await desktop.readFileDataUrl(filePath)
        }
      } else {
        try {
          const res = await readDesktopFileText(filePath)
          text = typeof res?.text === 'string' ? res.text : ''
          byteSize = res?.byteSize
          language = res?.language || (filePath.endsWith('.json') ? 'json' : 'typescript')
        } catch {
          // Dev fallback for package.json
          if (filePath.endsWith('package.json')) {
            text = JSON.stringify({
              name: "zavorth-workspace",
              version: "2.4.0",
              private: true,
              description: "Sovereign Agentic Operating System & Autonomous Cognitive Engine",
              workspaces: ["apps/*", "packages/*"],
              scripts: {
                "dev": "turbo run dev",
                "build": "turbo run build",
                "test": "turbo run test",
                "typecheck": "turbo run typecheck",
                "lint": "eslint ."
              },
              dependencies: {
                "react": "^19.0.0",
                "react-dom": "^19.0.0",
                "lucide-react": "^0.460.0",
                "nanostores": "^0.11.3",
                "@nanostores/react": "^0.8.0",
                "tailwindcss": "^4.0.0"
              },
              engines: {
                "node": ">=22.0.0"
              }
            }, null, 2)
            byteSize = text.length
            language = 'json'
          }
        }
      }

      const fileName = filePath.split(/[\\/]+/).filter(Boolean).pop() ?? filePath
      const lineCount = text ? text.split('\n').length : 0

      const newTab: WorkbenchTab = {
        byteSize,
        content: text,
        dataUrl,
        id: filePath,
        isDirty: false,
        language,
        lineCount,
        name: fileName,
        originalContent: text,
        path: filePath
      }

      setTabs(prev => (prev.some(t => t.id === newTab.id) ? prev : [...prev, newTab]))
      setActiveTabId(filePath)
      $revealInTreeRequest.set(filePath)
    } catch (error) {
      notifyError(error, 'Could not open file')
    }
  }, [tabs])

  const handleSelectTab = useCallback((id: string) => {
    setActiveTabId(id)
    $revealInTreeRequest.set(id)
  }, [])

  const initialOpenedRef = useRef(false)
  useEffect(() => {
    if (!initialOpenedRef.current && currentCwd) {
      initialOpenedRef.current = true
      const defaultPath = `${currentCwd.replace(/\\/g, '/')}/package.json`
      void handleOpenFile(defaultPath)
    }
  }, [currentCwd, handleOpenFile])

  const handleCloseTab = useCallback((tabId: string, event: MouseEvent) => {
    event.stopPropagation()
    setTabs(prev => {
      const next = prev.filter(t => t.id !== tabId)
      if (activeTabId === tabId) {
        setActiveTabId(next.length > 0 ? next[next.length - 1].id : null)
      }
      return next
    })
  }, [activeTabId])

  const handleContentChange = useCallback((tabId: string, content: string) => {
    setTabs(prev =>
      prev.map(tab => {
        if (tab.id !== tabId) return tab
        return {
          ...tab,
          content,
          isDirty: content !== tab.originalContent,
          lineCount: content.split('\n').length
        }
      })
    )
  }, [])

  const handleSave = useCallback(async (tab: WorkbenchTab) => {
    try {
      setIsSaving(true)
      await writeDesktopFileText(tab.path, tab.content)

      setTabs(prev =>
        prev.map(t => {
          if (t.id !== tab.id) return t
          return {
            ...t,
            isDirty: false,
            originalContent: tab.content
          }
        })
      )

      notify({
        durationMs: 2500,
        icon: 'check',
        kind: 'info',
        message: tab.name,
        title: 'Saved successfully'
      })
    } catch (error) {
      notifyError(error, 'Failed to save file')
    } finally {
      setIsSaving(false)
    }
  }, [])

  const handleOpenFolder = useCallback(async () => {
    try {
      const desktop = window.zavorthDesktop
      if (!desktop?.selectPaths) {
        return
      }

      const paths = await desktop.selectPaths({
        directories: true,
        multiple: false
      })

      if (paths && paths.length > 0 && paths[0]) {
        $currentCwd.set(paths[0])
      }
    } catch (error) {
      notifyError(error, 'Could not open folder')
    }
  }, [])

  // Keyboard shortcuts: Ctrl+S (save), Ctrl+B (toggle explorer), Ctrl+` / Ctrl+J (toggle terminal), Ctrl+L (toggle copilot), Ctrl+O (open folder)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey) {
        if (e.key.toLowerCase() === 's') {
          if (activeTab && activeTab.isDirty) {
            e.preventDefault()
            void handleSave(activeTab)
          }
        } else if (e.key.toLowerCase() === 'b' && !e.shiftKey) {
          e.preventDefault()
          setIsExplorerOpen(prev => !prev)
        } else if (e.key.toLowerCase() === 'l') {
          e.preventDefault()
          setIsAgentOpen(prev => !prev)
        } else if (e.key === '`' || (e.key.toLowerCase() === 'j' && !e.shiftKey)) {
          e.preventDefault()
          setIsTerminalOpen(prev => !prev)
        } else if (e.key.toLowerCase() === 'o') {
          e.preventDefault()
          void handleOpenFolder()
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [activeTab, handleSave, handleOpenFolder])

  const rootFolderName = currentCwd
    ? (currentCwd.split(/[\\/]+/).filter(Boolean).pop() ?? currentCwd)
    : 'DEV WORKSPACE'

  return (
    <div className="relative flex h-full w-full min-h-0 min-w-0 flex-col overflow-hidden bg-[#0d0e12] text-slate-200 font-sans select-none">
      {/* 1. TOP WINDOW & MENU BAR */}
      <header className="flex h-8 shrink-0 items-center justify-between border-b border-white/[0.04] bg-[#0d0e12] px-2 text-xs text-slate-400">
        {/* Left: Brand Glyph & Menu Options */}
        <div className="flex items-center gap-3">
          {/* Sovereign Chevron Mark */}
          <div className="flex size-5 items-center justify-center text-emerald-400">
            <svg className="size-3.5 fill-current" viewBox="0 0 24 24">
              <path d="M12 2L1 21h22L12 2zm0 4.5l6.5 11.5h-13L12 6.5z" />
            </svg>
          </div>

          {/* Canonical Menus */}
          <nav className="flex items-center gap-0.5 text-[11px] text-slate-300">
            {['File', 'Edit', 'Selection', 'View', 'Go', 'Run', 'Terminal', 'Help'].map(item => (
              <button
                key={item}
                type="button"
                className="px-2 py-0.5 rounded hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer"
              >
                {item}
              </button>
            ))}
          </nav>
        </div>

        {/* Center: Title Bar */}
        <div className="hidden md:flex items-center gap-2 text-[11px] text-slate-400 font-normal">
          <span className="font-semibold text-slate-300">{rootFolderName}</span>
          <span>-</span>
          <span>Workbench IDE</span>
          <span>-</span>
          <span className="text-slate-300">{activeTab?.name || 'Workspace'}</span>
        </div>

        {/* Right: Window & Layout Controls */}
        <div className="flex items-center gap-1">
          {/* Layout Toggles */}
          <button
            type="button"
            onClick={() => setIsExplorerOpen(prev => !prev)}
            className={cn(
              'flex size-6 items-center justify-center rounded transition-colors cursor-pointer',
              isExplorerOpen ? 'text-slate-200 bg-white/[0.08]' : 'text-slate-500 hover:text-slate-300'
            )}
            title="Toggle Explorer (Ctrl+B)"
          >
            <IconLayoutSidebar className="size-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setIsTerminalOpen(prev => !prev)}
            className={cn(
              'flex size-6 items-center justify-center rounded transition-colors cursor-pointer',
              isTerminalOpen ? 'text-slate-200 bg-white/[0.08]' : 'text-slate-500 hover:text-slate-300'
            )}
            title="Toggle Terminal (Ctrl+`)"
          >
            <IconLayoutBottombar className="size-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setIsAgentOpen(prev => !prev)}
            className={cn(
              'flex size-6 items-center justify-center rounded transition-colors cursor-pointer',
              isAgentOpen ? 'text-slate-200 bg-white/[0.08]' : 'text-slate-500 hover:text-slate-300'
            )}
            title="Toggle Copilot Agent (Ctrl+L)"
          >
            <IconLayoutSidebarRight className="size-3.5" />
          </button>

          <div className="h-3 w-px bg-white/[0.08] mx-1" />

          {/* Settings */}
          <button
            type="button"
            className="flex size-6 items-center justify-center rounded text-slate-400 hover:text-slate-200 hover:bg-white/[0.06] transition-colors cursor-pointer"
            title="Settings"
          >
            <IconSettings className="size-3.5" />
          </button>

          {/* Window Control Buttons */}
          <div className="flex items-center">
            <button
              type="button"
              className="flex size-6 items-center justify-center rounded text-slate-400 hover:bg-white/[0.06] hover:text-slate-200 transition-colors"
              title="Minimize"
            >
              <IconMinus className="size-3" />
            </button>
            <button
              type="button"
              className="flex size-6 items-center justify-center rounded text-slate-400 hover:bg-white/[0.06] hover:text-slate-200 transition-colors"
              title="Maximize"
            >
              <IconSquare className="size-2.5" />
            </button>
            <button
              type="button"
              className="flex size-6 items-center justify-center rounded text-slate-400 hover:bg-red-500/80 hover:text-white transition-colors"
              title="Close"
            >
              <IconX className="size-3" />
            </button>
          </div>
        </div>
      </header>

      {/* 2. MAIN WORKSPACE BODY (Explorer + Editor + Agent) */}
      <div className="relative flex flex-1 min-h-0 min-w-0 overflow-hidden bg-[#0d0e12]">
        {/* Left Explorer Pane */}
        {isExplorerOpen && (
          <>
            <aside
              style={{ width: `${explorerWidth}px` }}
              className="shrink-0 h-full min-h-0 border-r border-white/[0.04] bg-[#121215] overflow-hidden"
            >
              <WorkbenchExplorer
                currentCwd={currentCwd}
                onOpenFile={handleOpenFile}
                onOpenFolder={handleOpenFolder}
              />
            </aside>
            <div
              role="separator"
              aria-orientation="vertical"
              tabIndex={0}
              onDoubleClick={() => setIsExplorerOpen(prev => !prev)}
              onMouseDown={e => {
                e.preventDefault()
                const startX = e.clientX
                const startWidth = explorerWidth
                const onMouseMove = (moveEvent: globalThis.MouseEvent) => {
                  const nextWidth = Math.max(180, Math.min(500, startWidth + (moveEvent.clientX - startX)))
                  setExplorerWidth(nextWidth)
                }
                const onMouseUp = () => {
                  window.removeEventListener('mousemove', onMouseMove)
                  window.removeEventListener('mouseup', onMouseUp)
                }
                window.addEventListener('mousemove', onMouseMove)
                window.addEventListener('mouseup', onMouseUp)
              }}
              className="group relative w-1 hover:w-1.5 shrink-0 bg-white/[0.04] hover:bg-emerald-500/80 active:bg-emerald-500 cursor-col-resize transition-all z-10"
              title="Drag to resize explorer"
            >
              <div className="absolute inset-y-0 left-0 w-px bg-white/[0.04] group-hover:bg-emerald-400 transition-colors" />
            </div>
          </>
        )}

        {/* Center Zone: Tabs Bar + Editor + Terminal */}
        <main className="flex flex-1 min-h-0 min-w-0 flex-col overflow-hidden bg-[#18181b]">
          {/* Tabs Strip with Split / Review controls */}
          <div className="flex h-9 items-center justify-between border-b border-white/[0.04] bg-[#121215] pr-2">
            <div className="flex flex-1 min-w-0 items-center">
              <WorkbenchTabs
                activeTabId={activeTabId}
                onCloseTab={handleCloseTab}
                onSelectTab={handleSelectTab}
                tabs={tabs}
              />
            </div>

            {/* Editor Action Bar */}
            <div className="flex items-center gap-1.5 shrink-0 pl-2">
              <button
                type="button"
                className="flex size-6 items-center justify-center rounded text-slate-400 hover:text-slate-200 hover:bg-white/[0.06] transition-colors cursor-pointer"
                title="Split Editor Right"
              >
                <IconColumns className="size-3.5" />
              </button>

              <button
                type="button"
                className="flex items-center gap-1 px-2 py-0.5 rounded text-[11px] text-slate-300 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
                title="Review Diff / Preview"
              >
                <span>Review</span>
                <IconChevronDown className="size-3 text-slate-400" />
              </button>

              <button
                type="button"
                className="flex size-6 items-center justify-center rounded text-slate-400 hover:text-slate-200 hover:bg-white/[0.06] transition-colors cursor-pointer"
                title="More Actions"
              >
                <IconDots className="size-3.5" />
              </button>
            </div>
          </div>

          {/* Editor Body */}
          <div className="relative flex flex-1 min-h-0 min-w-0 flex-col overflow-hidden">
            <WorkbenchEditor
              activeTab={activeTab}
              isSaving={isSaving}
              onContentChange={handleContentChange}
              onOpenFolder={handleOpenFolder}
              onSave={handleSave}
            />
          </div>

          {/* Collapsible Bottom Terminal */}
          <WorkbenchTerminal
            height={terminalHeight}
            isOpen={isTerminalOpen}
            onHeightChange={setTerminalHeight}
            onToggle={() => setIsTerminalOpen(prev => !prev)}
          />
        </main>

        {/* Right Sovereign Copilot Agent Pane */}
        {isAgentOpen && (
          <WorkbenchAgentPane
            activeTab={activeTab}
            currentCwd={currentCwd}
            onClose={() => setIsAgentOpen(false)}
            onWidthChange={setAgentWidth}
            width={agentWidth}
          />
        )}
      </div>

      {/* 3. BOTTOM STATUS BAR */}
      <footer className="flex h-5 shrink-0 items-center justify-between bg-[#007acc] text-white text-[11px] font-sans px-2 z-20 select-none">
        {/* Left: Remote indicator + Git Branch + Problems */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 font-semibold">
            <svg className="size-3 fill-current" viewBox="0 0 24 24">
              <path d="M14 6l6 6-6 6M10 18l-6-6 6-6" stroke="currentColor" strokeWidth="2.5" fill="none" />
            </svg>
          </div>

          <div className="flex items-center gap-1 font-mono hover:bg-white/[0.15] px-1.5 py-0.2 rounded transition-colors cursor-pointer">
            <IconGitBranch className="size-3" stroke={2} />
            <span>codex/studio-phase1-audit-fixes</span>
          </div>

          <div className="flex items-center gap-1.5 text-white/90 hover:bg-white/[0.15] px-1.5 py-0.2 rounded transition-colors cursor-pointer">
            <span className="flex items-center gap-0.5">
              <span>⊗</span>
              <span>0</span>
            </span>
            <span className="flex items-center gap-0.5">
              <span>▲</span>
              <span>0</span>
            </span>
          </div>
        </div>

        {/* Right: Tab Settings, Settings, Encoding, Spacing */}
        <div className="flex items-center gap-3 text-white/90">
          <button
            type="button"
            className="hover:bg-white/[0.15] px-1.5 py-0.2 rounded transition-colors cursor-pointer"
          >
            Tab Settings
          </button>
          <button
            type="button"
            className="hover:bg-white/[0.15] px-1.5 py-0.2 rounded transition-colors cursor-pointer"
          >
            Workbench Settings
          </button>
          <span className="font-mono">UTF-8</span>
          <span className="font-mono">Spaces: 2</span>
          <span className="font-mono">Ln 1, Col 1</span>
        </div>
      </footer>
    </div>
  )
}
