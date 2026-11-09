import { attach } from './perf/lib/launch.mjs'

const { cdp, teardown } = await attach({ port: 9222 })

try {
  await cdp.send('Runtime.enable')

  const domSnapshot = await cdp.eval(`(() => {
    const sidebarContainer = document.querySelector('[data-slot="sidebar"]') ?? document.querySelector('aside')
    if (!sidebarContainer) return '(Sidebar element not detected)'

    const candidateElements = [...sidebarContainer.querySelectorAll('a, button, [role="button"], [data-slot]')].slice(0, 60)
    const normalizedRows = candidateElements
      .map(element => ({
        classes: (element.className?.baseVal ?? element.className ?? '').toString().slice(0, 40),
        slot: element.getAttribute('data-slot') ?? '',
        tag: element.tagName.toLowerCase(),
        text: (element.textContent ?? '').trim().slice(0, 30),
        visible: Boolean(element.offsetParent)
      }))
      .filter(item => Boolean(item.text))

    return JSON.stringify(normalizedRows.slice(0, 30), null, 2)
  })()`)

  console.log('Sidebar interactive items inspection:\n', domSnapshot)
} finally {
  teardown?.()
}
