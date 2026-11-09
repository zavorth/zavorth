import type { CompactIdentity } from './identity'

export type AnnotatePinKind = 'area' | 'element'

export interface AnnotateRect {
  height: number
  width: number
  x: number
  y: number
}

export type AnnotateIdentity = CompactIdentity

export interface AnnotatePin {
  id: string
  identity?: AnnotateIdentity
  imageDataUrl: string
  kind: AnnotatePinKind
  note: string
  number: number
  pageTitle: string
  pageUrl: string
  rect: AnnotateRect
}

export interface AnnotateStack {
  nextNumber: number
  pins: AnnotatePin[]
}

export type AnnotatePinDraft = Omit<AnnotatePin, 'id' | 'number'> & { id?: string }

export function emptyAnnotateStack(): AnnotateStack {
  return { nextNumber: 1, pins: [] }
}

export function addAnnotatePin(stack: AnnotateStack, draft: AnnotatePinDraft): AnnotateStack {
  const pin: AnnotatePin = {
    ...draft,
    id: draft.id || `annotate-${stack.nextNumber}`,
    number: stack.nextNumber
  }

  return {
    nextNumber: stack.nextNumber + 1,
    pins: [...stack.pins, pin]
  }
}

export function updateAnnotatePinNote(stack: AnnotateStack, id: string, note: string): AnnotateStack {
  return {
    ...stack,
    pins: stack.pins.map(pin => (pin.id === id ? { ...pin, note } : pin))
  }
}

export function removeAnnotatePin(stack: AnnotateStack, id: string): AnnotateStack {
  return {
    ...stack,
    pins: stack.pins.filter(pin => pin.id !== id)
  }
}

export function clearAnnotateStack(stack?: AnnotateStack): AnnotateStack {
  void stack
  return emptyAnnotateStack()
}

export function clearAnnotatePins(stack: AnnotateStack): AnnotateStack {
  return {
    ...stack,
    pins: []
  }
}

export interface AnnotateSession {
  draft: AnnotatePinDraft | null
  mode: boolean
  overlayLive: boolean
  stack: AnnotateStack
}

export function emptyAnnotateSession(): AnnotateSession {
  return {
    draft: null,
    mode: false,
    overlayLive: false,
    stack: emptyAnnotateStack()
  }
}

export function beginAnnotateMode(session: AnnotateSession): AnnotateSession {
  return {
    ...session,
    mode: true,
    overlayLive: true
  }
}

export function endAnnotateMode(session: AnnotateSession): AnnotateSession {
  return {
    ...session,
    draft: null,
    mode: false,
    overlayLive: false
  }
}
