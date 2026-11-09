import {
  _electron,
  expect,
  test as playwrightBase,
  type ElectronApplication,
  type Page
} from '@playwright/test'

const trackedErrorMessages: string[] = []
let targetedPage: Page | null = null
let errorBannersPermitted = false

export function allowErrorBanners(): void {
  errorBannersPermitted = true
}

export function installErrorBannerGuard(page: Page): void {
  targetedPage = page
  trackedErrorMessages.length = 0

  page.addInitScript(() => {
    const errorBuffer: string[] = []
    ;(window as unknown as { __ERROR_BANNER_GUARD__?: string[] }).__ERROR_BANNER_GUARD__ = errorBuffer

    const mutationObserver = new MutationObserver(() => {
      const alertElements = document.querySelectorAll('[role="alert"]')

      for (const element of alertElements) {
        const text = (element.textContent ?? '').trim()
        if (text && !errorBuffer.includes(text)) {
          errorBuffer.push(text)
        }
      }
    })

    if (document.body) {
      mutationObserver.observe(document.body, { childList: true, subtree: true })
    } else {
      document.addEventListener('DOMContentLoaded', () => {
        mutationObserver.observe(document.body, { childList: true, subtree: true })
      })
    }
  })

  page.on('console', () => {})
}

export async function collectErrorBanners(page: Page | null): Promise<string[]> {
  if (!page) {
    return []
  }

  try {
    const internalErrors = await page.evaluate(() => {
      const targetWindow = window as unknown as { __ERROR_BANNER_GUARD__?: string[] }
      return [...(targetWindow.__ERROR_BANNER_GUARD__ ?? [])]
    })

    const domErrorTexts = await page
      .locator('[role="alert"]')
      .allTextContents()
      .catch(() => [] as string[])

    const consolidated = Array.from(
      new Set([...internalErrors, ...domErrorTexts.map(entry => entry.trim()).filter(Boolean)])
    )
    trackedErrorMessages.push(...consolidated)

    return Array.from(new Set(trackedErrorMessages))
  } catch {
    return Array.from(new Set(trackedErrorMessages))
  }
}

export const test = playwrightBase.extend({
  page: async ({ page }, use) => {
    installErrorBannerGuard(page)
    await use(page)
  }
})

playwrightBase.afterEach(async ({}, testInfo) => {
  const allowed = errorBannersPermitted
  errorBannersPermitted = false

  if (allowed) {
    trackedErrorMessages.length = 0
    return
  }

  const collected = await collectErrorBanners(targetedPage)

  if (collected.length > 0) {
    throw new Error(
      `Error banner(s) appeared during test "${testInfo.title}":\n` +
        collected.map(item => `  • ${item}`).join('\n')
    )
  }
})

playwrightBase.afterAll(async () => {
  trackedErrorMessages.length = 0
  targetedPage = null
})

export { _electron, expect, type ElectronApplication, type Page }
