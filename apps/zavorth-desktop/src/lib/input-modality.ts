export type InputModality = 'keyboard' | 'pointer'

let currentModality: InputModality = 'keyboard'

if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', () => (currentModality = 'pointer'), {
    capture: true,
    passive: true
  })
  document.addEventListener('keydown', () => (currentModality = 'keyboard'), {
    capture: true,
    passive: true
  })
}

export function lastInputModality(): InputModality {
  return currentModality
}
