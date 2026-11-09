import { describe, it, expect } from 'vitest'
import { __testing, extractThemes, readCentralDirectory } from './vscode-marketplace'

function createSyntheticZipBuffer(entries: Array<{ name: string; data: string }>): Buffer {
  const localChunks: Buffer[] = []
  const centralRecords: Buffer[] = []
  let byteOffset = 0

  for (const entry of entries) {
    const filenameBuffer = Buffer.from(entry.name, 'utf8')
    const payloadBuffer = Buffer.from(entry.data, 'utf8')

    const localHeader = Buffer.alloc(30 + filenameBuffer.length)
    localHeader.writeUInt32LE(0x04034b50, 0)
    localHeader.writeUInt16LE(0, 8)
    localHeader.writeUInt32LE(payloadBuffer.length, 18)
    localHeader.writeUInt32LE(payloadBuffer.length, 22)
    localHeader.writeUInt16LE(filenameBuffer.length, 26)
    filenameBuffer.copy(localHeader, 30)

    localChunks.push(localHeader, payloadBuffer)

    const centralHeader = Buffer.alloc(46 + filenameBuffer.length)
    centralHeader.writeUInt32LE(0x02014b50, 0)
    centralHeader.writeUInt16LE(0, 10)
    centralHeader.writeUInt32LE(payloadBuffer.length, 20)
    centralHeader.writeUInt32LE(payloadBuffer.length, 24)
    centralHeader.writeUInt16LE(filenameBuffer.length, 28)
    centralHeader.writeUInt32LE(byteOffset, 42)
    filenameBuffer.copy(centralHeader, 46)

    centralRecords.push(centralHeader)
    byteOffset += localHeader.length + payloadBuffer.length
  }

  const centralDirectoryOffset = byteOffset
  const centralDirectoryPayload = Buffer.concat(centralRecords)

  const endOfCentralDirectory = Buffer.alloc(22)
  endOfCentralDirectory.writeUInt32LE(0x06054b50, 0)
  endOfCentralDirectory.writeUInt16LE(entries.length, 8)
  endOfCentralDirectory.writeUInt16LE(entries.length, 10)
  endOfCentralDirectory.writeUInt32LE(centralDirectoryPayload.length, 12)
  endOfCentralDirectory.writeUInt32LE(centralDirectoryOffset, 16)

  return Buffer.concat([...localChunks, centralDirectoryPayload, endOfCentralDirectory])
}

describe('VSCode Extension Marketplace Zip Reader & Theme Extractor', () => {
  it('reads zip central directory header identifying all file entry records', () => {
    const archiveBuffer = createSyntheticZipBuffer([
      { name: 'extension/package.json', data: '{}' },
      { name: 'extension/themes/theme-dark.json', data: '{}' }
    ])

    const directoryEntries = readCentralDirectory(archiveBuffer)
    expect(Array.from(directoryEntries.keys())).toEqual([
      'extension/package.json',
      'extension/themes/theme-dark.json'
    ])
  })

  it('safely extracts themes declared in package.json manifest', async () => {
    const manifestContent = JSON.stringify({
      contributes: {
        themes: [
          { label: 'Neon Dark', uiTheme: 'vs-dark', path: './themes/neon.json' }
        ]
      }
    })
    const themeJsonContent = JSON.stringify({
      name: 'Neon Dark',
      colors: { 'editor.background': '#101015' }
    })

    const packageZip = createSyntheticZipBuffer([
      { name: 'extension/package.json', data: manifestContent },
      { name: 'extension/themes/neon.json', data: themeJsonContent }
    ])

    const discoveredThemes = await extractThemes(packageZip)
    expect(discoveredThemes).toHaveLength(1)
    expect(discoveredThemes[0].label).toBe('Neon Dark')
    expect(discoveredThemes[0].theme.colors['editor.background']).toBe('#101015')
  })
})
