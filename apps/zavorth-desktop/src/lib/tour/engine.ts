import type { TourTarget } from './collect-targets'

export interface TourDriver {
  destroy: () => void
  drive: (stepIndex?: number) => void
  getActiveIndex: () => number | undefined
  getState?: (key?: string) => unknown
  highlight: (step: object) => void
  isActive: () => boolean
  isLastStep: () => boolean
  moveNext: () => void
  movePrevious: () => void
}

export type TourDriverFactory = (config?: object) => TourDriver

export interface TourStyle {
  duration?: number
  overlayColor?: string
  overlayOpacity?: number
  popoverOffset?: number
  stagePadding?: number
  stageRadius?: number
}

export interface TourHolder {
  driver?: TourDriver
  release?: () => void
}

export interface TourStep {
  accent?: boolean
  navigate?: string
  pane?: string
  selector?: string
  side?: 'top' | 'right' | 'bottom' | 'left'
  text?: string
  title?: string
}

export interface TourHost {
  currentRoute?: () => string
  navigate?: (to: string) => void
  revealPane?: (pane: string) => void
}

export interface TourAction extends TourStep {
  kind: 'targets' | 'show' | 'start' | 'next' | 'prev' | 'stop'
  startAt?: number
  steps?: TourStep[]
}

export interface TourResult {
  action?: string
  activeStep?: number
  done?: boolean
  error?: string
  hint?: string
  steps?: number
  success: boolean
  targets?: TourTarget[]
  title?: string
  url?: string
}

