import { identityKit } from './identity'
import type { IdentityKit } from './identity'
import { namingKit } from './naming'
import type { NamingKit } from './naming'
import type {
  PreviewActAction,
  PreviewActBinding,
  PreviewActDelta,
  PreviewActHolder,
  PreviewActResult,
  PreviewElement,
  PreviewElementChange
} from './types'
import { visibilityKit } from './visibility'
import type { VisibilityKit } from './visibility'

export type {
  PreviewActAction,
  PreviewActBinding,
  PreviewActDelta,
  PreviewActHolder,
  PreviewActResult,
  PreviewElement,
  PreviewElementChange
} from './types'

export interface ActKit {
  identity: IdentityKit
  naming: NamingKit
  visibility: VisibilityKit
}

export function buildActKit(doc: Document): ActKit {
  const naming = namingKit(doc)

  return {
    identity: identityKit(naming),
    naming,
    visibility: visibilityKit(doc, doc.defaultView)
  }
}

export function actInPage(doc: Document, holder: PreviewActHolder, action: PreviewActAction): PreviewActResult {
  return actInPageCore(doc, holder, action, buildActKit(doc))
}

export function actInPageCore(
  doc: Document,
  holder: PreviewActHolder,
  action: PreviewActAction,
  kit: ActKit
): PreviewActResult {
  const { anchorOf, labelOf, selectorFor, stableOf, valueOf } = kit.naming
  const { affinity, coin, shifted } = kit.identity
  const { onScreen, visible } = kit.visibility

  const maximumElements = 120
  const maximumMarks = 600
  const rebindThreshold = 0.6
  const windowContext = doc.defaultView
  const currentHref = doc.location ? doc.location.href : ''

  const prefersReducedMotion = Boolean(
    windowContext && windowContext.matchMedia && windowContext.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
  const defaultScrollBehavior: ScrollBehavior = prefersReducedMotion ? 'auto' : 'smooth'

  const inspectInteractiveInventory = (maxCount: number) => {
    const collectedNodes: Element[] = []
    const viewportField: Element[] = []
    const elementSummaries: PreviewElement[] = []

    const selectableElements = doc.querySelectorAll(
      'a[href], button, input:not([type="hidden"]), select, textarea, summary, label[for], ' +
        '[role="button"], [role="link"], [role="checkbox"], [role="radio"], [role="tab"], ' +
        '[role="menuitem"], [role="switch"], [role="option"], [role="combobox"], [role="searchbox"], ' +
        '[role="textbox"], [contenteditable=""], [contenteditable="true"], [onclick], ' +
        '[tabindex]:not([tabindex="-1"])'
    )

    for (let i = 0; i < selectableElements.length; i += 1) {
      const candidateElement = selectableElements[i]

      if (elementSummaries.length >= maxCount && viewportField.length >= maximumMarks) {
        break
      }

      if (!visible(candidateElement)) {
        continue
      }

      if (viewportField.length < maximumMarks && onScreen(candidateElement)) {
        viewportField.push(candidateElement)
      }

      if (elementSummaries.length >= maxCount) {
        continue
      }

      const tagName = candidateElement.tagName.toLowerCase()
      const ariaOrHtmlRole =
        candidateElement.getAttribute('role') ||
        (tagName === 'input' ? 'input:' + ((candidateElement as HTMLInputElement).type || 'text') : tagName)

      const elementLabel = labelOf(candidateElement)
      const elementValue = valueOf(candidateElement)

      if (!elementLabel && !elementValue) {
        continue
      }

      const summaryEntry: PreviewElement = {
        label: elementLabel,
        ref: '',
        role: ariaOrHtmlRole
      }

      const explicitSelector = selectorFor(candidateElement)
      if (explicitSelector) {
        summaryEntry.selector = explicitSelector
      }

      if ((candidateElement as HTMLInputElement).disabled) {
        summaryEntry.disabled = true
      }

      if (elementValue) {
        summaryEntry.value = elementValue
      }

      collectedNodes.push(candidateElement)
      elementSummaries.push(summaryEntry)
    }

    holder.nodes = collectedNodes
    holder.field = viewportField

    return { elements: elementSummaries, nodes: collectedNodes }
  }

  const computeSurveyDelta = (maxCapacity: number): PreviewActResult => {
    const isNavigatedToNewPage = holder.url !== currentHref
    if (isNavigatedToNewPage) {
      holder.book = []
      holder.coined = {}
    }

    const memoryBook = holder.book || (holder.book = [])
    const coinedRegistry = holder.coined || (holder.coined = {})
    const liveView = inspectInteractiveInventory(maxCapacity)
    const claimedHandles: Record<string, boolean> = {}
    const retainedBindings: PreviewActBinding[] = []
    const newElements: PreviewElement[] = []
    const updatedChanges: PreviewElementChange[] = []
    const reboundHandles: string[] = []
    const liveNodeMap = new Map<Element, PreviewActBinding>()
    const unmappedIndices: number[] = []
    let identicalElementsCount = 0

    for (let b = 0; b < memoryBook.length; b += 1) {
      liveNodeMap.set(memoryBook[b].el, memoryBook[b])
    }

    for (let index = 0; index < liveView.elements.length; index += 1) {
      const liveItem = liveView.elements[index]
      const existingBinding = liveNodeMap.get(liveView.nodes[index])

      if (!existingBinding) {
        unmappedIndices.push(index)
        continue
      }

      const detectedShift = shifted(existingBinding, liveItem)
      liveItem.ref = existingBinding.ref
      claimedHandles[existingBinding.ref] = true
      retainedBindings.push(existingBinding)

      if (!detectedShift) {
        identicalElementsCount += 1
        continue
      }

      existingBinding.label = liveItem.label
      existingBinding.name = liveItem.label || liveItem.value || ''
      existingBinding.off = Boolean(liveItem.disabled)
      existingBinding.value = liveItem.value || ''
      updatedChanges.push(detectedShift)
    }

    const departedCandidatePool = memoryBook.filter(
      binding => !claimedHandles[binding.ref] && !doc.contains(binding.el)
    )

    for (let u = 0; u < unmappedIndices.length; u += 1) {
      const liveIndex = unmappedIndices[u]
      const liveItem = liveView.elements[liveIndex]
      const domNode = liveView.nodes[liveIndex]

      const candidateBinding: PreviewActBinding = {
        el: domNode,
        label: liveItem.label,
        name: liveItem.label || liveItem.value || '',
        off: Boolean(liveItem.disabled),
        path: anchorOf(domNode),
        ref: '',
        role: liveItem.role,
        stable: stableOf(domNode),
        value: liveItem.value || ''
      }

      let bestAffinityBinding: PreviewActBinding | undefined
      let topAffinityScore = 0

      for (let p = 0; p < departedCandidatePool.length; p += 1) {
        const poolCandidate = departedCandidatePool[p]
        if (claimedHandles[poolCandidate.ref]) {
          continue
        }

        const score = affinity(poolCandidate, candidateBinding)
        if (score >= rebindThreshold && score > topAffinityScore) {
          bestAffinityBinding = poolCandidate
          topAffinityScore = score
        }
      }

      if (bestAffinityBinding) {
        liveItem.ref = bestAffinityBinding.ref
        bestAffinityBinding.el = domNode
        bestAffinityBinding.label = candidateBinding.label
        bestAffinityBinding.name = candidateBinding.name
        bestAffinityBinding.off = candidateBinding.off
        bestAffinityBinding.path = candidateBinding.path
        bestAffinityBinding.stable = candidateBinding.stable
        bestAffinityBinding.value = candidateBinding.value
        claimedHandles[bestAffinityBinding.ref] = true
        retainedBindings.push(bestAffinityBinding)
        reboundHandles.push(bestAffinityBinding.ref)
        continue
      }

      candidateBinding.ref = coin(coinedRegistry, liveItem.role, candidateBinding.name)
      liveItem.ref = candidateBinding.ref
      claimedHandles[candidateBinding.ref] = true
      retainedBindings.push(candidateBinding)
      newElements.push(liveItem)
    }

    const removedHandles: string[] = []
    for (let m = 0; m < memoryBook.length; m += 1) {
      const binding = memoryBook[m]
      if (claimedHandles[binding.ref]) {
        continue
      }

      if (doc.contains(binding.el) && visible(binding.el)) {
        retainedBindings.push(binding)
        continue
      }

      removedHandles.push(binding.ref)
    }

    holder.book = retainedBindings
    holder.url = currentHref

    const totalModifiedCount = newElements.length + updatedChanges.length

    if (isNavigatedToNewPage || action.full || totalModifiedCount * 2 >= liveView.elements.length) {
      return { elements: liveView.elements, success: true }
    }

    const computedDelta: PreviewActDelta = { same: identicalElementsCount }

    if (newElements.length > 0) {
      computedDelta.added = newElements
    }
    if (updatedChanges.length > 0) {
      computedDelta.changed = updatedChanges
    }
    if (removedHandles.length > 0) {
      computedDelta.removed = removedHandles
    }
    if (reboundHandles.length > 0) {
      computedDelta.rebound = reboundHandles
    }

    return { delta: computedDelta, success: true }
  }

  const resolveTargetNode = (): { el?: Element; error?: string } => {
    const rawRef = (action.ref || '').trim()

    if (rawRef) {
      if (holder.url !== currentHref) {
        return {
          error:
            'The page navigated since the last snapshot, so ' +
            rawRef +
            ' no longer points anywhere. Call elements again.'
        }
      }

      const activeBinding = (holder.book || []).find(candidate => candidate.ref === rawRef)

      if (!activeBinding) {
        return { error: 'Unknown element ' + rawRef + '. Call elements to get current refs.' }
      }

      if (!doc.contains(activeBinding.el)) {
        return { error: rawRef + ' has been removed from the page since the last snapshot. Call elements again.' }
      }

      return { el: activeBinding.el }
    }

    const rawCssSelector = (action.selector || '').trim()
    if (!rawCssSelector) {
      return { error: 'Pass a ref from elements, or a CSS selector.' }
    }

    let matchedNode: Element | null = null
    try {
      matchedNode = doc.querySelector(rawCssSelector)
    } catch {
      return { error: 'Not a valid CSS selector: ' + rawCssSelector }
    }

    return matchedNode ? { el: matchedNode } : { error: 'No element matches ' + rawCssSelector + '.' }
  }

  const formatDescription = (targetNode: Element): string => {
    const labelString = labelOf(targetNode)
    return targetNode.tagName.toLowerCase() + (labelString ? ' "' + labelString + '"' : '')
  }

  const wrapResult = (payload: PreviewActResult): PreviewActResult => ({
    ...payload,
    title: doc.title || '',
    url: doc.location ? doc.location.href : ''
  })

  const failResult = (errorMessage: string) => wrapResult({ error: errorMessage, success: false })

  const calculateCenterPoint = (targetNode: Element) => {
    const rect = targetNode.getBoundingClientRect()
    return {
      clientX: Math.round(rect.left + rect.width / 2),
      clientY: Math.round(rect.top + rect.height / 2)
    }
  }

  if (action.kind === 'elements') {
    const requestedMax = Math.max(1, Math.min(action.max || maximumElements, maximumElements))
    const surveyed = computeSurveyDelta(requestedMax)
    const isEntirelyEmpty = !surveyed.delta && !(surveyed.elements || []).length

    return wrapResult({
      ...surveyed,
      note: isEntirelyEmpty ? 'No interactive elements found — the page may still be loading.' : undefined
    })
  }

  if (action.kind === 'scroll') {
    const scrollTarget = action.ref || action.selector ? resolveTargetNode() : {}

    if (scrollTarget.error) {
      return failResult(scrollTarget.error)
    }

    const targetElement = (scrollTarget.el as HTMLElement | undefined) || null
    const viewportStep = Math.round((windowContext ? windowContext.innerHeight : 800) * 0.9)
    const scrollOffset =
      action.to === 'top' ? -1e7 : action.to === 'bottom' ? 1e7 : (action.amount ?? viewportStep)

    if (targetElement) {
      targetElement.scrollBy({ behavior: defaultScrollBehavior, top: scrollOffset })
    } else if (windowContext) {
      windowContext.scrollBy({ behavior: defaultScrollBehavior, top: scrollOffset })
    }

    return wrapResult({
      acted: targetElement ? 'scrolled ' + formatDescription(targetElement) : 'scrolled the page',
      success: true
    })
  }

  const targetResolution = resolveTargetNode()

  if (targetResolution.error || !targetResolution.el) {
    return failResult(targetResolution.error || 'No target.')
  }

  const activeElement = targetResolution.el as HTMLElement
  holder.aimed = activeElement

  if (action.kind === 'locate') {
    if (activeElement.scrollIntoView) {
      activeElement.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'nearest' })
    }

    if (action.focus) {
      activeElement.focus()
    }

    const pointCoordinates = calculateCenterPoint(activeElement)
    const activeTagName = activeElement.tagName

    return wrapResult({
      acted: 'looking at ' + formatDescription(activeElement),
      point: { x: pointCoordinates.clientX, y: pointCoordinates.clientY },
      success: true,
      typable: activeTagName === 'TEXTAREA' || activeTagName === 'INPUT' || activeElement.isContentEditable === true
    })
  }

  if (activeElement.scrollIntoView) {
    activeElement.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'nearest' })
  }

  if (action.kind === 'hover') {
    const hoverEventPayload = { bubbles: true, cancelable: true, ...calculateCenterPoint(activeElement) }

    if (typeof PointerEvent === 'function') {
      activeElement.dispatchEvent(new PointerEvent('pointerover', hoverEventPayload))
      activeElement.dispatchEvent(new PointerEvent('pointermove', hoverEventPayload))
    }

    activeElement.dispatchEvent(new MouseEvent('mouseover', hoverEventPayload))
    activeElement.dispatchEvent(new MouseEvent('mousemove', hoverEventPayload))

    return wrapResult({ acted: 'hovered over ' + formatDescription(activeElement), success: true })
  }

  if ((activeElement as HTMLInputElement).disabled) {
    return failResult(formatDescription(activeElement) + ' is disabled.')
  }

  if (action.kind === 'click') {
    const clickEventPayload = { bubbles: true, cancelable: true, ...calculateCenterPoint(activeElement) }

    if (typeof PointerEvent === 'function') {
      activeElement.dispatchEvent(new PointerEvent('pointerdown', clickEventPayload))
      activeElement.dispatchEvent(new PointerEvent('pointerup', clickEventPayload))
    }

    activeElement.dispatchEvent(new MouseEvent('mousedown', clickEventPayload))
    activeElement.dispatchEvent(new MouseEvent('mouseup', clickEventPayload))
    activeElement.click()

    return wrapResult({ acted: 'clicked ' + formatDescription(activeElement), success: true })
  }

  if (action.kind === 'type') {
    const inputText = action.text ?? ''
    const isContentEditableField =
      activeElement.isContentEditable || (activeElement.getAttribute('contenteditable') ?? 'false') !== 'false'

    activeElement.focus()

    if (isContentEditableField) {
      activeElement.textContent = inputText
    } else if (activeElement.tagName === 'INPUT' || activeElement.tagName === 'TEXTAREA') {
      const targetPrototype =
        activeElement.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
      const propertySetter = Object.getOwnPropertyDescriptor(targetPrototype, 'value')?.set

      if (propertySetter) {
        propertySetter.call(activeElement, inputText)
      } else {
        ;(activeElement as HTMLInputElement).value = inputText
      }
    } else if (activeElement.tagName === 'SELECT') {
      return failResult(formatDescription(activeElement) + ' is a dropdown — click it and click the option you want.')
    } else {
      return failResult(formatDescription(activeElement) + ' is not a text field.')
    }

    activeElement.dispatchEvent(new Event('input', { bubbles: true }))
    activeElement.dispatchEvent(new Event('change', { bubbles: true }))

    if (action.submit) {
      const enterKeyDetails = { bubbles: true, cancelable: true, code: 'Enter', key: 'Enter' }

      activeElement.dispatchEvent(new KeyboardEvent('keydown', enterKeyDetails))
      activeElement.dispatchEvent(new KeyboardEvent('keyup', enterKeyDetails))

      const enclosingForm = (activeElement as HTMLInputElement).form
      if (enclosingForm) {
        if (enclosingForm.requestSubmit) {
          enclosingForm.requestSubmit()
        } else {
          enclosingForm.submit()
        }
      }
    }

    return wrapResult({
      acted: 'typed into ' + formatDescription(activeElement) + (action.submit ? ' and submitted' : ''),
      success: true
    })
  }

  if (action.kind === 'press') {
    const rawKey = action.key || ''

    if (!rawKey) {
      return failResult('Pass the key to press, e.g. "Enter" or "Escape".')
    }

    const keyInit = {
      bubbles: true,
      cancelable: true,
      code: rawKey.length === 1 ? 'Key' + rawKey.toUpperCase() : rawKey,
      key: rawKey
    }

    activeElement.focus()
    activeElement.dispatchEvent(new KeyboardEvent('keydown', keyInit))
    activeElement.dispatchEvent(new KeyboardEvent('keyup', keyInit))

    return wrapResult({ acted: 'pressed ' + rawKey + ' on ' + formatDescription(activeElement), success: true })
  }

  return failResult('Unknown action: ' + String(action.kind))
}

export function actEngineSource(): string {
  return `(function (doc, holder, action) {
  var naming = (${namingKit.toString()})(doc);
  var kit = {
    naming: naming,
    identity: (${identityKit.toString()})(naming),
    visibility: (${visibilityKit.toString()})(doc, doc.defaultView)
  };
  return (${actInPageCore.toString()})(doc, holder, action, kit);
})`
}
