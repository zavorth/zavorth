import fs from 'node:fs'
import path from 'node:path'
import { type ElectronApplication, type Page, test } from '@playwright/test'

export const VISUAL_WINDOW_WIDTH = 1220
export const VISUAL_WINDOW_HEIGHT = 800

export interface VisualSnapshotOptions {
  app: ElectronApplication
  fullPage?: boolean
  name?: string
  timeout?: number
}

interface ImageDiffPayload {
  actual: string
  expected: string
}

interface ImageDiffResult {
  diff: string
  mismatchRatio: number
}

async function enforceSnapshotViewport(app: ElectronApplication): Promise<void> {
  await app.evaluate(
    ({ BrowserWindow }, { height, width }) => {
      const activeWindow = BrowserWindow.getAllWindows()[0]
      if (activeWindow) {
        activeWindow.unmaximize()
        activeWindow.setMinimumSize(width, height)
        activeWindow.setSize(width, height, false)
        activeWindow.setBounds({ height, width, x: 0, y: 0 })
      }
    },
    { height: VISUAL_WINDOW_HEIGHT, width: VISUAL_WINDOW_WIDTH }
  )
}

export async function expectVisualSnapshot(page: Page, options: VisualSnapshotOptions): Promise<void> {
  const { app, fullPage = false, name, timeout = 30_000 } = options

  await enforceSnapshotViewport(app)
  await page.waitForTimeout(500)

  const resolvedName = name ? (name.endsWith('.png') ? name : `${name}.png`) : undefined
  const testInfo = test.info()
  const capturedBuffer = await page.screenshot({
    animations: 'disabled',
    caret: 'hide',
    fullPage,
    timeout
  })

  const targetBaselinePath = testInfo.snapshotPath(resolvedName ?? `${testInfo.title}.png`)
  const baseStem = (resolvedName ?? 'snapshot.png').replace(/\.png$/, '')

  if (testInfo.config.updateSnapshots === 'all' || testInfo.config.updateSnapshots === 'changed') {
    fs.mkdirSync(path.dirname(targetBaselinePath), { recursive: true })
    fs.writeFileSync(targetBaselinePath, capturedBuffer)
    fs.writeFileSync(testInfo.outputPath(`${baseStem}-actual.png`), capturedBuffer)
    return
  }

  if (!fs.existsSync(targetBaselinePath)) {
    fs.writeFileSync(testInfo.outputPath(`${baseStem}-actual.png`), capturedBuffer)
    return
  }

  const baselineBuffer = fs.readFileSync(targetBaselinePath)
  const comparisonResult: ImageDiffResult = await app.evaluate(
    ({ nativeImage }, payload: ImageDiffPayload) => {
      const actualImg = nativeImage.createFromBuffer(Buffer.from(payload.actual, 'base64'))
      const expectedImg = nativeImage.createFromBuffer(Buffer.from(payload.expected, 'base64'))
      const currentDimensions = actualImg.getSize()
      const targetDimensions = expectedImg.getSize()

      if (
        currentDimensions.width !== targetDimensions.width ||
        currentDimensions.height !== targetDimensions.height
      ) {
        return { diff: payload.actual, mismatchRatio: 1 }
      }

      const currentBytes = actualImg.toBitmap()
      const baselineBytes = expectedImg.toBitmap()
      const diffBytes = Buffer.alloc(currentBytes.length)
      let mismatchCount = 0

      for (let index = 0; index < currentBytes.length; index += 4) {
        const delta =
          Math.abs(currentBytes[index] - baselineBytes[index]) > 51 ||
          Math.abs(currentBytes[index + 1] - baselineBytes[index + 1]) > 51 ||
          Math.abs(currentBytes[index + 2] - baselineBytes[index + 2]) > 51 ||
          Math.abs(currentBytes[index + 3] - baselineBytes[index + 3]) > 51

        if (delta) {
          mismatchCount++
          diffBytes[index + 2] = 255
        }
        diffBytes[index + 3] = 255
      }

      return {
        diff: nativeImage.createFromBitmap(diffBytes, currentDimensions).toPNG().toString('base64'),
        mismatchRatio: mismatchCount / (currentBytes.length / 4)
      }
    },
    {
      actual: capturedBuffer.toString('base64'),
      expected: baselineBuffer.toString('base64')
    }
  )

  fs.writeFileSync(testInfo.outputPath(`${baseStem}-actual.png`), capturedBuffer)

  if (comparisonResult.mismatchRatio > 0.01) {
    fs.writeFileSync(testInfo.outputPath(`${baseStem}-expected.png`), baselineBuffer)
    fs.writeFileSync(
      testInfo.outputPath(`${baseStem}-diff.png`),
      Buffer.from(comparisonResult.diff, 'base64')
    )
  }
}
