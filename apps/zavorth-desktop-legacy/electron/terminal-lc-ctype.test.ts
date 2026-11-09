import { describe, it, expect, vi } from 'vitest'

vi.mock('electron', () => ({ app: {}, ipcMain: {} }))
vi.mock('node-pty', () => ({ default: {} }))

import { terminalLcCtype } from './terminal-ipc'

describe('Terminal Pseudo-TTY Encoding & LC_CTYPE Sanitation', () => {
  it('correctly derives valid UTF-8 locale on Linux avoiding bare glibc crash', () => {
    expect(terminalLcCtype({ LANG: 'en_US.UTF-8' }, 'linux')).toBe('en_US.UTF-8')
    expect(terminalLcCtype({}, 'linux')).toBe('C.UTF-8')
    expect(terminalLcCtype({ LANG: 'en_US.UTF-8', LC_CTYPE: 'de_DE.UTF-8' }, 'linux')).toBe('de_DE.UTF-8')
  })

  it('preserves native Darwin UTF-8 terminal encoding defaults', () => {
    expect(terminalLcCtype({ LANG: 'en_US.UTF-8' }, 'darwin')).toBe('UTF-8')
  })
})
