import type { PreviewInputHandle } from './preview-input'

export interface DrivePoint {
  x: number
  y: number
}

const MOTION_STEPS = 3
const MOTION_DURATION_MS = 36
const KEY_EVENT_GAP_MS = 7
const WHEEL_BURST_STEPS = 12
const WHEEL_BURST_DURATION_MS = 240

let activePointerCoords: DrivePoint = { x: 0, y: 0 }
let isPointerInitialized = false

export function pointerPlaced(): boolean {
  return isPointerInitialized
}

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

const easeDeceleration = (t: number) => 1 - Math.pow(1 - t, 3)

export async function glideTo(inputHandle: PreviewInputHandle, targetCoords: DrivePoint): Promise<void> {
  const origin = activePointerCoords

  for (let step = 1; step <= MOTION_STEPS; step++) {
    const fraction = easeDeceleration(step / MOTION_STEPS)

    inputHandle.send({
      type: 'mouseMove',
      x: Math.round(origin.x + (targetCoords.x - origin.x) * fraction),
      y: Math.round(origin.y + (targetCoords.y - origin.y) * fraction)
    })
    await delay(MOTION_DURATION_MS / MOTION_STEPS)
  }

  activePointerCoords = targetCoords
  isPointerInitialized = true
}

export async function clickAt(inputHandle: PreviewInputHandle, clickRepetitions = 1): Promise<void> {
  for (let repetition = 1; repetition <= clickRepetitions; repetition++) {
    inputHandle.send({
      button: 'left',
      clickCount: repetition,
      type: 'mouseDown',
      x: activePointerCoords.x,
      y: activePointerCoords.y
    })
    inputHandle.send({
      button: 'left',
      clickCount: repetition,
      type: 'mouseUp',
      x: activePointerCoords.x,
      y: activePointerCoords.y
    })
    await delay(KEY_EVENT_GAP_MS)
  }
}

export async function wheelBy(inputHandle: PreviewInputHandle, verticalDeltaPx: number): Promise<void> {
  let accumSent = 0

  for (let step = 1; step <= WHEEL_BURST_STEPS; step++) {
    const projected = Math.round(verticalDeltaPx * easeDeceleration(step / WHEEL_BURST_STEPS))
    const notchDelta = projected - accumSent
    accumSent = projected

    if (notchDelta !== 0) {
      inputHandle.send({
        deltaX: 0,
        deltaY: -notchDelta,
        type: 'mouseWheel',
        x: activePointerCoords.x,
        y: activePointerCoords.y
      })
    }

    await delay(WHEEL_BURST_DURATION_MS / WHEEL_BURST_STEPS)
  }
}

export async function pressKey(inputHandle: PreviewInputHandle, keyName: string): Promise<void> {
  inputHandle.send({ keyCode: keyName, type: 'keyDown' })
  inputHandle.send({ keyCode: keyName, type: 'char' })
  inputHandle.send({ keyCode: keyName, type: 'keyUp' })
  await delay(KEY_EVENT_GAP_MS)
}

export async function selectAll(inputHandle: PreviewInputHandle): Promise<void> {
  const keyboardModifiers = ['control', 'meta']
  inputHandle.send({ keyCode: 'a', modifiers: keyboardModifiers, type: 'keyDown' })
  inputHandle.send({ keyCode: 'a', modifiers: keyboardModifiers, type: 'keyUp' })
  await delay(KEY_EVENT_GAP_MS)
}

export async function typeText(inputHandle: PreviewInputHandle, textPayload: string): Promise<void> {
  for (const charItem of textPayload) {
    await pressKey(inputHandle, charItem)
  }
}
