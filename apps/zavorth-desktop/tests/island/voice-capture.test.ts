import { describe, expect, it } from 'vitest'

import { floatToPcm16 } from '../../src/app/island/domain/voice-capture'

describe('floatToPcm16', () => {
  it('writes the samples as signed 16-bit little-endian', () => {
    const bytes = floatToPcm16(new Float32Array([0, 1, -1]))
    const view = new DataView(bytes.buffer)

    expect(bytes).toHaveLength(6)
    expect(view.getInt16(0, true)).toBe(0)
    expect(view.getInt16(2, true)).toBe(32_767)
    expect(view.getInt16(4, true)).toBe(-32_768)
  })

  it('clamps what the microphone could not produce', () => {
    const bytes = floatToPcm16(new Float32Array([4, -4]))
    const view = new DataView(bytes.buffer)

    expect(view.getInt16(0, true)).toBe(32_767)
    expect(view.getInt16(2, true)).toBe(-32_768)
  })

  it('says nothing when there is no sample', () => {
    expect(floatToPcm16(new Float32Array(0))).toHaveLength(0)
  })

  it('keeps the order of the samples', () => {
    const bytes = floatToPcm16(new Float32Array([0.5, -0.5]))
    const view = new DataView(bytes.buffer)

    expect(view.getInt16(0, true)).toBeGreaterThan(0)
    expect(view.getInt16(2, true)).toBeLessThan(0)
  })
})
