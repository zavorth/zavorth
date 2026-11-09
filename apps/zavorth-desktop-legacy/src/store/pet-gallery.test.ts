import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { $petInfo, setPetInfo } from './pet'
import {
  $petGallery,
  adoptPet,
  type GatewayRequest,
  loadPetGallery,
  resetPetGallery
} from './pet-gallery'

function createMockLocalGallery() {
  return {
    enabled: true,
    active: 'mascot-spark',
    pets: [{ slug: 'mascot-spark', displayName: 'Spark Mascot', installed: true }]
  }
}

describe('PetGalleryStoreCoordinator synchronization', () => {
  beforeEach(() => {
    resetPetGallery()
    setPetInfo({ enabled: false })
  })

  afterEach(() => {
    resetPetGallery()
    setPetInfo({ enabled: false })
    vi.restoreAllMocks()
  })

  it('preserves cached spritesheet payload when revision metadata matches', async () => {
    setPetInfo({
      enabled: true,
      slug: 'mascot-spark',
      displayName: 'Spark Mascot (Prior)',
      scale: 0.33,
      spritesheetBase64: 'cached-spritesheet-binary-data',
      spritesheetRevision: '200:4096',
      frameW: 192,
      frameH: 208
    })

    const gatewayHandlerMock = vi.fn(async (method: string) => {
      if (method === 'pet.gallery') {
        return createMockLocalGallery()
      }

      if (method === 'pet.info.meta') {
        return {
          enabled: true,
          slug: 'mascot-spark',
          displayName: 'Spark Mascot',
          scale: 0.5,
          spritesheetRevision: '200:4096'
        }
      }

      if (method === 'pet.info') {
        throw new Error('Full payload must not be requested when revisions align')
      }

      throw new Error(`Unexpected method invocation: ${method}`)
    })

    const gatewayClient = gatewayHandlerMock as unknown as GatewayRequest
    await loadPetGallery(gatewayClient)

    const invokedMethods = gatewayHandlerMock.mock.calls.map(([calledMethod]) => calledMethod)
    expect(invokedMethods).toContain('pet.info.meta')
    expect(invokedMethods).not.toContain('pet.info')

    expect($petInfo.get()).toMatchObject({
      enabled: true,
      slug: 'mascot-spark',
      displayName: 'Spark Mascot',
      scale: 0.5,
      spritesheetBase64: 'cached-spritesheet-binary-data',
      spritesheetRevision: '200:4096',
      frameW: 192,
      frameH: 208
    })
  })

  it('retrieves full pet.info when metadata reveals an updated spritesheet revision', async () => {
    setPetInfo({
      enabled: true,
      slug: 'mascot-spark',
      displayName: 'Spark Mascot',
      scale: 0.33,
      spritesheetBase64: 'outdated-sprite-payload',
      spritesheetRevision: '200:4096'
    })

    const gatewayHandlerMock = vi.fn(async (method: string) => {
      if (method === 'pet.gallery') {
        return createMockLocalGallery()
      }

      if (method === 'pet.info.meta') {
        return {
          enabled: true,
          slug: 'mascot-spark',
          displayName: 'Spark Mascot',
          scale: 0.33,
          spritesheetRevision: '201:8192'
        }
      }

      if (method === 'pet.info') {
        return {
          enabled: true,
          slug: 'mascot-spark',
          displayName: 'Spark Mascot',
          scale: 0.33,
          spritesheetBase64: 'updated-sprite-payload',
          spritesheetRevision: '201:8192'
        }
      }

      throw new Error(`Unexpected method invocation: ${method}`)
    })

    const gatewayClient = gatewayHandlerMock as unknown as GatewayRequest
    await loadPetGallery(gatewayClient)

    const invokedMethods = gatewayHandlerMock.mock.calls.map(([calledMethod]) => calledMethod)
    expect(invokedMethods).toContain('pet.info.meta')
    expect(invokedMethods).toContain('pet.info')
    expect($petInfo.get().spritesheetBase64).toBe('updated-sprite-payload')
    expect($petInfo.get().spritesheetRevision).toBe('201:8192')
  })

  it('falls back gracefully to full pet.info when remote gateway lacks metadata support', async () => {
    const gatewayHandlerMock = vi.fn(async (method: string) => {
      if (method === 'pet.gallery') {
        return createMockLocalGallery()
      }

      if (method === 'pet.info.meta') {
        throw new Error('JSON-RPC -32601: Method not found')
      }

      if (method === 'pet.info') {
        return {
          enabled: true,
          slug: 'mascot-spark',
          displayName: 'Spark from Legacy Backend',
          scale: 0.4,
          spritesheetBase64: 'legacy-full-sprite-payload',
          spritesheetRevision: '199:1024'
        }
      }

      throw new Error(`Unexpected method invocation: ${method}`)
    })

    const gatewayClient = gatewayHandlerMock as unknown as GatewayRequest
    await loadPetGallery(gatewayClient)

    const invokedMethods = gatewayHandlerMock.mock.calls.map(([calledMethod]) => calledMethod)
    expect(invokedMethods).toContain('pet.info.meta')
    expect(invokedMethods).toContain('pet.info')
    expect($petInfo.get()).toMatchObject({
      enabled: true,
      slug: 'mascot-spark',
      displayName: 'Spark from Legacy Backend',
      spritesheetBase64: 'legacy-full-sprite-payload',
      spritesheetRevision: '199:1024'
    })
  })

  it('keeps mutation sync on metadata without full re-fetch when adopting pet with identical sprite', async () => {
    $petGallery.set(createMockLocalGallery())
    setPetInfo({
      enabled: true,
      slug: 'mascot-spark',
      displayName: 'Spark Mascot',
      scale: 0.33,
      spritesheetBase64: 'current-sprite-payload',
      spritesheetRevision: '200:4096'
    })

    const gatewayHandlerMock = vi.fn(async (method: string) => {
      if (method === 'pet.select') {
        return { ok: true, slug: 'mascot-spark', displayName: 'Spark Mascot' }
      }

      if (method === 'pet.info.meta') {
        return {
          enabled: true,
          slug: 'mascot-spark',
          displayName: 'Spark Mascot',
          scale: 0.33,
          spritesheetRevision: '200:4096'
        }
      }

      if (method === 'pet.info') {
        throw new Error('Full pet.info should not be requested')
      }

      throw new Error(`Unexpected method invocation: ${method}`)
    })

    const gatewayClient = gatewayHandlerMock as unknown as GatewayRequest
    await expect(adoptPet(gatewayClient, 'mascot-spark', 'Could not adopt pet.')).resolves.toBe(true)

    const invokedMethods = gatewayHandlerMock.mock.calls.map(([calledMethod]) => calledMethod)
    expect(invokedMethods).toEqual(['pet.select', 'pet.info.meta'])
    expect($petInfo.get().spritesheetBase64).toBe('current-sprite-payload')
  })
})
