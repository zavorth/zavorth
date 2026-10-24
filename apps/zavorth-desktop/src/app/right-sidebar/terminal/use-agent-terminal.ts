import { FitAddon } from '@xterm/addon-fit'
import { Unicode11Addon } from '@xterm/addon-unicode11'
import { WebglAddon } from '@xterm/addon-webgl'
import { Terminal } from '@xterm/xterm'
import { useEffect, useRef } from 'react'

import { writeClipboardText } from '@/components/ui/copy-button'
import { markRightPanePerf } from '@/debug/right-pane-events'
import { triggerHaptic } from '@/lib/haptics'
import { useTheme } from '@/themes/context'

import { observeActiveTerminalResize } from './active-resize'
import { registerAgentTerminalWriter } from './agent-terminal-stream'
import { makeTerminalReader, registerTerminalReader } from './buffer'
import { mirrorSelection, terminalClipboardIntent } from './clipboard'
import { terminalLinkHandler, terminalWebLinksAddon } from './links'
import { isMacPlatform, resolveSurfaceColor, terminalTheme } from './selection'
import { registerTerminalContextMenu } from './terminal-context-menu'
import { prepareTerminalFontFamily } from './terminal-font'
import { useTerminalFontController } from './use-terminal-font'

export function useAgentTerminal({ active, id, procId }: { active: boolean; id: string; procId: string }) {
  const { renderedMode, theme, themeName } = useTheme()
  const hostRef = useRef<HTMLDivElement | null>(null)
  const termRef = useRef<Terminal | null>(null)
  const webglRef = useRef<WebglAddon | null>(null)
  const fitRef = useRef<((visible: boolean) => void) | null>(null)
  const initialActiveFitRef = useRef(false)
  const { latestFontFamilyRef, mountedRef } = useTerminalFontController({ fitRef, termRef, webglRef })

  const surfaceTheme = () => {
    const ansi = renderedMode === 'dark' ? (theme.darkTerminal ?? theme.terminal) : theme.terminal
    const base = terminalTheme(renderedMode, ansi)
    const surface = resolveSurfaceColor(base.background ?? '#ffffff')

    return { ...base, background: surface, cursorAccent: surface }
  }

  useEffect(() => {
    const host = hostRef.current

    if (!host) {
      return
    }

    let isDisposed = false
    let unregisterWriter = () => {}
    let unregisterReader = () => {}

    const term = new Terminal({
      allowProposedApi: true,
      allowTransparency: false,
      convertEol: true,
      cursorBlink: false,
      disableStdin: true,
      fontFamily: latestFontFamilyRef.current,
      fontSize: 11,
      fontWeight: 'normal',
      fontWeightBold: 'bold',
      letterSpacing: 0,
      lineHeight: 1.12,
      linkHandler: terminalLinkHandler,
      minimumContrastRatio: 4.5,
      scrollback: 1000,
      theme: surfaceTheme()
    })

    const fit = new FitAddon()
    term.loadAddon(fit)
    term.loadAddon(new Unicode11Addon())
    term.loadAddon(terminalWebLinksAddon())
    term.unicode.activeVersion = '11'

    const selectionDisposable = term.onSelectionChange(() => mirrorSelection(host, term.getSelection()))

    const contextMenuDisposable = registerTerminalContextMenu(host, {
      getSelection: () => term.getSelection(),
      paste: null,
      selectAll: () => term.selectAll()
    })

    term.attachCustomKeyEventHandler(event => {
      const intent = terminalClipboardIntent(event, {
        hasSelection: Boolean(term.getSelection()),
        isMac: isMacPlatform()
      })

      if (intent !== 'copy') {
        return true
      }

      event.preventDefault()
      void writeClipboardText(term.getSelection()).catch(() => {
        // Clipboard unavailable
      })
      term.clearSelection()
      triggerHaptic('selection')

      return false
    })

    fitRef.current = visible => {
      if (host.clientWidth > 0 && host.clientHeight > 0) {
        try {
          fit.fit()
          markRightPanePerf(visible ? 'terminal-fit-active' : 'terminal-fit-hidden', id)
        } catch {
          // Mid-transition layout
        }
      }
    }

    const mount = () => {
      if (isDisposed || !host.isConnected) {
        return
      }

      term.open(host)
      termRef.current = term
      mountedRef.current = true

      try {
        const webgl = new WebglAddon()
        webgl.onContextLoss(() => {
          webgl.dispose()
          webglRef.current = null
        })
        term.loadAddon(webgl)
        webglRef.current = webgl
      } catch {
        // DOM renderer fallback
      }

      fitRef.current?.(active)
      initialActiveFitRef.current = active

      unregisterWriter = registerAgentTerminalWriter(procId, chunk => term.write(chunk))
      unregisterReader = registerTerminalReader(id, makeTerminalReader(term))
    }

    void prepareTerminalFontFamily(
      () => latestFontFamilyRef.current,
      () => !isDisposed && host.isConnected
    ).then(fontFamily => {
      if (!fontFamily) {
        return
      }

      term.options.fontFamily = fontFamily
      mount()
    })

    return () => {
      isDisposed = true
      mountedRef.current = false
      unregisterWriter()
      unregisterReader()
      selectionDisposable.dispose()
      contextMenuDisposable()
      fitRef.current = null
      term.dispose()
      termRef.current = null
      webglRef.current = null
    }
  }, [id, procId])

  useEffect(() => {
    const term = termRef.current
    if (!term) {
      return
    }

    const raf = requestAnimationFrame(() => {
      term.options.theme = surfaceTheme()
      webglRef.current?.clearTextureAtlas()
    })

    return () => cancelAnimationFrame(raf)
  }, [renderedMode, themeName])

  useEffect(() => {
    if (!active) {
      initialActiveFitRef.current = false
      return
    }

    const host = hostRef.current
    if (!host) {
      return
    }

    const fitOnActivate = !initialActiveFitRef.current
    initialActiveFitRef.current = false

    return observeActiveTerminalResize(host, {
      fitOnActivate,
      onFit: () => fitRef.current?.(true),
      onActivate: () => {
        const term = termRef.current
        webglRef.current?.clearTextureAtlas()
        term?.refresh(0, term.rows - 1)
        term?.focus()
      }
    })
  }, [active])

  return { hostRef }
}
