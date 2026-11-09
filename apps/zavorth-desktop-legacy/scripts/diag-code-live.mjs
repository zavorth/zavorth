import { attach } from './perf/lib/launch.mjs'

const { cdp, teardown } = await attach({ port: 9222 })

try {
  await cdp.send('Runtime.enable')

  const verificationReport = await cdp.eval(`(async () => {
    const treeSplitResponse = await fetch('/src/components/pane-shell/tree/renderer/tree-split.tsx')
    const treeSplitSource = await treeSplitResponse.text()

    const streamResponse = await fetch('/src/app/session/hooks/use-message-stream/index.ts')
    const streamSource = await streamResponse.text()

    const listResponse = await fetch('/src/components/assistant-ui/thread/list.tsx')
    const listSource = await listResponse.text()

    const roResponse = await fetch('/src/hooks/use-resize-observer.ts')
    const roSource = await roResponse.text()

    const mainResponse = await fetch('/src/main.tsx')
    const mainSource = await mainResponse.text()

    return JSON.stringify({
      adaptiveFloorActive: streamSource.includes('adaptiveFloor'),
      previewShiftActive: treeSplitSource.includes('previewShift'),
      rootTooltipMounted: mainSource.includes('RootTooltipProvider'),
      sharedResizeObserverActive: roSource.includes('sharedObserver'),
      structuralSignatureActive: listSource.includes('structuralSignature')
    }, null, 2)
  })()`)

  console.log('Compiled runtime module diagnostic:\n', verificationReport)
} finally {
  teardown?.()
}
