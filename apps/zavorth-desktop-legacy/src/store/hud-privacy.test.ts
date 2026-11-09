import { expect, it, vi } from 'vitest'

const KEY = 'zavorth.hud.redact_transcript'

it('defaults the transcript mask OFF', async () => {
  localStorage.clear()
  vi.resetModules()

  const privacy = await import('./hud-privacy')

  expect(privacy.$hudRedactTranscript.get()).toBe(false)
})

it('persists the choice and never throws when storage rejects the write', async () => {
  for (const fails of [false, true]) {
    localStorage.clear()
    vi.resetModules()

    const privacy = await import('./hud-privacy')
    const write = vi.spyOn(Storage.prototype, 'setItem')

    if (fails) {
      write.mockImplementation(() => {
        throw new DOMException('Full', 'QuotaExceededError')
      })
    }

    try {
      privacy.setHudRedactTranscript(true)
      expect(privacy.$hudRedactTranscript.get()).toBe(true)
      expect(localStorage.getItem(KEY)).toBe(fails ? null : 'true')

      privacy.setHudRedactTranscript(false)
      expect(privacy.$hudRedactTranscript.get()).toBe(false)
      expect(localStorage.getItem(KEY)).toBe(fails ? null : 'false')
    } finally {
      write.mockRestore()
    }
  }
})

it('a persisted ON choice survives a reload', async () => {
  localStorage.setItem(KEY, 'true')
  vi.resetModules()

  const privacy = await import('./hud-privacy')

  expect(privacy.$hudRedactTranscript.get()).toBe(true)
})

it('a malformed stored value reads as the OFF default, not a crash', async () => {
  localStorage.setItem(KEY, 'definitely-not-a-boolean')
  vi.resetModules()

  const privacy = await import('./hud-privacy')

  expect(privacy.$hudRedactTranscript.get()).toBe(false)
})
