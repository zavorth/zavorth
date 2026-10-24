import { useAuiState } from '@assistant-ui/react'
import { type RefObject, useCallback, useEffect, useRef, useState } from 'react'

import {
  chatSurfaceRoot,
  clearSurfaceVar,
  COMPOSER_HEIGHT_VAR,
  COMPOSER_SURFACE_HEIGHT_VAR,
  setSurfaceVar
} from '@/app/chat/surface-vars'
import { useResizeObserver } from '@/hooks/use-resize-observer'

import {
  COMPOSER_COMPACT_PILL_PX,
  COMPOSER_FOLD_VOICE_PX,
  COMPOSER_MINIMAL_PX,
  COMPOSER_SINGLE_LINE_MAX_PX,
  COMPOSER_STACK_BREAKPOINT_PX
} from '../composer-utils'

interface UseComposerMetricsArgs {
  composerDockRef: RefObject<HTMLDivElement | null>
  composerRef: RefObject<HTMLFormElement | null>
  composerSurfaceRef: RefObject<HTMLDivElement | null>
  editorRef: RefObject<HTMLDivElement | null>
  poppedOut: boolean
}

export interface ComposerFit {
  compactPill: boolean
  foldVoice: boolean
  minimal: boolean
  tight: boolean
}

const ROOMY: ComposerFit = { compactPill: false, foldVoice: false, minimal: false, tight: false }

const calculateFitForWidth = (width: number): ComposerFit => ({
  compactPill: width < COMPOSER_COMPACT_PILL_PX,
  foldVoice: width < COMPOSER_FOLD_VOICE_PX,
  minimal: width < COMPOSER_MINIMAL_PX,
  tight: width < COMPOSER_STACK_BREAKPOINT_PX
})

const isEquivalentFit = (first: ComposerFit, second: ComposerFit) =>
  first.compactPill === second.compactPill &&
  first.foldVoice === second.foldVoice &&
  first.minimal === second.minimal &&
  first.tight === second.tight

interface UseComposerMetricsResult extends ComposerFit {
  stacked: boolean
}

export function useComposerMetrics({
  composerDockRef,
  composerRef,
  composerSurfaceRef,
  editorRef,
  poppedOut
}: UseComposerMetricsArgs): UseComposerMetricsResult {
  const [isExpanded, setIsExpanded] = useState(false)
  const [currentFit, setCurrentFit] = useState<ComposerFit>(ROOMY)

  const isInputEmpty = useAuiState(state => state.composer.text.length === 0)
  const containsExplicitNewline = useAuiState(state => state.composer.text.trimEnd().includes('\n'))

  useEffect(() => {
    if (isInputEmpty) {
      setIsExpanded(false)
      return
    }

    if (isExpanded) {
      return
    }

    if (containsExplicitNewline) {
      setIsExpanded(true)
    }
  }, [containsExplicitNewline, isExpanded, isInputEmpty])

  const lastRecordedHeightBucket = useRef(0)
  const lastRecordedSurfaceHeightBucket = useRef(0)
  const lastRecordedFitRef = useRef(ROOMY)
  const poppedOutStatusRef = useRef(poppedOut)
  poppedOutStatusRef.current = poppedOut

  const synchronizeMetrics = useCallback(() => {
    const composerElement = composerRef.current
    const dockElement = composerDockRef.current

    if (!composerElement || !dockElement) {
      return
    }

    const { height: dockHeight } = dockElement.getBoundingClientRect()
    const { width: composerWidth } = composerElement.getBoundingClientRect()
    const surfaceHeight = composerSurfaceRef.current?.getBoundingClientRect().height

    if (composerWidth > 0) {
      const calculatedFit = calculateFitForWidth(composerWidth)
      if (!isEquivalentFit(calculatedFit, lastRecordedFitRef.current)) {
        lastRecordedFitRef.current = calculatedFit
        setCurrentFit(calculatedFit)
      }
    }

    const editorElement = editorRef.current
    if (editorElement && editorElement.scrollHeight > COMPOSER_SINGLE_LINE_MAX_PX) {
      setIsExpanded(true)
    }

    if (poppedOutStatusRef.current) {
      lastRecordedHeightBucket.current = 0
      lastRecordedSurfaceHeightBucket.current = 0
      setSurfaceVar(composerElement, COMPOSER_HEIGHT_VAR, '0px')
      setSurfaceVar(composerElement, COMPOSER_SURFACE_HEIGHT_VAR, '0px')
      return
    }

    if (dockHeight > 0) {
      const quantizedBucket = Math.round(dockHeight / 8) * 8
      if (quantizedBucket !== lastRecordedHeightBucket.current) {
        lastRecordedHeightBucket.current = quantizedBucket
        setSurfaceVar(composerElement, COMPOSER_HEIGHT_VAR, `${quantizedBucket}px`)
      }
    }

    if (surfaceHeight && surfaceHeight > 0) {
      const quantizedSurfaceBucket = Math.round(surfaceHeight / 8) * 8
      if (quantizedSurfaceBucket !== lastRecordedSurfaceHeightBucket.current) {
        lastRecordedSurfaceHeightBucket.current = quantizedSurfaceBucket
        setSurfaceVar(composerElement, COMPOSER_SURFACE_HEIGHT_VAR, `${quantizedSurfaceBucket}px`)
      }
    }
  }, [composerDockRef, composerRef, composerSurfaceRef, editorRef])

  useResizeObserver(synchronizeMetrics, composerDockRef, composerRef, composerSurfaceRef, editorRef)

  useEffect(() => {
    synchronizeMetrics()
  }, [poppedOut, synchronizeMetrics])

  useEffect(() => {
    const rootSurface = chatSurfaceRoot(composerRef.current)

    return () => {
      clearSurfaceVar(rootSurface, COMPOSER_HEIGHT_VAR)
      clearSurfaceVar(rootSurface, COMPOSER_SURFACE_HEIGHT_VAR)
      lastRecordedHeightBucket.current = 0
      lastRecordedSurfaceHeightBucket.current = 0
    }
  }, [composerRef])

  return {
    compactPill: currentFit.compactPill || currentFit.tight,
    foldVoice: currentFit.foldVoice || currentFit.minimal,
    minimal: currentFit.minimal,
    stacked: isExpanded || currentFit.tight,
    tight: currentFit.tight
  }
}
