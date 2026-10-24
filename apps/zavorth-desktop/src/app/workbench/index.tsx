import { useStore } from '@nanostores/react'
import { useCallback, useEffect, useState, type MouseEvent } from 'react'

import { notify, notifyError } from '@/store/notifications'
import { $currentCwd } from '@/store/session'

import type { WorkbenchTab } from './types'
import { WorkbenchEditor } from './workbench-editor'
import { WorkbenchExplorer } from './workbench-explorer'
import { WorkbenchInspector } from './workbench-inspector'
import { WorkbenchTabs } from './workbench-tabs'
import { WorkbenchTerminal } from './workbench-terminal'

export function WorkbenchView() {
  const currentCwd = useStore($currentCwd).trim()
  const [tabs, setTabs] = useState<WorkbenchTab[]>([])
  const [activeTabId, setActiveTabId] = useState<string | null>(null)
  const [isTerminalOpen, setIsTerminalOpen] = useState(true)
  const [isExplorerOpen, setIsExplorerOpen] = useState(true)
  const [isInspectorOpen, setIsInspectorOpen] = useState(true)
  const [isSaving, setIsSaving] = useState(false)

  const activeTab = tabs.find(tab => tab.id === activeTabId) ?? null

  const handleOpenFile = useCallback(async (filePath: string) => {
    const existing = tabs.find(t => t.path === filePath)
    if (existing) {
      setActiveTabId(existing.id)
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

      setTabs(prev => [...prev, newTab])
      setActiveTabId(filePath)
    } catch (error) {
      notifyError(error, 'Could not open file')
    }
  }, [tabs])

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
      const desktop = window.zavorthDesktop
      if (!desktop?.writeFileText) {
        throw new Error('Direct file writing is not supported on this runtime')
      }

      await desktop.writeFileText({ path: tab.path, text: tab.content })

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

  // Keyboard shortcut Ctrl+S / Cmd+S to save
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        if (activeTab && activeTab.isDirty) {
          e.preventDefault()
          void handleSave(activeTab)
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [activeTab, handleSave])

  return (
    <div className="relative flex h-full w-full min-h-0 min-w-0 overflow-hidden bg-(--ui-bg-chrome) text-foreground">
      {isExplorerOpen && (
        <aside className="w-64 shrink-0 h-full min-h-0 border-r border-(--ui-border-subtle) bg-(--ui-bg-sidebar)">
          <WorkbenchExplorer
            currentCwd={currentCwd}
            onOpenFile={handleOpenFile}
            onOpenFolder={handleOpenFolder}
          />
        </aside>
      )}

      <main className="flex flex-1 min-h-0 min-w-0 flex-col overflow-hidden bg-(--ui-bg-surface)">
        <WorkbenchTabs
          activeTabId={activeTabId}
          onCloseTab={handleCloseTab}
          onSelectTab={setActiveTabId}
          tabs={tabs}
        />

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
          isOpen={isTerminalOpen}
          onToggle={() => setIsTerminalOpen(prev => !prev)}
        />
      </main>

      {isInspectorOpen && (
        <aside className="w-60 shrink-0 h-full min-h-0 border-l border-(--ui-border-subtle) bg-(--ui-bg-sidebar)">
          <WorkbenchInspector
            activeTab={activeTab}
            currentCwd={currentCwd}
          />
        </aside>
      )}
    </div>
  )
}
