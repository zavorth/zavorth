export type InputModality = 'keyboard' | 'pointer'

class InputModalityTracker {
  private activeDevice: InputModality = 'keyboard'

  constructor() {
    if (typeof document !== 'undefined') {
      document.addEventListener('pointerdown', () => this.recordPointer(), {
        capture: true,
        passive: true
      })
      document.addEventListener('keydown', () => this.recordKeyboard(), {
        capture: true,
        passive: true
      })
    }
  }

  private recordPointer(): void {
    this.activeDevice = 'pointer'
  }

  private recordKeyboard(): void {
    this.activeDevice = 'keyboard'
  }

  public current(): InputModality {
    return this.activeDevice
  }
}

const tracker = new InputModalityTracker()

export function lastInputModality(): InputModality {
  return tracker.current()
}
