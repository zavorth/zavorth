import { useStore } from '@nanostores/react'
import { useCallback, useEffect, useState, type MouseEvent } from 'react'

import { PanelLeft, PanelRight, Terminal as TerminalIcon } from '@/lib/icons'
import { AnimatedIcon } from '@/components/ui/animated-icon'
import { cn } from '@/lib/utils'
import { notify, notifyError } from '@/store/notifications'
import { $revealInTreeRequest, setFileBrowserOpen } from '@/store/layout'
import { openCommandPalette } from '@/store/command-palette'
import { closeStudio, toggleStudio } from '@/store/studio'
import { closeBotScreen } from '@/store/bot-screen'
import { closeReview } from '@/store/review'
import { setTreeSideCollapsed } from '@/components/pane-shell/tree/store'
import { $currentCwd } from '@/store/session'
import { writeDesktopFileText } from '@/lib/desktop-fs'

import type { WorkbenchTab } from './types'
import { WorkbenchEditor } from './workbench-editor'
import { WorkbenchExplorer } from './workbench-explorer'
import { WorkbenchTabs } from './workbench-tabs'
import { WorkbenchTerminal } from './workbench-terminal'

export function WorkbenchView() {
  const currentCwd = useStore($currentCwd).trim()
  const [tabs, setTabs] = useState<WorkbenchTab[]>([])
  const [activeTabId, setActiveTabId] = useState<string | null>(null)
  const [isTerminalOpen, setIsTerminalOpen] = useState(true)
  const [terminalHeight, setTerminalHeight] = useState(200)
  const [isExplorerOpen, setIsExplorerOpen] = useState(true)
  const [explorerWidth, setExplorerWidth] = useState(280)
  const [isSaving, setIsSaving] = useState(false)

  // Collapse auxiliary chat panels and side rails when entering workbench so IDE has full width
  useEffect(() => {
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
      const desktop = window.zavorthDesktop
      if (!desktop?.readFileText) {
        throw new Error('Desktop filesystem bridge is unavailable')
      }

      const isPdf = filePath.toLowerCase().endsWith('.pdf')
      let text = ''
      let dataUrl: string | undefined
      let byteSize: number | undefined
      let language = 'text'

      if (isPdf) {
        language = 'pdf'
        if (desktop.readFileDataUrl) {
          dataUrl = await desktop.readFileDataUrl(filePath)
        }
      } else {
        const res = await desktop.readFileText(filePath)
        text = typeof res?.text === 'string' ? res.text : ''
        byteSize = res?.byteSize
        language = res?.language || 'text'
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

  useEffect(() => {
    if (tabs.length === 0 && currentCwd) {
      const defaultPath = `${currentCwd.replace(/\\/g, '/')}/package.json`
      void handleOpenFile(defaultPath)
    }
  }, [currentCwd, handleOpenFile, tabs.length])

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

  // Keyboard shortcuts: Ctrl+O (open folder), Ctrl+P (quick open), Ctrl+S (save), Ctrl+B (toggle explorer), Ctrl+` (toggle terminal), Ctrl+Shift+B (toggle studio)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey) {
        const key = e.key.toLowerCase()
        if (key === 'o') {
          e.preventDefault()
          void handleOpenFolder()
        } else if (key === 'p') {
          e.preventDefault()
          openCommandPalette()
        } else if (key === 's') {
          e.preventDefault()
          if (activeTab) {
            void handleSave(activeTab)
          }
        } else if (key === 'b' && !e.shiftKey) {
          e.preventDefault()
          setIsExplorerOpen(prev => !prev)
        } else if (key === 'b' && e.shiftKey) {
          e.preventDefault()
          toggleStudio()
        } else if (e.key === '`') {
          e.preventDefault()
          setIsTerminalOpen(prev => !prev)
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [activeTab, handleOpenFolder, handleSave])

  return (
    <div className="relative flex h-full w-full min-h-0 min-w-0 overflow-hidden bg-[#0c0f17] text-slate-100 select-none">
      {isExplorerOpen && (
        <>
          <aside
            style={{ width: `${explorerWidth}px` }}
            className="shrink-0 h-full min-h-0 border-r border-white/[0.06] bg-[#080b11] overflow-hidden"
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
              document.body.style.cursor = 'col-resize'
              document.body.style.userSelect = 'none'

              const onMouseMove = (moveEvent: globalThis.MouseEvent) => {
                const nextWidth = Math.max(180, Math.min(600, startWidth + (moveEvent.clientX - startX)))
                setExplorerWidth(nextWidth)
              }
              const onMouseUp = () => {
                document.body.style.cursor = ''
                document.body.style.userSelect = ''
                window.removeEventListener('mousemove', onMouseMove)
                window.removeEventListener('mouseup', onMouseUp)
              }
              window.addEventListener('mousemove', onMouseMove)
              window.addEventListener('mouseup', onMouseUp)
            }}
            className="group relative w-2 -mr-1 shrink-0 cursor-col-resize z-20"
            title="Drag to resize explorer (double-click to collapse)"
          >
            <div className="absolute inset-y-0 left-1 w-px bg-white/[0.06] group-hover:bg-sky-400/80 group-active:bg-sky-400 transition-colors" />
          </div>
        </>
      )}

      <main className="flex flex-1 min-h-0 min-w-0 flex-col overflow-hidden bg-[#0c0f17]">
        <div className="flex h-9 items-center justify-between border-b border-white/[0.06] bg-[#0a0d14]/90 pr-2 backdrop-blur-md">
          <div className="flex flex-1 min-w-0 items-center">
            {!isExplorerOpen && (
              <button
                type="button"
                onClick={() => setIsExplorerOpen(true)}
                className="flex items-center justify-center px-2 py-1 ml-1 text-slate-400 hover:text-slate-100 transition-colors cursor-pointer"
                title="Show Explorer (Ctrl+B)"
              >
                <PanelLeft className="size-4" />
              </button>
            )}
            <WorkbenchTabs
              activeTabId={activeTabId}
              onCloseTab={handleCloseTab}
              onSelectTab={handleSelectTab}
              tabs={tabs}
            />
          </div>

          <div className="flex items-center gap-1 shrink-0 pl-2">
            <button
              type="button"
              onClick={() => setIsTerminalOpen(prev => !prev)}
              className={cn(
                'flex items-center gap-1.5 px-2 py-1 text-xs rounded transition-colors cursor-pointer',
                isTerminalOpen
                  ? 'bg-white/[0.08] text-slate-100 border border-white/10'
                  : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
              )}
              title="Toggle Terminal (Ctrl+`)"
            >
              <TerminalIcon className="size-3.5" />
              <span className="font-mono text-[10px]">Terminal</span>
            </button>

            <button
              type="button"
              onClick={() => toggleStudio()}
              className="flex items-center gap-1.5 px-2 py-1 text-xs rounded text-slate-400 hover:bg-white/[0.04] hover:text-slate-200 transition-colors cursor-pointer"
              title="Toggle Studio (Ctrl+Shift+B)"
            >
              <PanelRight className="size-3.5" />
            </button>
          </div>
        </div>

        <div className="relative flex flex-1 min-h-0 min-w-0 flex-col overflow-hidden bg-[#0c0f17]">
          <WorkbenchEditor
            activeTab={activeTab}
            isSaving={isSaving}
            onContentChange={handleContentChange}
            onOpenFolder={handleOpenFolder}
            onQuickOpen={() => openCommandPalette()}
            onSave={handleSave}
            onToggleTerminal={() => setIsTerminalOpen(prev => !prev)}
          />
        </div>

        <WorkbenchTerminal
          height={terminalHeight}
          isOpen={isTerminalOpen}
          onHeightChange={setTerminalHeight}
          onToggle={() => setIsTerminalOpen(prev => !prev)}
        />
      </main>
    </div>
  )
}
