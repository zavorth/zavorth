let activeGuardCount = 0

export function guardGuestPointers(): () => void {
  if (activeGuardCount === 0) {
    document.body.classList.add('guest-pointer-lock')
  }

  activeGuardCount += 1
  let isReleased = false

  return () => {
    if (isReleased) {
      return
    }

    isReleased = true
    activeGuardCount -= 1

    if (activeGuardCount === 0) {
      document.body.classList.remove('guest-pointer-lock')
    }
  }
}
