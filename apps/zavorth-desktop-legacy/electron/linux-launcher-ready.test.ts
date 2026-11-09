import { describe, it, expect } from 'vitest'
import { LAUNCHER_READY_FD_ENV, notifyLauncherWindowRevealed } from './linux-launcher-ready'

function createMockIoPipes() {
  const recordedWrites: Array<[number, string]> = []
  const recordedCloses: number[] = []

  return {
    recordedCloses,
    recordedWrites,
    io: {
      closeSync: (fd: number) => {
        recordedCloses.push(fd)
      },
      writeSync: (fd: number, data: string) => {
        recordedWrites.push([fd, data])
        return data.length
      }
    }
  }
}

describe('Linux Launcher Ready File-Descriptor Handshake', () => {
  it('signals ready token to descriptor pipe, closes handle, and unsets process env', () => {
    const environmentMock: NodeJS.ProcessEnv = { [LAUNCHER_READY_FD_ENV]: '7' }
    const { recordedCloses, recordedWrites, io } = createMockIoPipes()

    const outcome = notifyLauncherWindowRevealed(environmentMock, io)
    expect(outcome).toBe(true)
    expect(recordedWrites).toEqual([[7, 'r']])
    expect(recordedCloses).toEqual([7])
    expect(LAUNCHER_READY_FD_ENV in environmentMock).toBe(false)

    // Secondary invocation must safely no-op
    expect(notifyLauncherWindowRevealed(environmentMock, io)).toBe(false)
    expect(recordedWrites).toHaveLength(1)
  })

  it('no-ops safely when file descriptor is absent or malformed', () => {
    const { io, recordedWrites } = createMockIoPipes()

    expect(notifyLauncherWindowRevealed({}, io)).toBe(false)
    expect(notifyLauncherWindowRevealed({ [LAUNCHER_READY_FD_ENV]: 'invalid' }, io)).toBe(false)
    expect(notifyLauncherWindowRevealed({ [LAUNCHER_READY_FD_ENV]: '-1' }, io)).toBe(false)
    expect(recordedWrites).toHaveLength(0)
  })
})
