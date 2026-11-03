import { useStore } from '@nanostores/react'
import {
  IconLayoutBottombar,
  IconLayoutSidebar,
  IconLayoutSidebarRight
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
  const [terminalHeight, setTerminalHeight] = useState(200)
  const [isExplorerOpen, setIsExplorerOpen] = useState(true)
  const [explorerWidth, setExplorerWidth] = useState(260)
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

  return (
    <div className="relative flex h-full w-full min-h-0 min-w-0 overflow-hidden bg-[#14161a] text-slate-200">
      {/* 1. Left Explorer Pane */}
      {isExplorerOpen && (
        <>
          <aside
            style={{ width: `${explorerWidth}px` }}
            className="shrink-0 h-full min-h-0 border-r border-white/[0.06] bg-[#16171b] overflow-hidden"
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
            title="Drag to resize explorer (or double click to collapse)"
          >
            <div className="absolute inset-y-0 left-0 w-px bg-white/[0.06] group-hover:bg-emerald-400 transition-colors" />
          </div>
        </>
      )}

      {/* 2. Center Zone (Tabs + Editor + Terminal) */}
      <main className="flex flex-1 min-h-0 min-w-0 flex-col overflow-hidden bg-[#18191f]">
        <div className="flex h-9 items-center justify-between border-b border-white/[0.06] bg-[#141518]/90 pr-2">
          <div className="flex flex-1 min-w-0 items-center">
            <WorkbenchTabs
              activeTabId={activeTabId}
              onCloseTab={handleCloseTab}
              onSelectTab={handleSelectTab}
              tabs={tabs}
            />
          </div>

          {/* Antigravity-grade Canonical Layout Toggles */}
          <div className="flex items-center gap-1 shrink-0 pl-2">
            <button
              type="button"
              onClick={() => setIsExplorerOpen(prev => !prev)}
              className={cn(
                'flex size-7 items-center justify-center rounded-md transition-colors cursor-pointer',
                isExplorerOpen
                  ? 'bg-white/[0.08] text-slate-100 shadow-xs'
                  : 'text-slate-500 hover:bg-white/[0.04] hover:text-slate-300'
              )}
              title="Alternar Explorador (Ctrl+B)"
            >
              <IconLayoutSidebar className="size-4" stroke={1.75} />
            </button>

            <button
              type="button"
              onClick={() => setIsTerminalOpen(prev => !prev)}
              className={cn(
                'flex size-7 items-center justify-center rounded-md transition-colors cursor-pointer',
                isTerminalOpen
                  ? 'bg-white/[0.08] text-slate-100 shadow-xs'
                  : 'text-slate-500 hover:bg-white/[0.04] hover:text-slate-300'
              )}
              title="Alternar Terminal (Ctrl+` / Ctrl+J)"
            >
              <IconLayoutBottombar className="size-4" stroke={1.75} />
            </button>

            <button
              type="button"
              onClick={() => setIsAgentOpen(prev => !prev)}
              className={cn(
                'flex size-7 items-center justify-center rounded-md transition-colors cursor-pointer',
                isAgentOpen
                  ? 'bg-white/[0.08] text-slate-100 shadow-xs'
                  : 'text-slate-500 hover:bg-white/[0.04] hover:text-slate-300'
              )}
              title="Alternar Agente Copilot (Ctrl+L)"
            >
              <IconLayoutSidebarRight className="size-4" stroke={1.75} />
            </button>
          </div>
        </div>

        <div className="relative flex flex-1 min-h-0 min-w-0 flex-col overflow-hidden">
          <WorkbenchEditor
            activeTab={activeTab}
            isSaving={isSaving}
            onContentChange={handleContentChange}
            onOpenFolder={handleOpenFolder}
            onSave={handleSave}
          />
        </div>

        <WorkbenchTerminal
          height={terminalHeight}
          isOpen={isTerminalOpen}
          onHeightChange={setTerminalHeight}
          onToggle={() => setIsTerminalOpen(prev => !prev)}
        />
      </main>

      {/* 3. Right Sovereign Agent Copilot Pane */}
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
  )
}
