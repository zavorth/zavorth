import { describe, expect, it } from 'vitest'
import { SessionBundleCompressorService } from './SessionBundleCompressorService'

describe('SessionBundleCompressorService', () => {
  const compressor = new SessionBundleCompressorService()

  const sampleInput = {
    sessionId: 'session-xyz-123',
    title: 'Architectural Analysis',
    workspaceCwd: 'c:/projects/zavorth',
    model: 'anthropic/claude-3-7-sonnet',
    createdAt: 1770000000000,
    turnCount: 2,
    messageCount: 3,
    snapshotCount: 1,
    messages: [
      {
        id: 'msg-1',
        role: 'user' as const,
        content: 'Analyze memory lifecycle',
        createdAt: 1770000001000,
        turnIndex: 0
      },
      {
        id: 'msg-2',
        role: 'assistant' as const,
        content: 'Analyzing allocations…',
        createdAt: 1770000002000,
        turnIndex: 0
      }
    ],
    checkpoints: [
      {
        id: 'cp-1',
        sessionId: 'session-xyz-123',
        turnIndex: 0,
        turnId: 'turn-0',
        createdAt: 1770000002500,
        summary: 'Turn 0 baseline',
        messageIds: ['msg-1', 'msg-2']
      }
    ],
    workspaceState: {
      workspaceCwd: 'c:/projects/zavorth',
      modifiedFiles: ['src/core/memory.ts']
    }
  }

  it('packs and unpacks session bundle preserving exact integrity', async () => {
    const packed = await compressor.pack(sampleInput)
    expect(packed.compressedBytes.length).toBeGreaterThan(0)
    expect(packed.manifest.bundleVersion).toBe('1.0.0')
    expect(packed.manifest.payloadChecksum).toMatch(/^sha256:[a-f0-9]{64}$/)

    const unpacked = await compressor.unpack(packed.compressedBytes)
    expect(unpacked.manifest.sessionId).toBe(sampleInput.sessionId)
    expect(unpacked.messages.length).toBe(2)
    expect(unpacked.messages[0].content).toBe('Analyze memory lifecycle')
    expect(unpacked.checkpoints.length).toBe(1)
    expect(unpacked.workspaceState?.modifiedFiles).toEqual(['src/core/memory.ts'])
  })

  it('detects tampering and throws checksum mismatch error', async () => {
    const packed = await compressor.pack(sampleInput)
    const decompressed = await compressor.unpack(packed.compressedBytes)

    // Tamper with content without updating payloadChecksum
    decompressed.messages[0].content = 'MALICIOUS_TAMPERED_INSTRUCTION'

    const tamperedJson = JSON.stringify(decompressed)
    const tamperedBytes = new TextEncoder().encode(tamperedJson)

    await expect(compressor.unpack(tamperedBytes)).rejects.toThrow(/Session bundle checksum mismatch/)
  })
})
