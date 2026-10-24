import { useStore } from '@nanostores/react'
import type { WebglAddon } from '@xterm/addon-webgl'
import type { Terminal } from '@xterm/xterm'
import { useEffect, useRef, type RefObject } from 'react'

import { $terminalFontFamily, applyTerminalFontFamily, resolveTerminalFontFamily } from './terminal-font'

interface TerminalFontControllerOptions {
  fitRef: RefObject<((visible: boolean) => void) | null>
  termRef: RefObject<Terminal | null>
  webglRef: RefObject<WebglAddon | null>
}

export function useTerminalFontController({ fitRef, termRef, webglRef }: TerminalFontControllerOptions) {
  const configuredValue = useStore($terminalFontFamily)
  const resolvedFontFamily = resolveTerminalFontFamily(configuredValue)
  const latestFontFamilyRef = useRef(resolvedFontFamily)
  const mountedRef = useRef(false)
  const generationRef = useRef(0)

  latestFontFamilyRef.current = resolvedFontFamily

  useEffect(() => {
    const term = termRef.current

    if (!mountedRef.current || !term || term.options.fontFamily === resolvedFontFamily) {
      return
    }

    const currentGeneration = ++generationRef.current
    let isCancelled = false

    void applyTerminalFontFamily({
      clearTextureAtlas: () => webglRef.current?.clearTextureAtlas(),
      fit: () => fitRef.current?.(true),
      fontFamily: resolvedFontFamily,
      isCurrent: () => !isCancelled && generationRef.current === currentGeneration,
      term
    })

    return () => {
      isCancelled = true
    }
  }, [fitRef, resolvedFontFamily, termRef, webglRef])

  return { latestFontFamilyRef, mountedRef }
}
