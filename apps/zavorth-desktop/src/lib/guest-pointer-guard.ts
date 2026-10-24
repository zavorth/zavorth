class GuestPointerGuardCoordinator {
  private activeLocksCount = 0

  public acquire(): () => void {
    if (typeof document !== 'undefined') {
      if (this.activeLocksCount === 0) {
        document.body.classList.add('guest-pointer-lock')
      }
    }

    this.activeLocksCount += 1
    let isDisposed = false

    return () => {
      if (isDisposed) {
        return
      }
      isDisposed = true
      this.activeLocksCount -= 1

      if (this.activeLocksCount <= 0) {
        this.activeLocksCount = 0
        if (typeof document !== 'undefined') {
          document.body.classList.remove('guest-pointer-lock')
        }
      }
    }
  }
}

const coordinator = new GuestPointerGuardCoordinator()

export function guardGuestPointers(): () => void {
  return coordinator.acquire()
}
