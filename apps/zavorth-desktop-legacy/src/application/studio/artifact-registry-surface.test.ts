import { describe, expect, it, vi } from 'vitest'

import type { ArtifactRecord } from '@/store/artifacts'
import { ARTIFACT_KINDS } from '@/lib/artifact-detect'

const artifactStore = vi.hoisted(() => ({
  getArtifact: vi.fn(),
  openArtifact: vi.fn()
}))

vi.mock('@/store/artifacts', () => artifactStore)

import {
  createArtifactRegistrySurface,
  createArtifactStudioSurfaceRegistry,
  StudioArtifactSurfaceError,
  openStudioArtifact
} from './artifact-registry-surface'

const artifact: ArtifactRecord = {
  createdAt: 1,
  id: 'session-1:report',
  kind: 'html',
  language: 'html',
  sessionId: 'session-1',
  slug: 'report',
  title: 'Report',
  updatedAt: 2,
  versions: [
    { content: '<h1>Old</h1>', createdAt: 1, hash: 'revision-old' },
    { content: '<h1>Current</h1>', createdAt: 2, hash: 'revision-current' }
  ]
}

describe('artifact registry Studio surface', () => {
  it('registers the real artifact types with only the open capability', () => {
    const registry = createArtifactStudioSurfaceRegistry({ getArtifact: () => artifact, openArtifact: vi.fn() })
    const descriptor = registry.requireCapability('artifact.code', 'open').descriptor
    expect(descriptor.moduleId).toBe('artifact.registry')
    expect(descriptor.contentTypes).toEqual(ARTIFACT_KINDS.map((kind: string) => `artifact.${kind}`))
    expect(descriptor.capabilities).toEqual(['open'])
    expect(createArtifactStudioSurfaceRegistry({ getArtifact: () => artifact, openArtifact: vi.fn() })).not.toBe(registry)
  })

  it('routes the Studio home open action through the registered artifact surface', async () => {
    artifactStore.getArtifact.mockReturnValue(artifact)

    const registry = createArtifactStudioSurfaceRegistry({
      getArtifact: artifactStore.getArtifact,
      openArtifact: artifactStore.openArtifact
    })
    await openStudioArtifact(artifact, registry)

    expect(artifactStore.getArtifact).toHaveBeenCalledWith(artifact.id)
    expect(artifactStore.openArtifact).toHaveBeenCalledWith(artifact.id, 1)
  })

  it('opens the latest real artifact through the preview action and returns its revision', async () => {
    const openArtifact = vi.fn()
    const surface = createArtifactRegistrySurface({ getArtifact: () => artifact, openArtifact })

    await expect(surface.open({ scope: { kind: 'legacy', source: 'desktop.artifact-registry' }, itemId: artifact.id })).resolves.toMatchObject({
      itemId: artifact.id,
      revisionId: 'revision-current',
      contentType: 'artifact.html',
      content: '<h1>Current</h1>'
    })
    expect(openArtifact).toHaveBeenCalledWith(artifact.id, 1)
  })

  it('opens the requested historical revision instead of silently switching to latest', async () => {
    const openArtifact = vi.fn()
    const surface = createArtifactRegistrySurface({ getArtifact: () => artifact, openArtifact })

    await expect(surface.open({
      scope: { kind: 'legacy', source: 'desktop.artifact-registry' },
      itemId: artifact.id,
      revisionId: 'revision-old'
    })).resolves.toMatchObject({
      revisionId: 'revision-old',
      content: '<h1>Old</h1>'
    })
    expect(openArtifact).toHaveBeenCalledWith(artifact.id, 0)
  })

  it('fails explicitly when the artifact or its requested revision disappeared', async () => {
    const missingItemSurface = createArtifactRegistrySurface({ getArtifact: () => null, openArtifact: vi.fn() })
    const missingRevisionSurface = createArtifactRegistrySurface({ getArtifact: () => artifact, openArtifact: vi.fn() })

    await expect(missingItemSurface.open({
      scope: { kind: 'legacy', source: 'desktop.artifact-registry' }, itemId: artifact.id
    })).rejects.toMatchObject({ code: 'ITEM_NOT_FOUND' })
    await expect(missingRevisionSurface.open({
      scope: { kind: 'legacy', source: 'desktop.artifact-registry' }, itemId: artifact.id, revisionId: 'revision-gone'
    })).rejects.toBeInstanceOf(
      StudioArtifactSurfaceError
    )
  })
})
