import { describe, expect, it, vi, beforeEach } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { registerLocalizationIpc } from './localization-ipc'

const mockHandlers = new Map<string, Function>()

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, listener: Function) => {
      mockHandlers.set(channel, listener)
    }
  }
}))

describe('localization-ipc', () => {
  let tempDir: string

  beforeEach(() => {
    mockHandlers.clear()
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-i18n-test-'))
  })

  it('registers zavorth:localization:translate handler', () => {
    registerLocalizationIpc({ storageDir: tempDir })
    expect(mockHandlers.has('zavorth:localization:translate')).toBe(true)
  })

  it('rejects invalid payloads with clean error', async () => {
    registerLocalizationIpc({ storageDir: tempDir })
    const handler = mockHandlers.get('zavorth:localization:translate')!
    const res = await handler(null, { locale: '', entries: null })
    expect(res.ok).toBe(false)
    expect(res.error).toBeDefined()
  })

  it('resolves translations using builtin catalogs when available', async () => {
    registerLocalizationIpc({ storageDir: tempDir })
    const handler = mockHandlers.get('zavorth:localization:translate')!
    const res = await handler(null, {
      locale: 'es',
      entries: {
        'common.save': 'Save',
        'common.cancel': 'Cancel'
      }
    })
    expect(res.ok).toBe(true)
    expect(res.data?.locale).toBe('es')
    // 'es' builtin catalog translates common.save to 'Guardar'
    expect(res.data?.translations['common.save']).toBe('Guardar')
    expect(res.data?.translations['common.cancel']).toBe('Cancelar')
  })

  it('persists and restores translations from disk memory', async () => {
    const memoryDir = path.join(tempDir, 'locales')
    fs.mkdirSync(memoryDir, { recursive: true })
    fs.writeFileSync(
      path.join(memoryDir, 'fr.json'),
      JSON.stringify({ 'custom.greeting': 'Bonjour le monde' })
    )

    registerLocalizationIpc({ storageDir: tempDir })
    const handler = mockHandlers.get('zavorth:localization:translate')!
    const res = await handler(null, {
      locale: 'fr',
      entries: {
        'custom.greeting': 'Hello world'
      }
    })
    expect(res.ok).toBe(true)
    expect(res.data?.translations['custom.greeting']).toBe('Bonjour le monde')
  })
})