export function runTourEngine(
  factory: TourDriverFactory,
  holder: TourHolder,
  action: TourAction,
  collectTargets: (doc: Document, max: number) => TourTarget[],
  doc: Document,
  style?: TourStyle,
  host?: TourHost
): TourResult {
  const actionKind = action.kind
  const configurationBase = { animate: true, smoothScroll: true, ...(style || {}) }

  const createPopoverConfig = (step: TourStep, isFirstStep = false) => {
    if (!step.title && !step.text) {
      return undefined
    }

    const entranceAnimationClass = isFirstStep ? 'tour-pop-in' : 'tour-pop-next'
    const accentModifier = step.accent ? ' tour-pop-accent' : ''

    return {
      description: step.text || '',
      popoverClass: entranceAnimationClass + accentModifier,
      side: step.side || undefined,
      title: step.title || ''
    }
  }

  const navigateForStep = (step: TourStep) => {
    if (step.pane && host?.revealPane) {
      host.revealPane(step.pane)
    }

    if (step.navigate && host?.navigate) {
      host.navigate(step.navigate)
    }
  }

  const initializeKeepAliveObserver = (steps: TourStep[]) => {
    let isMicrotaskQueued = false

    const deferExecution = (callback: () => void) => {
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(callback)
      } else {
        setTimeout(callback, 16)
      }
    }

    const mutationObserver = new MutationObserver(() => {
      if (isMicrotaskQueued) {
        return
      }

      isMicrotaskQueued = true
      deferExecution(() => {
        isMicrotaskQueued = false

        const activeDriverInstance = holder.driver
        if (!activeDriverInstance?.isActive()) {
          return
        }

        const currentStepIndex = activeDriverInstance.getActiveIndex() ?? 0
        const activeSelector = steps[currentStepIndex]?.selector
        if (!activeSelector) {
          return
        }

        const targetNode = doc.querySelector(activeSelector)
        if (!targetNode) {
          return
        }

        if (targetNode === doc.querySelector('.driver-active-element')) {
          return
        }

        activeDriverInstance.drive(currentStepIndex)
      })
    })

    mutationObserver.observe(doc.body, { childList: true, subtree: true })

    return () => mutationObserver.disconnect()
  }

  const buildStepDefinition = (step: TourStep, isInitial = false) => ({
    element: step.selector || undefined,
    onHighlightStarted: () => navigateForStep(step),
    popover: createPopoverConfig(step, isInitial)
  })

  const findUnmatchedSelectors = (steps: TourStep[]) => {
    const hasDynamicNavigation = steps.some(step => step.navigate || step.pane)
    if (hasDynamicNavigation) {
      return []
    }

    return steps
      .map(step => step.selector)
      .filter((sel): sel is string => {
        try {
          return Boolean(sel && !doc.querySelector(sel))
        } catch {
          return true
        }
      })
  }

  const createMissingErrorResult = (unmatchedList: string[]): TourResult => ({
    error: 'No element matches selector(s): ' + unmatchedList.join(', '),
    hint: "The DOM may have re-rendered — re-scan with 'targets' and prefer targets marked stable.",
    success: false
  })

  if (actionKind === 'targets') {
    return {
      success: true,
      targets: collectTargets(doc, 150),
      title: doc.title,
      url: doc.location ? doc.location.href : ''
    }
  }

  const purgeOrphanedTourArtifacts = () => {
    const leftoverNodes = doc.querySelectorAll('.driver-popover, svg.driver-overlay')
    for (let i = 0; i < leftoverNodes.length; i += 1) {
      leftoverNodes[i].remove()
    }

    doc.body.classList.remove('driver-active', 'driver-fade', 'driver-simple', 'driver-no-scroll')
  }

  if (actionKind === 'show') {
    const absent = findUnmatchedSelectors([action])
    if (absent.length > 0) {
      return createMissingErrorResult(absent)
    }

    if (!holder.driver) {
      purgeOrphanedTourArtifacts()
      holder.driver = factory(configurationBase)
    }

    holder.driver.highlight(buildStepDefinition(action, true))
    return { action: actionKind, success: true }
  }

  if (actionKind === 'start') {
    const stepsList = action.steps || []
    const absentSelectors = findUnmatchedSelectors(stepsList)

    if (absentSelectors.length > 0) {
      return createMissingErrorResult(absentSelectors)
    }

    if (holder.driver) {
      holder.driver.destroy()
    }

    purgeOrphanedTourArtifacts()

    const initialStepIndex = action.startAt || 0
    const originalNavigationRoute = stepsList.some(s => s.navigate) ? host?.currentRoute?.() : undefined

    holder.driver = factory({
      ...configurationBase,
      onDestroyed: () => {
        holder.driver = undefined
        holder.release?.()
        holder.release = undefined

        if (originalNavigationRoute !== undefined && host?.navigate && host.currentRoute?.() !== originalNavigationRoute) {
          host.navigate(originalNavigationRoute)
        }
      },
      showProgress: stepsList.length > 1,
      steps: stepsList.map((step, index) => buildStepDefinition(step, index === initialStepIndex))
    })

    holder.release?.()
    holder.release = initializeKeepAliveObserver(stepsList)

    holder.driver.drive(initialStepIndex)

    return {
      action: actionKind,
      activeStep: initialStepIndex,
      steps: stepsList.length,
      success: true
    }
  }

  if (actionKind === 'next' || actionKind === 'prev') {
    const activeDriver = holder.driver
    if (!activeDriver || !activeDriver.isActive()) {
      return { error: 'No tour is running — start one first.', success: false }
    }

    if (actionKind === 'next' && activeDriver.isLastStep()) {
      activeDriver.destroy()
      holder.driver = undefined
      return { action: actionKind, done: true, success: true }
    }

    if (actionKind === 'next') {
      activeDriver.moveNext()
    } else {
      activeDriver.movePrevious()
    }

    return { action: actionKind, activeStep: activeDriver.getActiveIndex(), success: true }
  }

  if (actionKind === 'stop') {
    if (holder.driver) {
      holder.driver.destroy()
      holder.driver = undefined
    }

    purgeOrphanedTourArtifacts()
    holder.release?.()
    holder.release = undefined

    return { action: actionKind, success: true }
  }

  return { error: 'Unknown tour action: ' + actionKind, success: false }
}
